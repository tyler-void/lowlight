# lowlight

A pet that lives above the Claude Code prompt and acts out what Claude is doing. Send a
prompt and it perks up. While Claude thinks it sips its tea, and it reads along with Read,
types along with Edit, and runs up and down the bar while a command runs. A failed tool
makes it flinch, a finished turn makes it hop, and when things go quiet it falls asleep.
It is drawn in Catppuccin and follows your theme: Mocha on dark, Latte on light.

You draw the pet; lowlight runs it.

## Install

```sh
claude plugin marketplace add tyler-void/lowlight
claude plugin install lowlight@lowlight
```

Or try it for one session from a clone: `claude --plugin-dir path/to/lowlight`.

It needs a terminal with the kitty graphics protocol: kitty, Ghostty, or iTerm2 3.5+ in
fullscreen mode. Elsewhere the band shows the pet's name instead of the picture.

With no pets of your own you get the bundled example, a block cursor with eyes. It is
there to be replaced.

## Make your own

Ask Claude: *"make me a lowlight mascot"*. The plugin's `mascot` skill asks what the
creature is, how it behaves and what it looks like, then draws it as a small rig (one
drawing, posed by numbers), animates every clip, renders both Catppuccin flavours, checks
the pack and installs it.

By hand:

```sh
python3 tools/lowlight.py new night-owl --dir ~/my-pets    # a starter rig, built
$EDITOR ~/my-pets/night-owl/draw.py                         # the drawing, the clips, the voice
python3 tools/lowlight.py build ~/my-pets/night-owl
python3 tools/lowlight.py check ~/my-pets/night-owl
python3 tools/lowlight.py sheet ~/my-pets/night-owl         # a frame of every clip, both flavours
python3 tools/lowlight.py install ~/my-pets/night-owl       # links into ~/.config/lowlight/packs
```

The format, clip by clip and field by field, with the animation rules that make a pet feel
alive (timing on ones and twos, anticipation, squash and stretch, follow-through):
[docs/PACK.md](docs/PACK.md).

## In Claude Code

| Command | Does |
|---|---|
| `/lowlight list` | Your packs, which one has the watch, and any pack that failed to load, with the reason |
| `/lowlight <name>` | Pins one pack everywhere |
| `/lowlight auto` | One pack per project, picked from the project's path, so each repo keeps its own |
| `/lowlight hide`, `/lowlight show` | Off shift, back on |

## Cost

Frames are files the terminal reads itself, swapped in place (`$.ui.blit`): no process
starts per frame and no pixels pass through Claude Code. A clip plays at its own rate, at
most 24 frames a second (fast moves), usually 12 (acting) or 8 (sleep). Moving along the
bar redraws the band only when the pet crosses into a new cell. If a lowlight hook ever
fails, the prompt and the tool call go on without it.

## Develop

```sh
claude plugin validate .
claude plugin test .
```

`hooks/pack.ts` is the format (pure functions, tested in `tests/`), `hooks/register.tsx`
the plugin, `tools/lowlight.py` the pack tool (Python 3.10+, stdlib; `resvg` to build,
ImageMagick for contact sheets).

## License

MIT
