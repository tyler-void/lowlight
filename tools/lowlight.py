#!/usr/bin/env python3
"""lowlight pack tool: scaffold, build, check and install a mascot pack.

    python3 tools/lowlight.py new <name> [--dir DIR]   # a starter pack: pack.json, draw.py, art/
    python3 tools/lowlight.py build <pack>             # art/*.svg -> frames/*.png (resvg)
    python3 tools/lowlight.py check <pack>             # the format rules the plugin applies, plus size and contrast hints
    python3 tools/lowlight.py sheet <pack>             # sheet.png: every frame on a terminal-dark ground
    python3 tools/lowlight.py install <pack>           # symlink into ~/.config/lowlight/packs/

A pack is a folder (docs/PACK.md): pack.json, frames/<frame>.png, and whatever draws the
frames (the starter uses draw.py -> art/<frame>.svg). Stdlib only, plus `resvg` for build
and ImageMagick's `magick` for sheet.
"""

from __future__ import annotations

import argparse
import json
import os
import re
import shutil
import struct
import subprocess
import sys
import zlib
from pathlib import Path

FRAMES = [
    "idle-0", "idle-1", "idle-2", "idle-3",
    "blink", "glance-l", "glance-r",
    "work-0", "work-1", "work-2", "work-3",
    "flinch-0", "flinch-1",
    "sleep-0", "sleep-1",
]
MOODS = ["idle", "work", "flinch", "sleep"]
CELL_W, CELL_H = 0.6, 1.32      # a typical monospace cell in em (JetBrains Mono, Fira Code, ...)
PACKS_HOME = Path(os.environ.get("XDG_CONFIG_HOME", Path.home() / ".config")) / "lowlight" / "packs"
STARTER = Path(__file__).resolve().parent / "starter"


def fail(msg: str) -> int:
    print(f"lowlight: {msg}", file=sys.stderr)
    return 1


# ------------------------------------------------------------------ new
def cmd_new(args) -> int:
    if not re.fullmatch(r"[a-z0-9][a-z0-9-]*", args.name):
        return fail("a pack name is lower-case letters, digits and dashes")
    dest = Path(args.dir or ".") / args.name
    if dest.exists():
        return fail(f"{dest} already exists")
    shutil.copytree(STARTER, dest)
    pj = dest / "pack.json"
    pj.write_text(pj.read_text().replace("__NAME__", args.name).replace("__TITLE__", args.name.upper()[:24]))
    subprocess.run([sys.executable, str(dest / "draw.py")], check=True)
    print(f"made {dest}: edit draw.py and pack.json, then\n"
          f"  python3 {Path(__file__).name} build {dest} && python3 {Path(__file__).name} check {dest}")
    return cmd_build(argparse.Namespace(pack=str(dest)))


# ------------------------------------------------------------------ build
def cmd_build(args) -> int:
    pack = Path(args.pack)
    art = pack / "art"
    if not art.is_dir():
        return fail(f"{art} not found: build renders art/<frame>.svg (draw.py writes them)")
    if not shutil.which("resvg"):
        return fail("resvg not found (Arch: pacman -S resvg; macOS: brew install resvg; or cargo install resvg)")
    cols, rows = size_of(pack)
    width = round(cols * CELL_W * 2 * 16)      # 2x a 16 px font: sharp on HiDPI, small on disk
    (pack / "frames").mkdir(exist_ok=True)
    built = 0
    for svg in sorted(art.glob("*.svg")):
        if svg.stem not in FRAMES:
            print(f"  skip {svg.name}: not a frame name")
            continue
        subprocess.run(["resvg", "--width", str(width), str(svg), str(pack / "frames" / f"{svg.stem}.png")], check=True)
        built += 1
    print(f"built {built} frame(s) into {pack / 'frames'} at {width} px wide")
    return 0


# ------------------------------------------------------------------ check
def size_of(pack: Path) -> tuple[int, int]:
    try:
        size = json.loads((pack / "pack.json").read_text()).get("size", {})
    except (OSError, json.JSONDecodeError):
        size = {}
    return size.get("columns", 16), size.get("rows", 6)


