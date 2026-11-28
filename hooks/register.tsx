// lowlight: a pet that lives in the band above the Claude Code prompt.
//
// The pet is a pack (docs/PACK.md): clips of PNG frames, and a pack.json saying which
// clip each of Claude's actions plays. You send a prompt, it perks up; Claude thinks, it
// drinks its tea; Claude reads, edits or runs a command, it reads, types or runs along the
// bar; a tool fails, it flinches; the turn ends, it hops; quiet long enough, it sleeps.
//
// Packs load from ~/.config/lowlight/packs and from this plugin's packs/ (the bundled
// example, used only when you have none). One pack per project, picked from its path;
// /lowlight <name> pins one. Frames come in Catppuccin Mocha and Latte and follow the
// Claude Code theme. They are files the terminal reads itself, swapped with $.ui.blit.

import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, Timer } from 'claude-code'

import { clipForTool, dozeAfter, flavorFor, framePath, lineFor, parsePack, pickFor, stride } from './pack'
import type { Flavor, Moment, Pack } from './pack'
import type { Watch } from '../types'

const watch = atom({ plugin: 'lowlight', key: 'watch' } as const, { moment: 'idle', clip: 'idle', tool: null, failed: null } as Watch)
const pos = atom({ plugin: 'lowlight', key: 'pos' } as const, { x: 0, left: false })
const current = atom({ plugin: 'lowlight', key: 'current' } as const, null as string | null)
const chosen = atom({ plugin: 'lowlight', key: 'chosen' } as const, null as string | null)
const isHidden = atom({ plugin: 'lowlight', key: 'isHidden' } as const, false)
const flavorState = atom({ plugin: 'lowlight', key: 'flavor' } as const, 'mocha' as Flavor)

type Dollar = EngineInterface

// Module state: a reload clears it, which only restarts the animation.
const live = {
  packs: new Map<string, Pack>(),
  bundled: new Set<string>(),
  problems: [] as string[],
  pack: undefined as Pack | undefined,
  flavor: 'mocha' as Flavor,
  site: undefined as string | undefined,
  clip: 'idle',
  i: 0,
  x: 0,
  dir: 1 as 1 | -1,
  queue: [] as string[],
  timer: undefined as Timer | undefined,
  doze: undefined as Timer | undefined,
  inTurn: false,
  running: 0,
  tool: null as string | null,
  asleep: false,
}

function frameSource() {
  const pack = live.pack!
  const left = (pack.clips[live.clip]?.move ?? 0) > 0 && live.dir === -1
  return { file: framePath(pack, live.flavor, live.clip, live.i, left), format: 'png' as const }
}

async function paint($: Dollar) {
  if (live.site && live.pack) await $.ui.blit({ requestId: live.site, key: 'pet', source: frameSource() })
}

/** What the pet goes back to when a one-shot clip ends. */
function resting(): string {
  const pack = live.pack!
  if (live.asleep) return pack.on.sleep
  if (live.running > 0 && live.tool) return clipForTool(pack, live.tool)
  if (live.inTurn) return pack.on.thinking
  return pack.on.idle
}

/** Plays `clips` in turn: each one-shot clip hands on to the next, then to resting(). */
async function play($: Dollar, clips: string[], moment: Moment) {
  const pack = live.pack
  if (!pack) return
  const [first, ...rest] = clips.filter(c => pack.clips[c])
  if (!first) return
  live.timer?.cancel()
  live.clip = first
  live.queue = rest
  live.i = 0
  await update($, watch, w => ({ ...w, moment, clip: first, tool: live.tool }))
  await paint($)
  const clip = pack.clips[first]!
  live.timer = $.clock.every(Math.round(1000 / clip.fps), () => void step($, moment))
}

async function step($: Dollar, moment: Moment) {
  const pack = live.pack!
  const clip = pack.clips[live.clip]!
  if (clip.move > 0) {
    const next = stride(live.x, live.dir, clip.move, pack.runway)
    // redraw the band only when the pet crosses into another cell or turns round
    const crossed = Math.round(next.x) !== Math.round(live.x) || next.dir !== live.dir
    live.x = next.x
    live.dir = next.dir
    if (crossed) await update($, pos, () => ({ x: Math.round(live.x), left: live.dir === -1 }))
  }
  live.i += 1
  if (live.i < clip.frames) return paint($)
  if (clip.loop) {
    live.i = 0
    // an idle loop now and then fidgets: a blink, a glance, the pet's own habit
    if (live.clip === pack.on.idle && !live.asleep && pack.fidgets.length > 0 && Math.random() < 0.45) {
      return play($, [pack.fidgets[Math.floor(Math.random() * pack.fidgets.length)]!], 'idle')
    }
    return paint($)
  }
  const queued = live.queue.length > 0
  const settle: Moment = live.asleep ? 'sleep' : live.inTurn ? 'thinking' : 'idle'
  return play($, queued ? live.queue : [resting()], queued ? moment : settle)
}

