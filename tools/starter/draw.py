#!/usr/bin/env python3
"""Draw this pack: every clip, Catppuccin Mocha and Latte, then write pack.json.

    python3 draw.py            # frames/<flavor>/<clip>-<i>.png and pack.json

The starter is a block cursor with eyes, kept plain on purpose: replace the drawing in
`creature()` and the voice in PERSONA. Keep the method, because it is what makes a pet
consistent and easy to grow:

- A frame is a Pose: a few numbers (lift, squash, eyes, gaze, ...). Draw every frame from
  one function, so no frame can drift off-model.
- A clip is keyframes in seconds, eased and sampled at its rate: 12 fps ("on twos") for
  acting, 24 ("on ones") for fast moves, 8 for slow ones. Anticipate big moves, overshoot
  and settle, keep volume when you squash (x = 1/sqrt(y)), and end in a breathing hold.
- A new animation is one more Clip; a new look is one more creature().
- Keep the ground transparent, the ratio 1.4545 : 1 (16 x 5 cells), and give forms an
  outline in a deeper shade of their own colour so they read on dark and light themes.
"""

from __future__ import annotations

import json
import math
import shutil
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, fields, replace
from pathlib import Path

HERE = Path(__file__).resolve().parent
W, H, GROUND = 220, 151.25, 140

PERSONA = {
    "title": "__TITLE__",
    "about": "A starter mascot: a block cursor with eyes. Replace the drawing and the voice.",
    "runway": 20,
    "doze": [{"after": 180}],
    "lines": {
        "idle": [{"text": "(waiting for input)"}],
        "think": [{"text": "(thinking)"}],
        "write": [{"tool": True, "text": "(typing into {tool})"}],
        "run": [{"tool": True, "text": "(running {tool})"}],
        "error": [{"text": "({tool} failed)"}],
        "sleep": [{"text": "(asleep)"}],
    },
}
COLOURS = {
    "mocha": dict(body="#cdd6f4", edge="#7f849c", eye="#11111b", glow="#f9e2af", line="#585b70", danger="#f38ba8"),
    "latte": dict(body="#ffffff", edge="#8c8fa1", eye="#4c4f69", glow="#df8e1d", line="#acb0be", danger="#d20f39"),
}


@dataclass(frozen=True)
class Pose:
    y: float = 0      # lift, negative is up
    sq: float = 1     # squash < 1 < stretch
    eyes: float = 1   # 0 shut, 1 open, 1.3 wide
    gx: float = 0     # gaze -1 .. 1
    under: float = 0  # the underscore cursor while working, 0 .. 1
    shake: float = 0
    flip: bool = False


EASE = {"inout": lambda t: t * t * (3 - 2 * t), "out": lambda t: 1 - (1 - t) ** 2, "in": lambda t: t * t,
        "back": lambda t: 1 + 2.2 * (t - 1) ** 3 + 1.2 * (t - 1) ** 2, "linear": lambda t: t}


@dataclass
class Clip:
    name: str
    fps: int
    keys: list            # [(seconds, Pose, ease)]
    loop: bool = False
    move: float = 0

    def at(self, t):
        for (t0, a, _), (t1, b, ease) in zip(self.keys, self.keys[1:]):
            if t0 <= t <= t1:
                u = EASE[ease](0 if t1 == t0 else (t - t0) / (t1 - t0))
                return Pose(**{f.name: (getattr(a, f.name) + (getattr(b, f.name) - getattr(a, f.name)) * u)
                               if f.type != "bool" and not isinstance(getattr(a, f.name), bool) else getattr(a, f.name)
                               for f in fields(Pose)})
        return self.keys[-1][1]

    def frames(self):
        n = max(1, round(self.keys[-1][0] * self.fps))
        return [self.at(i / self.fps) for i in range(n if self.loop else n + 1)]


CLIPS = [
    Clip("idle", 12, [(0, Pose(), "inout"), (1.2, Pose(y=-1.5, sq=1.02), "inout"), (3, Pose(), "inout")], loop=True),
    Clip("blink", 24, [(0, Pose(), "in"), (2 / 24, Pose(eyes=0), "in"), (3 / 24, Pose(eyes=0), "linear"), (7 / 24, Pose(), "out")]),
    Clip("look", 12, [(0, Pose(), "out"), (.25, Pose(gx=-1), "out"), (1, Pose(gx=-1), "linear"), (1.3, Pose(gx=1), "out"), (1.8, Pose(), "inout")]),
    Clip("alert", 24, [(0, Pose(), "inout"), (.17, Pose(sq=.88, y=1), "inout"), (.27, Pose(sq=1.1, y=-5, eyes=1.3), "out"), (.6, Pose(eyes=1.1), "back")]),
    Clip("think", 12, [(0, Pose(gx=-1), "inout"), (1, Pose(gx=1), "inout"), (2, Pose(gx=-1), "inout")], loop=True),
    Clip("write", 12, [(0, Pose(under=1), "linear"), (.5, Pose(under=0), "linear"), (1, Pose(under=1), "linear")], loop=True),
    Clip("run", 24, [(0, Pose(y=-3, under=1), "inout"), (4 / 24, Pose(y=0, sq=.95, under=1), "inout"), (8 / 24, Pose(y=-3, under=1), "inout")], loop=True, move=.25),
    Clip("flinch", 24, [(0, Pose(shake=5, eyes=1.3, sq=.88), "linear"), (2 / 24, Pose(shake=-3, eyes=1.3, sq=.9), "linear"), (.3, Pose(eyes=1.2), "linear"), (.8, Pose(), "out")]),
    Clip("happy", 24, [(0, Pose(), "inout"), (.25, Pose(sq=.85, y=1), "inout"), (.5, Pose(sq=1.05, y=-16), "out"), (.72, Pose(sq=1.08, y=-1), "in"), (.8, Pose(sq=.72), "linear"), (1.2, Pose(), "back")]),
    Clip("sleep", 8, [(0, Pose(eyes=0, sq=.95, y=1), "inout"), (1.8, Pose(eyes=0, sq=.98), "inout"), (4.5, Pose(eyes=0, sq=.95, y=1), "inout")], loop=True),
    Clip("wake", 12, [(0, Pose(eyes=0, sq=.95), "inout"), (.6, Pose(eyes=0, sq=1.12, y=-3), "inout"), (1.2, Pose(eyes=.5), "out"), (1.6, Pose(), "back")]),
]
ON = {"idle": "idle", "prompt": "alert", "thinking": "think", "error": "flinch", "done": "happy", "sleep": "sleep", "wake": "wake"}
TOOLS = {"Bash": "run", "Agent": "run", "*": "write"}


