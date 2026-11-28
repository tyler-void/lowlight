// The lowlight pack format (docs/PACK.md), format 2: named clips, what Claude's actions
// play, Catppuccin flavours, and a runway for clips that move. Pure functions, no `$`,
// so tests run them directly.

import type { Flavor, Moment } from '../types'
export type { Flavor, Moment }

export const MOMENTS: Moment[] = ['idle', 'prompt', 'thinking', 'error', 'done', 'sleep', 'wake']

export type Clip = {
  /** frame count: frames/<flavor>/<clip>-<i>.png, i from 0 */
  frames: number
  /** frames per second */
  fps: number
  /** loops until something else happens; otherwise plays once and hands back */
  loop: boolean
  /** cells moved along the runway per frame (0: stays put). Left-facing frames are <clip>-<i>-l.png */
  move: number
}

export type Variant = {
  /** [from, to) in local hours, 0-24; wraps past midnight when from > to */
  hours?: [number, number]
  /** true: only when a tool name is known; false: only when it is not */
  tool?: boolean
  text: string
}

export type Doze = { hours?: [number, number]; after: number | null }

export type Colors = { title: string; text: string; dim: string; signal: string; danger: string; bar: string }

export type Pack = {
  name: string
  title: string
  about: string
  columns: number
  rows: number
  /** extra columns the pet may move across */
  runway: number
  flavors: Flavor[]
  clips: Record<string, Clip>
  /** moment -> clip */
  on: Record<Moment, string>
  /** tool name (or "*") -> clip */
  tools: Record<string, string>
  /** one-shot clips the idle loop plays now and then; repeat a name to weight it */
  fidgets: string[]
  doze: Doze[]
  /** clip name or moment -> lines; looked up clip first, then moment, then "idle" */
  lines: Record<string, Variant[]>
  colors: Record<Flavor, Colors>
  dir: string
}

/** Theme keys follow the person's Claude Code theme; the signal is Catppuccin Sapphire. */
export const DEFAULT_COLORS: Record<Flavor, Colors> = {
  mocha: { title: 'text', text: 'subtle', dim: 'inactive', signal: '#74c7ec', danger: 'error', bar: '#585b70' },
  latte: { title: 'text', text: 'subtle', dim: 'inactive', signal: '#209fb5', danger: 'error', bar: '#acb0be' },
}

const CLIP_DEFAULTS: Clip = { frames: 1, fps: 4, loop: false, move: 0 }

export const inHours = (hour: number, [from, to]: [number, number]): boolean =>
  from <= to ? hour >= from && hour < to : hour >= from || hour < to

const fits = (v: { hours?: [number, number]; tool?: boolean }, hour: number, tool: string | null) =>
  (v.hours === undefined || inHours(hour, v.hours)) &&
  (v.tool === undefined || v.tool === (tool !== null))

export type LineContext = { hour: number; minute: number; tool: string | null; project: string }

/**
 * The line for what is playing: the clip's own lines, else the moment's, else idle's.
 * A failure is the exception: its line wins over whatever clip plays it.
 */
export const lineFor = (pack: Pack, clip: string, moment: Moment, ctx: LineContext): string => {
  const order = moment === 'error' ? ['error', clip, 'idle'] : [clip, moment, 'idle']
  for (const key of order) {
    const v = pack.lines[key]?.find(one => fits(one, ctx.hour, ctx.tool))
    if (v) {
      const time = `${String(ctx.hour).padStart(2, '0')}:${String(ctx.minute).padStart(2, '0')}`
      return v.text
        .replaceAll('{tool}', ctx.tool ?? 'it')
        .replaceAll('{time}', time)
        .replaceAll('{project}', ctx.project)
    }
  }
  return ''
}

/** The clip a tool call plays: its own entry, else "*", else the thinking clip. */
export const clipForTool = (pack: Pack, tool: string): string =>
  pack.tools[tool] ?? pack.tools['*'] ?? pack.on.thinking

/** Milliseconds of quiet before the pack falls asleep at this hour; null = it keeps watch. */
export const dozeAfter = (pack: Pack, hour: number): number | null => {
  const rule = pack.doze.find(one => fits(one, hour, null))
  return rule === undefined || rule.after === null ? null : rule.after * 1000
}

/** A stable pick per project path (FNV-1a), so each repo keeps its own pet. */
export const pickFor = (path: string, names: string[]): string | undefined => {
  if (names.length === 0) return undefined
  let h = 2166136261
  for (let i = 0; i < path.length; i += 1) h = Math.imul(h ^ path.charCodeAt(i), 16777619)
  return [...names].sort()[(h >>> 0) % names.length]
}

/** Claude Code's theme setting -> the Catppuccin flavour that sits on it. */
export const flavorFor = (theme: unknown, flavors: Flavor[]): Flavor => {
  const want: Flavor = typeof theme === 'string' && theme.includes('light') ? 'latte' : 'mocha'
  return flavors.includes(want) ? want : flavors[0]!
}

/** The file for one frame. `left` asks for the left-facing one of a moving clip. */
export const framePath = (pack: Pack, flavor: Flavor, clip: string, i: number, left = false): string =>
  `${pack.dir}/frames/${flavor}/${clip}-${i}${left ? '-l' : ''}.png`

/**
 * One step along the runway: the next position and heading, turning at either end.
 * `x` is in cells from the left, `dir` is 1 (right) or -1 (left).
 */