def png_info(path: Path) -> tuple[int, int, bool]:
    """Width, height, and whether the corners are transparent (decodes 8-bit RGBA only)."""
    data = path.read_bytes()
    if data[:8] != b"\x89PNG\r\n\x1a\n":
        raise ValueError("not a PNG")
    w, h, depth, ctype = struct.unpack(">IIBB", data[16:26])
    if depth != 8 or ctype != 6:
        return w, h, False
    idat, i = b"", 8
    while i < len(data):
        (n,) = struct.unpack(">I", data[i:i + 4])
        kind = data[i + 4:i + 8]
        if kind == b"IDAT":
            idat += data[i + 8:i + 8 + n]
        i += 12 + n
    raw = zlib.decompress(idat)
    stride = w * 4
    rows, prev, pos = [], bytearray(stride), 0
    for _ in range(h):
        f = raw[pos]; line = bytearray(raw[pos + 1:pos + 1 + stride]); pos += 1 + stride
        for x in range(stride):
            a = line[x - 4] if x >= 4 else 0
            b = prev[x]
            c = prev[x - 4] if x >= 4 else 0
            if f == 1: line[x] = (line[x] + a) & 255
            elif f == 2: line[x] = (line[x] + b) & 255
            elif f == 3: line[x] = (line[x] + (a + b) // 2) & 255
            elif f == 4:
                p = a + b - c; pa, pb, pc = abs(p - a), abs(p - b), abs(p - c)
                line[x] = (line[x] + (a if pa <= pb and pa <= pc else b if pb <= pc else c)) & 255
        rows.append(line); prev = line
    corners = [rows[0][3], rows[0][stride - 1], rows[-1][3], rows[-1][stride - 1]]
    return w, h, all(a == 0 for a in corners)


def check_pack(pack: Path) -> tuple[list[str], list[str]]:
    errors, hints = [], []
    try:
        p = json.loads((pack / "pack.json").read_text())
    except FileNotFoundError:
        return ["pack.json not found"], hints
    except json.JSONDecodeError as e:
        return [f"pack.json: {e}"], hints
    if p.get("format") != 1: errors.append("format must be 1")
    if not re.fullmatch(r"[a-z0-9][a-z0-9-]*", str(p.get("name", ""))): errors.append("name must be lower-case letters, digits and dashes")
    if not (isinstance(p.get("title"), str) and 0 < len(p["title"]) <= 24): errors.append("title must be 1 to 24 characters")
    cols, rows = size_of(pack)
    if not (4 <= cols <= 40): errors.append("size.columns must be 4 to 40")
    if not (2 <= rows <= 12): errors.append("size.rows must be 2 to 12")
    if p.get("idleStep", 1000) < 250: errors.append("idleStep must be at least 250 (ms)")
    for d in p.get("doze", []):
        if d.get("after") is not None and d["after"] < 10: errors.append("doze after must be null or at least 10 (s)")
    lines = p.get("lines", {})
    for mood in MOODS:
        if not lines.get(mood): errors.append(f"lines.{mood} needs at least one line"); continue
        for v in lines[mood]:
            if not isinstance(v.get("text"), str): errors.append(f"every line in lines.{mood} needs text")
            elif len(v["text"]) > 80: errors.append(f"a line in lines.{mood} is over 80 characters")
        if not any("hours" not in v and "tool" not in v for v in lines[mood]):
            hints.append(f"lines.{mood} has no catch-all line (one with no hours or tool): some moments will show nothing")
    frames = pack / "frames"
    present = {f.stem for f in frames.glob("*.png")} if frames.is_dir() else set()
    if "idle-0" not in present: errors.append("frames/idle-0.png is missing (the one frame every pack needs)")
    missing = [f for f in FRAMES if f not in present]
    if missing: hints.append(f"{len(missing)} frame(s) will borrow a neighbour: {', '.join(missing)}")
    want = cols * CELL_W / (rows * CELL_H)
    for name in sorted(present & set(FRAMES)):
        try:
            w, h, clear = png_info(frames / f"{name}.png")
        except ValueError as e:
            errors.append(f"frames/{name}.png: {e}"); continue
        if abs(w / h - want) / want > 0.06:
            hints.append(f"frames/{name}.png is {w}x{h} (ratio {w / h:.2f}); {cols}x{rows} cells want about {want:.2f}, or it will stretch")
        if not clear:
            hints.append(f"frames/{name}.png has opaque corners: a transparent ground blends with any terminal theme")
        if (frames / f"{name}.png").stat().st_size > 200_000:
            hints.append(f"frames/{name}.png is over 200 KB")
    return errors, hints


def cmd_check(args) -> int:
    errors, hints = check_pack(Path(args.pack))
    for e in errors: print(f"✕ {e}")
    for h in hints: print(f"· {h}")
    if not errors: print("✓ the plugin will load this pack")
    return 1 if errors else 0


# ------------------------------------------------------------------ sheet / install
def cmd_sheet(args) -> int:
    pack = Path(args.pack)
    pngs = [str(pack / "frames" / f"{f}.png") for f in FRAMES if (pack / "frames" / f"{f}.png").exists()]
    if not pngs: return fail("no frames to show; run build first")
    if not shutil.which("magick"): return fail("ImageMagick's magick not found")
    out = pack / "sheet.png"
    subprocess.run(["magick", "montage", "-label", "%t", *pngs, "-tile", "8x", "-geometry", "+6+6",
                    "-background", "#1e1e2e", "-fill", "#a6adc8", str(out)], check=True)
    print(f"wrote {out}")
    return 0


def cmd_install(args) -> int:
    pack = Path(args.pack).resolve()
    errors, _ = check_pack(pack)
    if errors: return fail("the pack does not load yet; run check")
    name = json.loads((pack / "pack.json").read_text())["name"]
    PACKS_HOME.mkdir(parents=True, exist_ok=True)
    link = PACKS_HOME / name
    if link.is_symlink() or link.exists():
        if link.resolve() == pack:
            print(f"{link} already points here"); return 0
        return fail(f"{link} exists and points elsewhere; remove it first")
    link.symlink_to(pack, target_is_directory=True)
    print(f"linked {link} -> {pack}\nRestart Claude Code (or run /lowlight list) to meet it.")
    return 0


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    sub = ap.add_subparsers(dest="cmd", required=True)
    n = sub.add_parser("new", help="scaffold a starter pack"); n.add_argument("name"); n.add_argument("--dir")
    for name in ("build", "check", "sheet", "install"):
        sub.add_parser(name).add_argument("pack")
    args = ap.parse_args()
    return {"new": cmd_new, "build": cmd_build, "check": cmd_check, "sheet": cmd_sheet, "install": cmd_install}[args.cmd](args)


if __name__ == "__main__":
    sys.exit(main())
