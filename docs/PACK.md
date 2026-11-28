# The lowlight pack format (format 2)

A pack is one mascot: a folder the plugin finds in `~/.config/lowlight/packs/<name>/` (a
symlink is fine). It is a set of **clips** (short animations), a table saying which clip
each of Claude's actions plays, and the pet's voice and sleep schedule.

```
my-pet/
  draw.py                       draws everything and writes pack.json (the starter's, or yours)
  pack.json                     who it is and what plays when
  frames/mocha/<clip>-<i>.png   the clips on dark themes (Catppuccin Mocha)
  frames/latte/<clip>-<i>.png   the clips on light themes (Catppuccin Latte)
```

## How a pet lives

| Claude Code | Moment | Plays (starter default) |
|---|---|---|
| a session starts; a turn ends and the hop is done | `idle` | the idle loop, with a fidget now and then |
| you send a prompt | `prompt` | `alert`, then the thinking clip |
| the model thinks between tools | `thinking` | `think` |
| a tool runs | (per tool) | `tools[name]`, else `tools["*"]`, else the thinking clip |
| a tool returns an error | `error` | `flinch`; the failure stays in words until the next prompt |
| the turn ends | `done` | `happy`, then idle |
| quiet for `doze` seconds | `sleep` | `sleep` |
| a prompt arrives while asleep | `wake` | `wake`, then `alert` |

One-shot clips hand back when they end: to the tool's clip while a tool runs, to the
thinking clip inside a turn, to idle otherwise. Loops run until something else happens.

Frames are files the terminal reads itself (kitty graphics protocol: kitty, Ghostty,
iTerm2 3.5+ in fullscreen), swapped in place. The flavour follows Claude Code's theme
setting: a theme with "light" in its name gets Latte, any other Mocha.

## pack.json

```json
{
  "format": 2,
  "name": "night-owl",
  "title": "OWL",
  "about": "Never sleeps after dark.",
  "size": { "columns": 16, "rows": 5 },
  "runway": 20,
  "flavors": ["mocha", "latte"],
  "clips": {
    "idle":  { "frames": 36, "fps": 12, "loop": true },
    "blink": { "frames": 8,  "fps": 24 },
    "think": { "frames": 48, "fps": 12, "loop": true },
    "run":   { "frames": 8,  "fps": 24, "loop": true, "move": 0.25 },
    "happy": { "frames": 31, "fps": 24 }
  },
  "on": { "prompt": "blink", "thinking": "think", "done": "happy" },
  "tools": { "Bash": "run", "*": "think" },
  "fidgets": ["blink", "blink", "look"],
  "doze": [{ "hours": [20, 6], "after": null }, { "after": 180 }],
  "lines": {
    "idle":  [{ "hours": [20, 6], "text": "(on watch, {time})" }, { "text": "(day shift)" }],
    "run":   [{ "tool": true, "text": "(on the move: {tool})" }],
    "error": [{ "text": "({tool} failed, {time}. noted)" }]
  },
  "colors": { "mocha": { "signal": "#74c7ec" }, "latte": { "signal": "#209fb5" } }
}
```

| Field | Rule |
|---|---|
| `format` | `2` |
| `name` | lower-case letters, digits, dashes; what `/lowlight <name>` takes. A pack in your folder replaces a bundled one of the same name |
| `title`, `about` | 1–24 characters beside the picture; one line for `/lowlight list` |
| `size` | the picture's box in cells: `columns` 4–40, `rows` 2–12. Draw at that ratio (16 × 5 is 1.4545 : 1 with a 0.6em × 1.32em cell) |
| `runway` | extra columns a moving clip may cross, 0–80. The band is `columns + runway` wide, with a bar underneath |
| `flavors` | `"mocha"` and/or `"latte"`. Ship both so the pet suits dark and light themes |
| `clips` | `name → { frames, fps, loop, move }`. Frames are `frames/<flavor>/<name>-<i>.png`, `i` from 0. `fps` up to 24. `move` is cells per frame along the runway (0–4, fractions fine); a moving clip also ships `<name>-<i>-l.png`, facing left, for the walk back. `idle` is required |
| `on` | moment → clip, for `idle prompt thinking error done sleep wake`. A moment left out plays `idle` |
| `tools` | tool name → clip; `"*"` for any other tool |
| `fidgets` | one-shot clips the idle loop plays now and then (about one cycle in two). Repeat a name to make it likelier. Default: `blink` and `look`, if the pack has them |
| `doze` | rules, first fit wins: `hours` (optional) and `after`, seconds of quiet before sleep (≥ 10), or `null` to stay awake in those hours |
| `lines` | text beside the pet, keyed by clip name or moment, each a list of variants (first fit wins) with `text` (≤ 80 chars) and optional `hours` and `tool` (`true`: only when a tool is known). Lookup: the playing clip, then the moment, then `idle`; on a failure the `error` lines come first. `lines.idle` is required |
| `colors` | per flavour: `title text dim signal danger bar`. Defaults follow the Claude Code theme, with Catppuccin Sapphire for the signal |

`hours` is `[from, to)` in local time, 0–24, wrapping past midnight when `from > to`.
Placeholders in `text`: `{tool}`, `{time}` (HH:MM), `{project}`.

## Drawing a pet that holds together

The starter's `draw.py` is a small rig, and the method is the point:

- **A frame is a pose**: a few numbers (lift, squash, eye openness, gaze, a prop's height).
  One function draws every pose, so no frame drifts off-model, and a new animation costs
  a few keyframes instead of a stack of drawings.
- **A clip is keyframes in seconds**, eased and sampled at its rate. Animate the way 2D
  animators do at 24 fps: 12 fps ("on twos") for acting, 24 ("on ones") for fast moves
  (a run, a hop, a flinch), 8 for slow ones (sleep).
- **Motion that reads**: anticipate big moves (4–6 frames the other way first), squash
  and stretch with the volume kept (x = 1/√y), slow in and slow out, overshoot and settle,
  let ears and tails lag the body by 2–3 frames, and end every action in a breathing
  hold rather than chaining into the next.
- **Blinks**: 2 frames closing, 1 held, 4 opening.
- **Both themes**: a transparent ground, and an outline in a deeper shade of each form's
  own colour, so pastels read on light themes and nothing turns into a ghost on dark ones.

`python3 tools/lowlight.py sheet <pack>` lays the middle frame of every clip side by side,
one row per flavour: look at it before you install.
