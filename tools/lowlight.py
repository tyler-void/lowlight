#!/usr/bin/env python3
"""lowlight pack tool: scaffold, build, check, preview and install a mascot pack.

    python3 tools/lowlight.py new <name> [--dir DIR]   # a starter pack (draw.py), built
    python3 tools/lowlight.py build <pack>             # runs the pack's draw.py: frames + pack.json
    python3 tools/lowlight.py check <pack>             # the plugin's rules, plus size and contrast hints
    python3 tools/lowlight.py sheet <pack>             # sheet.png: a frame of every clip, Mocha and Latte
    python3 tools/lowlight.py install <pack>           # symlink into ~/.config/lowlight/packs/

A pack is a folder (docs/PACK.md, format 2): pack.json, frames/<flavor>/<clip>-<i>.png, and
whatever draws them (the starter's draw.py). Python 3.10+, stdlib; `resvg` to draw,
ImageMagick's `magick` for sheets.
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
from pathlib import Path

MOMENTS = ["idle", "prompt", "thinking", "error", "done", "sleep", "wake"]
CELL_W, CELL_H = 0.6, 1.32
PACKS_HOME = Path(os.environ.get("XDG_CONFIG_HOME", Path.home() / ".config")) / "lowlight" / "packs"
STARTER = Path(__file__).resolve().parent / "starter"
GROUNDS = {"mocha": "#1e1e2e", "latte": "#eff1f5"}


def fail(msg: str) -> int:
    print(f"lowlight: {msg}", file=sys.stderr)
    return 1


def cmd_new(args) -> int:
    if not re.fullmatch(r"[a-z0-9][a-z0-9-]*", args.name):
        return fail("a pack name is lower-case letters, digits and dashes")
    dest = Path(args.dir or ".") / args.name
    if dest.exists():
        return fail(f"{dest} already exists")
    shutil.copytree(STARTER, dest)
    d = dest / "draw.py"
    d.write_text(d.read_text().replace("__TITLE__", args.name.upper()[:24]))
    rc = cmd_build(argparse.Namespace(pack=str(dest)))
    if rc == 0:
        print(f"made {dest}: edit creature() and PERSONA in draw.py, then build, check and sheet it")
    return rc


def cmd_build(args) -> int:
    draw = Path(args.pack) / "draw.py"
    if not draw.exists():
        return fail(f"{draw} not found: a pack draws itself (copy tools/starter/draw.py to begin)")
    return subprocess.run([sys.executable, str(draw)]).returncode


def png_info(path: Path) -> tuple[int, int, bool]:
    """Width, height, and whether the PNG carries an alpha channel."""
    data = path.read_bytes()[:32]
    if data[:8] != b"\x89PNG\r\n\x1a\n":
        raise ValueError("not a PNG")
    w, h, _, ctype = struct.unpack(">IIBB", data[16:26])
    return w, h, ctype in (4, 6)


def check_pack(pack: Path) -> tuple[list[str], list[str]]:
    errors, hints = [], []
    try:
        p = json.loads((pack / "pack.json").read_text())
    except FileNotFoundError:
        return ["pack.json not found (build writes it)"], hints
    except json.JSONDecodeError as e:
        return [f"pack.json: {e}"], hints
    if p.get("format") != 2:
        return ["format must be 2 (see docs/PACK.md)"], hints
    if not re.fullmatch(r"[a-z0-9][a-z0-9-]*", str(p.get("name", ""))): errors.append("name must be lower-case letters, digits and dashes")
    if not (isinstance(p.get("title"), str) and 0 < len(p["title"]) <= 24): errors.append("title must be 1 to 24 characters")
    cols, rows = p.get("size", {}).get("columns", 16), p.get("size", {}).get("rows", 5)
    if not 4 <= cols <= 40: errors.append("size.columns must be 4 to 40")
    if not 2 <= rows <= 12: errors.append("size.rows must be 2 to 12")
    flavors = p.get("flavors", ["mocha"])
    clips = p.get("clips", {})
    if "idle" not in clips: errors.append('a clip named "idle" is required')
    want = cols * CELL_W / (rows * CELL_H)
    for name, c in clips.items():
        n, fps, move = c.get("frames", 1), c.get("fps", 4), c.get("move", 0)
        if not 0 < fps <= 24: errors.append(f"clip {name}: fps must be above 0 and at most 24")
        if not 0 <= move <= 4: errors.append(f"clip {name}: move must be 0 to 4")
        for f in flavors:
            for i in range(n):
                png = pack / "frames" / f / f"{name}-{i}.png"
                if not png.exists():
                    errors.append(f"frames/{f}/{name}-{i}.png is missing"); break
                if move and not (pack / "frames" / f / f"{name}-{i}-l.png").exists():
                    hints.append(f"frames/{f}/{name}-{i}-l.png is missing: the pet will walk back facing right"); break
            first = pack / "frames" / f / f"{name}-0.png"
            if first.exists():
                w, h, alpha = png_info(first)
                if abs(w / h - want) / want > .06:
                    hints.append(f"{name} in {f} is {w}x{h} (ratio {w / h:.2f}); {cols}x{rows} cells want about {want:.2f}, or it stretches")
                if not alpha:
                    hints.append(f"{name} in {f} has no transparency: the ground should be the terminal's own")
    on = {**{m: "idle" for m in MOMENTS}, **p.get("on", {})}
    for m, clip in on.items():
        if clip not in clips: errors.append(f'on.{m} names "{clip}", which is not a clip')
    for tool, clip in p.get("tools", {}).items():
        if clip not in clips: errors.append(f'tools.{tool} names "{clip}", which is not a clip')
    for f in p.get("fidgets", []):
        if f not in clips: errors.append(f'fidgets names "{f}", which is not a clip')
    if not p.get("lines", {}).get("idle"): errors.append("lines.idle needs at least one line")
    if len(flavors) == 1:
        hints.append(f"only {flavors[0]}: add {'latte' if flavors[0] == 'mocha' else 'mocha'} so the pet suits both dark and light themes")
    if p.get("runway", 0) == 0 and any(c.get("move") for c in clips.values()):
        hints.append("a clip moves but runway is 0: the pet will run on the spot")
    return errors, hints


def cmd_check(args) -> int:
    errors, hints = check_pack(Path(args.pack))
    for e in errors: print(f"✕ {e}")
    for h in hints: print(f"· {h}")
    if not errors: print("✓ the plugin will load this pack")
    return 1 if errors else 0


def cmd_sheet(args) -> int:
    pack = Path(args.pack)
    if not shutil.which("magick"): return fail("ImageMagick's magick not found")
    p = json.loads((pack / "pack.json").read_text())
    rows = []
    for f in p.get("flavors", ["mocha"]):
        pngs = []
        for name, c in p["clips"].items():
            png = pack / "frames" / f / f"{name}-{c['frames'] // 2}.png"
            if png.exists(): pngs.append(str(png))
        out = pack / f"sheet-{f}.png"
        subprocess.run(["magick", "montage", "-label", "%t", *pngs, "-tile", "x1", "-geometry", "+6+6",
                        "-background", GROUNDS[f], "-fill", "#7f849c", str(out)], check=True)
        rows.append(str(out))
    subprocess.run(["magick", *rows, "-append", str(pack / "sheet.png")], check=True)
    for r in rows: Path(r).unlink()
    print(f"wrote {pack / 'sheet.png'}: the middle frame of every clip, one row per flavour")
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
    print(f"linked {link} -> {pack}\nStart a new Claude Code session (or /lowlight list) to meet it.")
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
