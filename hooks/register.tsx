// lowlight: a pet that keeps watch in the band above the Claude Code prompt.
//
// The pet is a pack (docs/PACK.md): PNG frames plus a pack.json that gives it a
// title, a voice and a sleep schedule. Packs load from ~/.config/lowlight/packs
// and from this plugin's own packs/ folder (the bundled example, used only when
// you have none). Each project gets one of your packs, picked from its path, so
// a repo keeps its own watcher; /lowlight <name> pins one.
//
// Frames are shown through the terminal's image protocol and swapped with
// $.ui.blit: no process starts per frame. 4 fps while a turn runs, one frame
// every idleStep ms while idle, one every 2 s asleep.

import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, Timer } from 'claude-code'

import type { Mood, Watch } from '../types'
import { dozeAfter, lineFor, parsePack, pickFor } from './pack'
import type { FrameName, Pack } from './pack'

const watch = atom({ plugin: 'lowlight', key: 'watch' } as const, { mood: 'idle', tool: null } as Watch)
const current = atom({ plugin: 'lowlight', key: 'current' } as const, null as string | null)
const chosen = atom({ plugin: 'lowlight', key: 'chosen' } as const, null as string | null)
const isHidden = atom({ plugin: 'lowlight', key: 'isHidden' } as const, false)

const IDLE: FrameName[] = ['idle-0', 'idle-1', 'idle-2', 'idle-3']
const WORK: FrameName[] = ['work-0', 'work-1', 'work-2', 'work-3']
const SLEEP: FrameName[] = ['sleep-0', 'sleep-0', 'sleep-1', 'sleep-1']
const WORK_STEP = 250
const SLEEP_STEP = 2000
const GHOST = 120

type Dollar = EngineInterface

// Module state: a reload clears it, which only restarts the animation.
const live = {
  packs: new Map<string, Pack>(),
  bundled: new Set<string>(),
  pack: undefined as Pack | undefined,
  site: undefined as string | undefined,
  frame: 'idle-0' as FrameName,
  tick: 0,
  ticker: undefined as Timer | undefined,
  doze: undefined as Timer | undefined,
  problems: [] as string[],
}

function source(name: FrameName) {
  return { file: live.pack!.frames[name], format: 'png' as const }
}

async function show($: Dollar, name: FrameName) {
  live.frame = name
  if (live.site && live.pack) await $.ui.blit({ requestId: live.site, key: 'pet', source: source(name) })
}

