# The lowlight pack format (format 1)

A pack is one mascot: a folder the plugin finds in `~/.config/lowlight/packs/<name>/` (a symlink is fine).

```
my-mascot/
  pack.json          who it is: title, voice, sleep schedule, colours
  frames/            what it looks like: PNGs named after the frames below
    idle-0.png       the one frame every pack must have
    ...
  draw.py, art/      whatever makes the frames (optional; the starter draws SVG)
```

## Frames

Fifteen names. Only `idle-0` is required; a missing frame borrows the nearest one it has, so a
pack can start with one picture and grow.

| Frame | When it shows | Borrows, in order |
|---|---|---|
| `idle-0` … `idle-3` | Idle, cycled every `idleStep` ms: breathing, a sway | `idle-1`, `idle-0` |
| `blink` | Idle, about 1 tick in 12 | `idle-0` |
| `glance-l`, `glance-r` | Idle, about 1 tick in 25 | `idle-0` |
| `work-0` … `work-3` | While a turn runs, 4 per second | `work-0`, the matching `idle-N`, `idle-0` |
| `flinch-0`, `flinch-1` | A tool call failed: 120 ms each, once | `blink`, `idle-0` |
| `sleep-0`, `sleep-1` | Asleep, one every 2 s | `blink`, `idle-0` |

- **Size.** The picture fills `size.columns` × `size.rows` terminal cells (default 16 × 6) and is
  stretched to fit, so draw at that ratio: with a 0.6em × 1.32em cell, 16 × 6 cells is 1.21 : 1.
  `lowlight.py check` warns when a frame is off by more than 6%.
- **Ground.** Transparent. The band sits on whatever theme the terminal has.
- **Resolution.** About twice the pixels the band covers (the starter builds 307 px wide). Larger
  only costs disk.
- **Terminal.** Frames show through the kitty graphics protocol: kitty, Ghostty, and iTerm2 3.5+
  in fullscreen mode. Elsewhere the band shows the pack's name in place of the picture.

## pack.json

```json
{
  "format": 1,
  "name": "night-owl",
  "title": "OWL",
  "about": "Never sleeps after dark.",
  "size": { "columns": 16, "rows": 6 },
  "idleStep": 1100,
  "doze": [{ "hours": [20, 6], "after": null }, { "after": 180 }],
  "lines": {
    "idle":   [{ "hours": [20, 6], "text": "(on watch, {time})" }, { "text": "(day shift)" }],
    "work":   [{ "tool": true, "text": "(logging {tool})" }, { "text": "(taking notes)" }],
    "flinch": [{ "text": "({tool} failed, {time})" }],
    "sleep":  [{ "text": "(do not disturb)" }]
  },
  "colors": { "title": "#dbe4ed", "text": "#a1acb7", "dim": "#7f8992", "signal": "#74c7ec", "danger": "#f35a38" }
}
```

| Field | Rule |
|---|---|
| `format` | `1` |
| `name` | lower-case letters, digits, dashes; what `/lowlight <name>` takes. A pack in your folder with the same name as a bundled one replaces it |
| `title` | 1–24 characters, shown bold beside the picture |
| `about` | one line, shown by `/lowlight list` |
| `size` | `columns` 4–40, `rows` 2–12 |
| `idleStep` | ms between idle frames, at least 250. Slower reads as lazier |
| `doze` | rules, first fit wins: `hours` (optional) and `after`, seconds of quiet before sleep (≥ 10), or `null` to stay awake in those hours. No rule fits: stays awake |
| `lines` | for each mood (`idle`, `work`, `flinch`, `sleep`) a list of variants, first fit wins. A variant has `text` (≤ 80 chars) and may have `hours` and `tool` (`true`: only when a tool name is known; `false`: only when not). End each list with a variant that has neither, or some moments show nothing |
| `colors` | `title`, `text`, `dim`, `signal` (the running tool), `danger` (the failed tool). Defaults are Catppuccin Mocha |

`hours` is `[from, to)` in local time, 0–24, and wraps past midnight when `from > to`:
`[20, 6]` is 20:00 to 05:59.

Placeholders in `text`: `{tool}` (the tool's name, or "it"), `{time}` (HH:MM), `{project}` (the
project folder's name).

## Moods

| Mood | Starts | Ends |
|---|---|---|
| `idle` | a session starts; a turn ends | you send a prompt; the `doze` time passes |
| `work` | you send a prompt; a tool call starts | the turn ends |
| `flinch` | a tool call returns an error | the next prompt (the pet goes back to idle frames meanwhile, the failure stays in words) |
| `sleep` | `doze` seconds of idle | you send a prompt |