export const stride = (x: number, dir: 1 | -1, move: number, runway: number): { x: number; dir: 1 | -1 } => {
  if (move <= 0 || runway <= 0) return { x: Math.max(0, Math.min(x, runway)), dir }
  let next = x + dir * move
  let heading = dir
  if (next >= runway) { next = runway; heading = -1 }
  if (next <= 0) { next = 0; heading = 1 }
  return { x: next, dir: heading }
}

const isHours = (x: unknown): x is [number, number] =>
  Array.isArray(x) && x.length === 2 && x.every(n => typeof n === 'number' && n >= 0 && n <= 24)

/**
 * Checks a parsed pack.json against format 2; returns the pack, or the first problem as a
 * sentence. `present(flavor)` lists the frame files found in frames/<flavor>/.
 */
export const parsePack = (raw: unknown, dir: string, present: (f: Flavor) => Set<string>): Pack | string => {
  if (typeof raw !== 'object' || raw === null) return 'pack.json is not an object'
  const p = raw as Record<string, any>
  if (p.format !== 2) return 'format must be 2 (see docs/PACK.md)'
  if (typeof p.name !== 'string' || !/^[a-z0-9][a-z0-9-]*$/.test(p.name)) return 'name must be lower-case letters, digits and dashes'
  if (typeof p.title !== 'string' || p.title.length === 0 || p.title.length > 24) return 'title must be 1 to 24 characters'
  const columns = p.size?.columns ?? 16
  const rows = p.size?.rows ?? 5
  if (typeof columns !== 'number' || columns < 4 || columns > 40) return 'size.columns must be 4 to 40'
  if (typeof rows !== 'number' || rows < 2 || rows > 12) return 'size.rows must be 2 to 12'
  const runway = p.runway ?? 0
  if (typeof runway !== 'number' || runway < 0 || runway > 80) return 'runway must be 0 to 80 (cells)'
  const flavors: Flavor[] = p.flavors ?? ['mocha']
  if (!Array.isArray(flavors) || flavors.length === 0 || flavors.some(f => f !== 'mocha' && f !== 'latte'))
    return 'flavors must list "mocha" and/or "latte"'

  if (typeof p.clips !== 'object' || p.clips === null) return 'clips is missing'
  const clips: Record<string, Clip> = {}
  for (const [name, c] of Object.entries(p.clips as Record<string, any>)) {
    if (!/^[a-z][a-z0-9-]*$/.test(name)) return `clip "${name}": names are lower-case letters, digits and dashes`
    const clip = { ...CLIP_DEFAULTS, ...c } as Clip
    if (!Number.isInteger(clip.frames) || clip.frames < 1 || clip.frames > 64) return `clip ${name}: frames must be 1 to 64`
    if (typeof clip.fps !== 'number' || clip.fps <= 0 || clip.fps > 24) return `clip ${name}: fps must be above 0 and at most 24`
    if (typeof clip.move !== 'number' || clip.move < 0 || clip.move > 4) return `clip ${name}: move must be 0 to 4 (cells per frame)`
    for (const f of flavors) {
      const have = present(f)
      for (let i = 0; i < clip.frames; i += 1) {
        if (!have.has(`${name}-${i}`)) return `frames/${f}/${name}-${i}.png is missing`
      }
    }
    clips[name] = clip
  }
  if (!clips.idle) return 'a clip named "idle" is required'

  const on = { ...(p.on ?? {}) } as Record<Moment, string>
  for (const m of MOMENTS) {
    on[m] = on[m] ?? 'idle'
    if (!clips[on[m]]) return `on.${m} names "${on[m]}", which is not a clip`
  }
  const tools = (p.tools ?? {}) as Record<string, string>
  for (const [tool, clip] of Object.entries(tools)) if (!clips[clip]) return `tools.${tool} names "${clip}", which is not a clip`

  const fidgets = (p.fidgets ?? ['blink', 'look'].filter(n => clips[n])) as string[]
  if (!Array.isArray(fidgets)) return 'fidgets must be a list of clip names'
  for (const f of fidgets) if (!clips[f]) return `fidgets names "${f}", which is not a clip`

  const doze = (p.doze ?? [{ after: 180 }]) as Doze[]
  if (!Array.isArray(doze)) return 'doze must be a list'
  for (const d of doze) {
    if (d.hours !== undefined && !isHours(d.hours)) return 'doze hours must be [from, to] in 0-24'
    if (d.after !== null && (typeof d.after !== 'number' || d.after < 10)) return 'doze after must be null or at least 10 (s)'
  }
  const lines = (p.lines ?? {}) as Record<string, Variant[]>
  if (!Array.isArray(lines.idle) || lines.idle.length === 0) return 'lines.idle needs at least one line'
  for (const [key, list] of Object.entries(lines)) {
    if (!Array.isArray(list)) return `lines.${key} must be a list`
    for (const v of list) {
      if (typeof v?.text !== 'string') return `every line in lines.${key} needs text`
      if (v.text.length > 80) return `a line in lines.${key} is over 80 characters`
      if (v.hours !== undefined && !isHours(v.hours)) return `hours in lines.${key} must be [from, to] in 0-24`
    }
  }
  const colors = {
    mocha: { ...DEFAULT_COLORS.mocha, ...(p.colors?.mocha ?? {}) },
    latte: { ...DEFAULT_COLORS.latte, ...(p.colors?.latte ?? {}) },
  }
  return {
    name: p.name, title: p.title, about: typeof p.about === 'string' ? p.about : '',
    columns, rows, runway, flavors, clips, on, tools, fidgets, doze, lines, colors, dir,
  }
}