async function loadFrom($: Dollar, dir: string, isBundled: boolean) {
  if (!(await $.fs.exists(dir))) return
  for (const entry of await $.fs.list(dir)) {
    const at = `${dir}/${entry.name}`
    if (!(await $.fs.exists(`${at}/pack.json`))) continue
    try {
      const raw: unknown = JSON.parse(await $.fs.read(`${at}/pack.json`))
      const files = (await $.fs.exists(`${at}/frames`)) ? await $.fs.list(`${at}/frames`) : []
      const present = new Set<string>(files.map(f => f.name.replace(/\.png$/, '')))
      const parsed = parsePack(raw, at, present)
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

async function choose($: Dollar) {
  const pin = await read($, chosen)
  const name = pin && live.packs.has(pin) ? pin : pickFor(await $.session.root(), roster())
  live.pack = name ? live.packs.get(name) : undefined
  await update($, current, () => live.pack?.name ?? null)
}

function runTicker($: Dollar, mood: Mood) {
  live.ticker?.cancel()
  const pack = live.pack
  if (!pack) return
  live.tick = 0
  const step = mood === 'work' ? WORK_STEP : mood === 'sleep' ? SLEEP_STEP : pack.idleStep
  live.ticker = $.clock.every(step, () => {
    live.tick += 1
    const t = live.tick
    if (mood === 'work') return void show($, WORK[t % WORK.length]!)
    if (mood === 'sleep') return void show($, SLEEP[t % SLEEP.length]!)
    const roll = Math.random()
    if (roll < 0.08) return void show($, 'blink')
    if (roll < 0.12) return void show($, Math.random() < 0.5 ? 'glance-l' : 'glance-r')
    return void show($, IDLE[t % IDLE.length]!)
  })
}

function armDoze($: Dollar) {
  live.doze?.cancel()
  if (!live.pack) return
  const after = dozeAfter(live.pack, new Date().getHours())
  if (after === null) return
  live.doze = $.clock.after(after, async () => {
    await update($, watch, w => ({ ...w, mood: 'sleep' as Mood }))
    runTicker($, 'sleep')
    await show($, 'sleep-0')
  })
}

async function setMood($: Dollar, mood: Mood, tool: string | null) {
  await update($, watch, () => ({ mood, tool }))
  if (mood === 'idle') armDoze($)
  else live.doze?.cancel()
  runTicker($, mood === 'flinch' ? 'idle' : mood)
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
    await setMood($, 'idle', null)
    return next(e)
  })

  on('command.run', { command: 'lowlight' }, async ($, e) => {
    const arg = e.args.trim().toLowerCase()
    if (arg === 'hide' || arg === 'show') {
      await update($, isHidden, () => arg === 'hide')
      if (arg === 'hide') {
        live.ticker?.cancel()
        live.doze?.cancel()
      } else await setMood($, 'idle', null)
      return { text: arg === 'hide' ? 'lowlight: off shift.' : `lowlight: ${live.pack?.title ?? 'nobody'} is back.` }
    }
    if (arg === 'list' || arg === '') {
      const rows = roster().map(n => {
        const p = live.packs.get(n)!
        return `${n === live.pack?.name ? '●' : '○'} ${n}: ${p.about || p.title}`
      })
      const skipped = live.problems.map(p => `✕ ${p}`)
      return { text: ['lowlight packs (~/.config/lowlight/packs):', ...rows, ...skipped].join('\n') }
    }
    if (arg === 'auto' || live.packs.has(arg)) {
      const pin = arg === 'auto' ? null : arg
      await update($, chosen, () => pin)
      await $.store.set('chosen', pin)
      await choose($)
      await setMood($, 'idle', null)
      await show($, 'idle-0')
      return { text: `lowlight: ${live.pack?.title ?? 'nobody'} has the watch${pin ? '' : ' (picked by project)'}.` }
    }
    return { text: `lowlight: no pack named "${arg}". /lowlight list shows what is installed.` }
  })

  // A pet never stands in Claude's way: if a hook of ours fails, the prompt and the
  // tool call go on as if lowlight were not there.
  on('prompt.submit', async ($, e, next) => {
    await setMood($, 'work', null)
    return next(e)
  }).catch(($, e, next) => next(e))

  on('tool.call', async ($, e, next) => {
    await update($, watch, w => ({ ...w, mood: 'work' as Mood, tool: e.tool }))
    const ran = await next(e)
    if (ran.deny === undefined && ran.isError === true) {
      live.ticker?.cancel()
      await update($, watch, () => ({ mood: 'flinch' as Mood, tool: e.tool }))
      await show($, 'flinch-0')
      await $.clock.sleep(GHOST)
      await show($, 'flinch-1')
      await $.clock.sleep(GHOST)
      await show($, 'work-0')
      runTicker($, 'work')
    }
    return ran
  }).catch(($, e, next) => next(e))

  on('turn.complete', async ($, e, next) => {
    const w = await read($, watch)
    // a failure stays on screen in words until the next prompt; the pet calms down
    if (w.mood === 'flinch') {
      runTicker($, 'idle')
      armDoze($)
    } else await setMood($, 'idle', null)
    return next(e)
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const pack = live.pack
    if (e.surface !== 'terminal' || e.props.hasSurvey || !pack || (await read($, isHidden))) return next(e)
    await read($, current) // redraw when the pack changes
    live.site = e.requestId
    const w = await read($, watch)
    const now = new Date()
    const project = (await $.session.root()).split('/').pop() ?? ''
    const line = lineFor(pack, w.mood, { hour: now.getHours(), minute: now.getMinutes(), tool: w.tool, project })
    const c = pack.colors
    const { Box, Text, Image } = $.ui.resolve(e)

    return (
      <Box flexDirection="row" gap={2}>
        <Image key="pet" source={source(live.frame)} columns={pack.columns} rows={pack.rows} alt={pack.name} />
        <Box flexDirection="column" justifyContent="center">
          <Box flexDirection="row" gap={1}>
            <Text color={c.title} weight="bold">{pack.title}</Text>
            <Text color={c.dim}>· {project}</Text>
          </Box>
          <Text color={c.text}>{line}</Text>
          {w.mood === 'work' && w.tool ? <Text color={c.signal}>■ {w.tool}</Text> : null}
          {w.mood === 'flinch' ? <Text color={c.danger}>✕ {w.tool ?? 'a tool'} failed</Text> : null}
        </Box>
      </Box>
    )
  })
}
