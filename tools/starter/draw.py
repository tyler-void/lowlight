#!/usr/bin/env python3
"""Draw this pack's frames as SVG into art/. Then: lowlight.py build <pack>.

The starter is a block cursor with eyes, kept plain on purpose: replace all of it.
Each frame is one call to frame() with a few numbers; that is the whole trick.
Keep the ground transparent and give dark shapes a light edge, so the mascot reads
on any terminal theme.
"""
from pathlib import Path

# 16 x 6 cells of a 0.6em x 1.32em font: keep this ratio or the picture stretches
W, H = 192, 158.4
BODY, EDGE, EYE, GLOW, SIGNAL, DANGER, DIM = "#cdd6f4", "#9399b2", "#1e1e2e", "#f9e2af", "#89b4fa", "#f38ba8", "#585b70"

# name: (eyes, gaze, bob, signal, shake, asleep)
FRAMES = {
    "idle-0": ("open", 0, 0, False, 0, False), "idle-1": ("open", 0, -1.5, False, 0, False),
    "idle-2": ("open", 0, -3, False, 0, False), "idle-3": ("open", 0, -1.5, False, 0, False),
    "blink": ("shut", 0, 0, False, 0, False),
    "glance-l": ("open", -1, 0, False, 0, False), "glance-r": ("open", 1, 0, False, 0, False),
    "work-0": ("open", -1, 0, True, 0, False), "work-1": ("open", 0, -2, False, 0, False),
    "work-2": ("open", 1, 0, True, 0, False), "work-3": ("open", 0, -2, False, 0, False),
    "flinch-0": ("wide", 0, 0, False, 5, False), "flinch-1": ("wide", 0, 0, False, -3, False),
    "sleep-0": ("shut", 0, 2, False, 0, True), "sleep-1": ("shut", 0, 3.5, False, 0, True),
}


def frame(eyes, gaze, bob, signal, shake, asleep):
    x, y = 66 + shake, 30 + bob
    body = DIM if asleep else BODY
    s = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}">']
    s.append(f'<rect x="40" y="146" width="112" height="3" fill="{EDGE}" opacity=".5"/>')            # the line it sits on
    if shake:
        s.append(f'<rect x="{x - shake}" y="{y}" width="60" height="108" rx="6" fill="{DANGER}" opacity=".5"/>')
    s.append(f'<rect x="{x}" y="{y}" width="60" height="108" rx="6" fill="{body}" stroke="{EDGE}" stroke-width="2"/>')
    for ex in (x + 17, x + 43):
        cx = ex + gaze * 4
        if eyes == "shut":
            s.append(f'<rect x="{ex - 7}" y="{y + 38}" width="14" height="3" rx="1.5" fill="{EYE}"/>')
        else:
            r = 8 if eyes == "wide" else 6
            s.append(f'<circle cx="{ex}" cy="{y + 38}" r="{r + 3}" fill="{GLOW}" opacity=".35"/>')
            s.append(f'<circle cx="{cx}" cy="{y + 38}" r="{r}" fill="{EYE}"/>')
    if signal:
        s.append(f'<rect x="{x + 22}" y="{y + 84}" width="16" height="6" fill="{SIGNAL}"/>')               # an underscore cursor
    s.append("</svg>")
    return "".join(s)


if __name__ == "__main__":
    art = Path(__file__).resolve().parent / "art"
    art.mkdir(exist_ok=True)
    for name, args in FRAMES.items():
        (art / f"{name}.svg").write_text(frame(*args))
    print(f"drew {len(FRAMES)} frames into {art}")