function armDoze($: Dollar) {
  live.doze?.cancel()
  if (!live.pack) return
  const after = dozeAfter(live.pack, new Date().getHours())
  if (after === null) return
  live.doze = $.clock.after(after, () => {
    live.asleep = true
    void play($, [live.pack!.on.sleep], 'sleep')
  })
}

async function loadFrom($: Dollar, dir: string, isBundled: boolean) {
  if (!(await $.fs.exists(dir))) return
  for (const entry of await $.fs.list(dir)) {
    const at = `${dir}/${entry.name}`
    if (!(await $.fs.exists(`${at}/pack.json`))) continue
    try {
      const raw: unknown = JSON.parse(await $.fs.read(`${at}/pack.json`))
      const found: Record<string, Set<string>> = {}
      for (const f of ['mocha', 'latte'] as const) {
        const folder = `${at}/frames/${f}`
        const files = (await $.fs.exists(folder)) ? await $.fs.list(folder) : []
        found[f] = new Set<string>(files.map(x => x.name.replace(/\.png$/, '')))
      }
      const parsed = parsePack(raw, at, f => found[f] ?? new Set<string>())
      if (typeof parsed === 'string') live.problems.push(`${entry.name}: ${parsed}`)
      else {
        live.packs.set(parsed.name, parsed)
        if (isBundled) live.bundled.add(parsed.name)
        else live.bundled.delete(parsed.name)
      }
    } catch (err) {
      live.problems.push(`${entry.name}: ${String(err)}`)
    }
  }
}

/** Your packs if you have any, the bundled example if not. */
function roster() {
  const mine = [...live.packs.keys()].filter(n => !live.bundled.has(n))
  return mine.length > 0 ? mine : [...live.packs.keys()]
}

async function followTheme($: Dollar, theme?: unknown) {
  const value = theme ?? (await $.config.list()).find(row => row.key === 'theme')?.value
  live.flavor = flavorFor(value, live.pack?.flavors ?? ['mocha'])
  await update($, flavorState, () => live.flavor)
  await paint($)
}

