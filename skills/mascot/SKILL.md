---
name: mascot
description: Design, draw and animate your own lowlight mascot, the pet that lives above the Claude Code prompt and acts out what Claude is doing. Use when someone wants to create, draw, redesign, animate or give a personality to a lowlight pet or pack, or asks how to make their own terminal mascot for lowlight.
---

# Make a lowlight mascot

A mascot is a pack (format 2): clips of PNG frames in Catppuccin Mocha and Latte, plus a
`pack.json` saying which clip each of Claude's actions plays, and the pet's voice and sleep
schedule. Read `docs/PACK.md` in the plugin's folder first. The tool is
`tools/lowlight.py` there (`new`, `build`, `check`, `sheet`, `install`).

The aim is the person's own character. Never copy an existing mascot, brand character or
another person's pack, and do not reuse the bundled example's look beyond its code.

## 1. Find the character (ask, briefly)

At most three short questions, then work:

1. **The creature**, and two or three traits. A trait must change behaviour or it is
   decoration: lazy is a slower tempo and an early `doze`; a night owl is `after: null` at
   night; a hunter runs on `Bash` and pounces.
2. **The look**: a design system, palette or style they own. Read its tokens if it is in a
   repo. Catppuccin is the default ground; the pet must work on Mocha and Latte.
3. **Its habits**: a drink or snack while Claude thinks, a fidget of its own while idle
   (grooming, nodding off, a head swivel), what it does on each tool.

## 2. Plan before drawing

- The **rig**: the parts a pose moves (body lift and squash, head tilt and lag, eyes,
  gaze, mouth, ears, tail, a held prop). Every frame will be one pose.
- The **clips**: at least `idle`, `blink`, `think`, a working clip, `flinch`, `happy`,
  `sleep`, `wake`, plus its own fidget. Give each a rate: 12 fps for acting, 24 for fast
  moves, 8 for sleep.
- The **personality in timing**: a tempo multiplier (heavier animals slower), a run speed.
- The **voice**: one short line per clip or moment, under 40 characters.

## 3. Scaffold and draw

```sh
python3 <plugin>/tools/lowlight.py new <name> --dir <where they keep projects>
```

This copies the starter `draw.py` (a block cursor with eyes) and builds it. Replace
`creature()` and `PERSONA`; keep `Pose`, `Clip`, `CLIPS` and the render loop.

Drawing rules that hold up in a terminal band:

- Keep the viewBox ratio (1.4545 : 1 for 16 × 5 cells) and a transparent ground.
- Cute reads at this size: a big head, big eyes with two highlights, blush, round forms.
  Avoid glowing eyes in dark sockets: it reads as horror. Put glow on a held object.
- Give every form an outline in a deeper shade of its own colour, heavier on the shadow
  side, and a hard-edged shadow on the side away from the light. Pastels then read on
  Latte, and nothing goes ghostly on Mocha.
- Details carry personality: a collar, glasses, a scarf, a leaf behind an ear. Keep them
  big enough to survive 16 × 5 cells.

Motion rules (2D animation at 24 fps):

- Anticipate big moves, 4–6 frames the other way first. Squash and stretch, keeping the
  volume (x = 1/√y). Slow in, slow out. Overshoot, then settle.
- Ears and tails lag the body by 2–3 frames. Blink 2 frames closing, 1 held, 4 opening.
- A run: an 8-frame cycle on ones, with an airborne frame, the body lifted clear of its feet.
- End every action in a breathing hold. Stillness with small life reads better than
  constant motion.

## 4. Build, look, fix

```sh
python3 <plugin>/tools/lowlight.py build <pack>
python3 <plugin>/tools/lowlight.py check <pack>
python3 <plugin>/tools/lowlight.py sheet <pack>    # <pack>/sheet.png, Mocha and Latte rows
```

Open `sheet.png` and look at it yourself before showing anyone. For motion, lay a whole
clip out as a filmstrip (every frame of `happy` or `run` in one row) and check the arc,
the squash and the settle. Fix and rebuild until `check` passes with no hint you cannot
explain.

## 5. Install and meet it

```sh
python3 <plugin>/tools/lowlight.py install <pack>  # symlinks into ~/.config/lowlight/packs
```

In a new Claude Code session, `/lowlight list` shows it, and `/lowlight <name>` pins it.
Several packs rotate per project. Suggest they keep the pack in its own repository and
ignore `frames/` (draw.py rebuilds it): it is their character, and private is a fine default.