def creature(pose: Pose, k: dict) -> str:
    """The whole drawing, from one pose. Replace this with your own character."""
    x, w, h = 110 - 30 + pose.shake, 60, 100
    sy = pose.sq
    sx = 1 / math.sqrt(sy)
    body = f'translate({110} {GROUND + pose.y}) scale({sx:.3f} {sy:.3f}) translate({-110} {-GROUND})'
    s = [f'<ellipse cx="110" cy="{GROUND}" rx="{36 * max(.5, 1 + pose.y / 30):.1f}" ry="3.5" fill="{k["line"]}" opacity=".5"/>',
         f'<g transform="{body}">']
    if pose.shake:
        s.append(f'<rect x="{x - pose.shake}" y="{GROUND - h}" width="{w}" height="{h}" rx="8" fill="{k["danger"]}" opacity=".45"/>')
    s.append(f'<rect x="{x}" y="{GROUND - h}" width="{w}" height="{h}" rx="8" fill="{k["body"]}" stroke="{k["edge"]}" stroke-width="2.5"/>')
    for ex in (x + 18, x + 42):
        cy = GROUND - 64
        if pose.eyes < .15:
            s.append(f'<path d="M{ex - 7} {cy} q7 5 14 0" fill="none" stroke="{k["eye"]}" stroke-width="2.4" stroke-linecap="round"/>')
        else:
            r = 6 * min(1.3, pose.eyes)
            s.append(f'<circle cx="{ex}" cy="{cy}" r="{r + 3:.1f}" fill="{k["glow"]}" opacity=".35"/>'
                     f'<ellipse cx="{ex + pose.gx * 2.5:.1f}" cy="{cy}" rx="{r:.1f}" ry="{r * min(1, pose.eyes):.1f}" fill="{k["eye"]}"/>'
                     f'<circle cx="{ex + pose.gx * 2.5 - 2:.1f}" cy="{cy - 2}" r="1.8" fill="#fff"/>')
    if pose.under > .5:
        s.append(f'<rect x="{x + 20}" y="{GROUND - 22}" width="20" height="6" rx="1" fill="{k["edge"]}"/>')
    s.append("</g>")
    return "".join(s)


def svg(pose: Pose, flavor: str) -> str:
    figure = creature(pose, COLOURS[flavor])
    if pose.flip:
        figure = f'<g transform="translate({W} 0) scale(-1 1)">{figure}</g>'
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" width="{W * 2}" height="{H * 2:.0f}">{figure}</svg>'


def main() -> int:
    if not shutil.which("resvg"):
        print("resvg not found (Arch: pacman -S resvg; macOS: brew install resvg; or cargo install resvg)", file=sys.stderr)
        return 1
    jobs = []
    for flavor in COLOURS:
        out = HERE / "frames" / flavor
        out.mkdir(parents=True, exist_ok=True)
        for clip in CLIPS:
            for i, pose in enumerate(clip.frames()):
                jobs.append((svg(pose, flavor), out / f"{clip.name}-{i}.png"))
                if clip.move:
                    jobs.append((svg(replace(pose, flip=True), flavor), out / f"{clip.name}-{i}-l.png"))
    with ThreadPoolExecutor() as pool:
        list(pool.map(lambda j: subprocess.run(["resvg", "--resources-dir", ".", "-", str(j[1])], input=j[0].encode(), check=True), jobs))
    pack = {"format": 2, "name": HERE.name, **{k: PERSONA[k] for k in ("title", "about")},
            "size": {"columns": 16, "rows": 5}, "runway": PERSONA["runway"], "flavors": list(COLOURS),
            "clips": {c.name: {"frames": len(c.frames()), "fps": c.fps, "loop": c.loop, **({"move": c.move} if c.move else {})} for c in CLIPS},
            "on": ON, "tools": TOOLS, "fidgets": ["blink", "blink", "look"],
            **{k: PERSONA[k] for k in ("doze", "lines")}}
    (HERE / "pack.json").write_text(json.dumps(pack, indent=2) + "\n")
    print(f"drew {len(jobs)} frames into {HERE / 'frames'} and wrote pack.json")
    return 0


if __name__ == "__main__":
    sys.exit(main())