async function choose($: Dollar) {
  const pin = await read($, chosen)
  const name = pin && live.packs.has(pin) ? pin : pickFor(await $.session.root(), roster())
  live.pack = name ? live.packs.get(name) : undefined
  live.x = 0
  live.dir = 1
  await update($, pos, () => ({ x: 0, left: false }))
  await update($, current, () => live.pack?.name ?? null)
  await followTheme($)
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    live.packs = new Map()
    live.bundled = new Set()
    live.problems.length = 0
    const root = $.plugin.root.replace(/\/\.claude-plugin\/?$/, '')
    await loadFrom($, `${root}/packs`, true)
    const home = await $.env.get('HOME')
    if (home) await loadFrom($, `${home}/.config/lowlight/packs`, false)
    const stored = await $.store.get('chosen')
    if (typeof stored === 'string') await update($, chosen, () => stored)
    await choose($)
    await $.command.register({
      name: 'lowlight',
      description: 'The pet above the prompt: /lowlight <pack> | auto | list | hide | show',
    })
    if (live.problems.length > 0) $.ui.toast(`lowlight: skipped ${live.problems.length} pack(s). /lowlight list says why.`)
    if (live.pack) await play($, [live.pack.on.idle], 'idle')
    armDoze($)
    return next(e)
  })

  // The Claude Code theme changed: swap Mocha for Latte or back.
  on('config.set', { key: 'theme' }, async ($, e, next) => {
    const done = await next(e)
    await followTheme($, e.value)
    return done
  }).catch(($, e, next) => next(e))

  on('command.run', { command: 'lowlight' }, async ($, e) => {
    const arg = e.args.trim().toLowerCase()
    if (arg === 'hide' || arg === 'show') {
      await update($, isHidden, () => arg === 'hide')
      if (arg === 'hide') {
        live.timer?.cancel()
        live.doze?.cancel()
      } else if (live.pack) {
        await play($, [live.pack.on.idle], 'idle')
        armDoze($)
      }
      return { text: arg === 'hide' ? 'lowlight: off shift.' : `lowlight: ${live.pack?.title ?? 'nobody'} is back.` }
    }
    if (arg === 'list' || arg === '') {
      const rows = roster().map(n => {
        const p = live.packs.get(n)!
        return `${n === live.pack?.name ? '●' : '○'} ${n}: ${p.about || p.title}\n    clips: ${Object.keys(p.clips).join(', ')}`
      })
      const skipped = live.problems.map(p => `✕ ${p}`)
      return { text: [`lowlight packs (~/.config/lowlight/packs), ${live.flavor}:`, ...rows, ...skipped].join('\n') }
    }
    if (arg === 'auto' || live.packs.has(arg)) {
      const pin = arg === 'auto' ? null : arg
      await update($, chosen, () => pin)
      await $.store.set('chosen', pin)
      await choose($)
      if (live.pack) await play($, [live.pack.on.done], 'done')
      return { text: `lowlight: ${live.pack?.title ?? 'nobody'} has the watch${pin ? '' : ' (picked by project)'}.` }
    }
    return { text: `lowlight: no pack named "${arg}". /lowlight list shows what is installed.` }
  })

  // A pet never stands in Claude's way: if a hook of ours fails, the prompt and the
  // tool call go on as if lowlight were not there.
  on('prompt.submit', async ($, e, next) => {
    const pack = live.pack
    if (pack) {
      live.doze?.cancel()
      const woke = live.asleep
      live.asleep = false
      live.inTurn = true
      live.tool = null
      await update($, watch, w => ({ ...w, failed: null }))
      await play($, woke ? [pack.on.wake, pack.on.prompt] : [pack.on.prompt], woke ? 'wake' : 'prompt')
    }
    return next(e)
  }).catch(($, e, next) => next(e))

  on('tool.call', async ($, e, next) => {
    const pack = live.pack
    if (pack) {
      live.running += 1
      live.tool = e.tool
      live.asleep = false
      await play($, [clipForTool(pack, e.tool)], 'thinking')
    }
    const ran = await next(e)
    if (pack) {
      live.running = Math.max(0, live.running - 1)
      if (ran.deny === undefined && ran.isError === true) {
        await update($, watch, w => ({ ...w, failed: e.tool }))
        await play($, [pack.on.error], 'error')
      } else if (live.running === 0) {
        live.tool = null
        await play($, [pack.on.thinking], 'thinking')
      }
    }
    return ran
  }).catch(($, e, next) => next(e))

  on('turn.complete', async ($, e, next) => {
    const pack = live.pack
    if (pack) {
      live.inTurn = false
      live.running = 0
      live.tool = null
      await play($, [pack.on.done], 'done')
      armDoze($)
    }
    return next(e)
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const pack = live.pack
    if (e.surface !== 'terminal' || e.props.hasSurvey || !pack || (await read($, isHidden))) return next(e)
    await read($, current) // redraw when the pack changes
    const flavor = await read($, flavorState)
    const w = await read($, watch)
    const p = await read($, pos)
    live.site = e.requestId
    const now = new Date()
    const project = (await $.session.root()).split('/').pop() ?? ''
    const line = lineFor(pack, w.clip, w.moment, { hour: now.getHours(), minute: now.getMinutes(), tool: w.tool, project })
    const c = pack.colors[flavor]
    const width = pack.columns + pack.runway
    const { Box, Text, Image } = $.ui.resolve(e)

    return (
      <Box flexDirection="row" gap={2}>
        <Box flexDirection="column" width={width}>
          <Box marginLeft={p.x}>
            <Image key="pet" source={frameSource()} columns={pack.columns} rows={pack.rows} alt={pack.name} />
          </Box>
          <Box flexDirection="row">
            <Text color={c.bar}>{'━'.repeat(Math.max(1, width - 2))}</Text>
            <Text color={w.tool ? c.signal : c.bar}>{w.tool ? ' ■' : '━━'}</Text>
          </Box>
        </Box>
        <Box flexDirection="column" justifyContent="center">
          <Box flexDirection="row" gap={1}>
            <Text color={c.title} weight="bold">{pack.title}</Text>
            <Text color={c.dim}>· {project}</Text>
          </Box>
          <Text color={c.text}>{line}</Text>
          {w.tool ? <Text color={c.signal}>■ {w.tool}</Text> : null}
          {w.failed ? <Text color={c.danger}>✕ {w.failed} failed</Text> : null}
        </Box>
      </Box>
    )
  })
}
