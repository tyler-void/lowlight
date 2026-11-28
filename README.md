# lowlight

A pet that keeps watch above the Claude Code prompt. It breathes while you read, sits up
when Claude starts a turn, follows each tool call, flinches when one fails, and falls asleep
when nothing happens. You draw the pet; lowlight runs it.

```
 ▗▄▄▄▄▖     PANDA · my-project
 ▐ ●●  ▌    (chewing through Bash)
 ▐  ▄  ▌    ■ Bash
 ▝▀▀▀▀▘
```

*(A picture in a real terminal, drawn through the kitty graphics protocol. The art above is a
stand-in.)*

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
creature is, how it behaves and what it should look like, then draws it, builds the
frames, checks them and installs the pack.

By hand:

```sh
python3 tools/lowlight.py new night-owl --dir ~/my-pets    # starter pack, frames built
$EDITOR ~/my-pets/night-owl/draw.py ~/my-pets/night-owl/pack.json
python3 tools/lowlight.py build ~/my-pets/night-owl
python3 tools/lowlight.py check ~/my-pets/night-owl
python3 tools/lowlight.py install ~/my-pets/night-owl      # links into ~/.config/lowlight/packs
```

The format, frame by frame and field by field: [docs/PACK.md](docs/PACK.md). A pack is
15 PNG frames (only `idle-0` is required; the rest borrow a neighbour) and a `pack.json`
that sets its title, its lines for each mood, and when it sleeps. `"doze": [{ "hours": [20, 6], "after": null }]`
is a pet that never sleeps after dark.

## In Claude Code

| Command | Does |
|---|---|
| `/lowlight list` | Your packs, which one has the watch, and any pack that failed to load, with the reason |
| `/lowlight <name>` | Pins one pack everywhere |
| `/lowlight auto` | One pack per project, picked from the project's path, so each repo keeps its own |
| `/lowlight hide`, `/lowlight show` | Off shift, back on |

## Cost

Frames are files the terminal reads itself, swapped in place (`$.ui.blit`): no process
starts per frame and no pixels pass through Claude Code. 4 frames a second while a turn
runs, one every 1–1.5 s idle, one every 2 s asleep. If a lowlight hook ever fails, the
prompt and the tool call go on without it.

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
