---
name: mascot
description: Design and build your own lowlight mascot, the pet that keeps watch above the Claude Code prompt. Use when someone wants to create, draw, redesign or give a personality to a lowlight pet or pack, or asks how to make their own terminal mascot for lowlight.
---

# Make a lowlight mascot

A mascot is a pack: PNG frames plus a `pack.json` with its title, voice and sleep schedule.
The format is `docs/PACK.md` in the plugin's folder; read it first. The tool is
`tools/lowlight.py` in the same folder (`new`, `build`, `check`, `sheet`, `install`).

The aim is the person's own character. Never copy an existing mascot, brand character or
another person's pack, and do not reuse the bundled example's look beyond its code.

## 1. Find the character (ask, briefly)

Ask at most three short questions, then work:

1. **The creature or thing**, and two or three personality traits. A trait has to change
   behaviour, or it is decoration: "lazy" means a slow `idleStep` and an early `doze`;
   "night owl" means `after: null` at night; "a hunter" means work frames that lean in.
2. **The look**: a design system, palette, art style or a reference they own. If they have a
   design system in a repo, read its tokens and use those colours exactly.
3. **Where it lives**: their terminal and its background colour (the art must read on it).

## 2. Plan the frames and the voice

Write down, before drawing:

- How each mood looks and moves: idle (breathing), work (alert, 4 fps), flinch (two frames,
  a failure), sleep. One idea per mood, readable at 16 × 6 cells.
- The parameters a frame takes (eyes open or shut, gaze, a bob, a tail angle…). Every frame
  should be one call with different numbers; that keeps the set consistent.
- The voice: one short line per mood, in their style, with `hours` and `tool` variants where
  a trait calls for it. Keep lines under 40 characters so they fit beside the picture.

## 3. Scaffold and draw

```sh
python3 <plugin>/tools/lowlight.py new <name> --dir <where they keep projects>
```

This writes a starter `draw.py` (SVG, stdlib only), renders it, and builds the frames.
Replace the drawing in `draw.py`; keep its shape: one `frame(...)` function and a `FRAMES`
table of parameters.

Drawing rules that matter in a terminal:

- **Ratio**: keep the starter's viewBox ratio (1.21 : 1 for 16 × 6 cells) or the picture stretches.
- **Ground**: transparent. Never paint a background.
- **Contrast**: dark shapes vanish on dark terminals. Give them a light rim or a top light,
  and check against the person's actual background colour.
- **Scale**: the band is small. Big shapes, a strong silhouette, eyes that carry the mood;
  fine texture turns to noise.
- **Light**: if something glows (eyes, a lamp), let it be the one bright thing.

## 4. Build, look, fix

```sh
python3 <plugin>/tools/lowlight.py build <pack>
python3 <plugin>/tools/lowlight.py check <pack>
python3 <plugin>/tools/lowlight.py sheet <pack>     # <pack>/sheet.png
```

Open `sheet.png` and look at it yourself before showing anyone: does each mood read
without labels, does the silhouette survive on the dark ground, does anything vanish or
stretch? Fix and rebuild until `check` passes with no hints you cannot explain.

## 5. Install and meet it

```sh
python3 <plugin>/tools/lowlight.py install <pack>   # symlinks into ~/.config/lowlight/packs
```

Then `/lowlight list` in Claude Code (a new session loads new packs), and `/lowlight <name>`
to pin it. Several packs rotate per project.

Suggest they keep the pack in its own git repository. It is their character: private is a
fine default.
