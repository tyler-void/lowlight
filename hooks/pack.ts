// The lowlight pack format (docs/PACK.md): reading a pack.json, choosing its lines,
// its doze time and its frame fallbacks. Pure functions, no `$`, so tests run them
// directly.

import type { Mood } from '../types'

/** Every frame name a pack may ship, in the order the engine thinks of them. */
export const FRAME_NAMES = [
  'idle-0', 'idle-1', 'idle-2', 'idle-3',
  'blink', 'glance-l', 'glance-r',
  'work-0', 'work-1', 'work-2', 'work-3',
  'flinch-0', 'flinch-1',
  'sleep-0', 'sleep-1',
] as const
export type FrameName = (typeof FRAME_NAMES)[number]

export const MOODS: Mood[] = ['idle', 'work', 'flinch', 'sleep']

export type Variant = {
  /** [from, to) in local hours, 0-24; wraps past midnight when from > to */
  hours?: [number, number]
  /** true: only when a tool name is known; false: only when it is not */
  tool?: boolean
  text: string
}

export type Doze = { hours?: [number, number]; after: number | null }

export type Colors = { title: string; text: string; dim: string; signal: string; danger: string }

export type Pack = {
  name: string
  title: string
  about: string
  columns: number
  rows: number
  idleStep: number
  doze: Doze[]
  lines: Record<Mood, Variant[]>
  colors: Colors
  /** absolute path of the pack's folder */
  dir: string
  /** every frame name -> the file that stands in for it (itself, or a fallback) */
  frames: Record<FrameName, string>
}

/** Catppuccin Mocha, for packs that bring no colours of their own. */
export const DEFAULT_COLORS: Colors = {
  title: '#cdd6f4',
  text: '#a6adc8',
  dim: '#7f849c',
  signal: '#74c7ec',
  danger: '#f38ba8',
}

// What a missing frame borrows, tried in order; idle-0 is the one frame a pack must have.
const FALLBACK: Record<FrameName, FrameName[]> = {
  'idle-0': [],
  'idle-1': ['idle-0'],
  'idle-2': ['idle-1', 'idle-0'],
  'idle-3': ['idle-1', 'idle-0'],
  blink: ['idle-0'],
  'glance-l': ['idle-0'],
  'glance-r': ['idle-0'],
  'work-0': ['idle-0'],
  'work-1': ['work-0', 'idle-1', 'idle-0'],
  'work-2': ['work-0', 'idle-2', 'idle-0'],
  'work-3': ['work-1', 'work-0', 'idle-3', 'idle-0'],
  'flinch-0': ['blink', 'idle-0'],
  'flinch-1': ['flinch-0', 'idle-0'],
  'sleep-0': ['blink', 'idle-0'],
  'sleep-1': ['sleep-0', 'blink', 'idle-0'],
}

export const inHours = (hour: number, [from, to]: [number, number]): boolean =>
  from <= to ? hour >= from && hour < to : hour >= from || hour < to

const fits = (v: { hours?: [number, number]; tool?: boolean }, hour: number, tool: string | null) =>
  (v.hours === undefined || inHours(hour, v.hours)) &&
  (v.tool === undefined || v.tool === (tool !== null))

export type LineContext = { hour: number; minute: number; tool: string | null; project: string }

/** The first variant that fits, with {tool}, {time} and {project} filled in. */
export const lineFor = (pack: Pack, mood: Mood, ctx: LineContext): string => {
  const v = pack.lines[mood].find(one => fits(one, ctx.hour, ctx.tool))
  if (!v) return ''
  const time = `${String(ctx.hour).padStart(2, '0')}:${String(ctx.minute).padStart(2, '0')}`
  return v.text
    .replaceAll('{tool}', ctx.tool ?? 'it')
    .replaceAll('{time}', time)
    .replaceAll('{project}', ctx.project)
}

/** Milliseconds of quiet before the pack falls asleep at this hour; null = it keeps watch. */
export const dozeAfter = (pack: Pack, hour: number): number | null => {
  const rule = pack.doze.find(one => fits(one, hour, null))
  return rule === undefined || rule.after === null ? null : rule.after * 1000
}

/** A stable pick per project path (FNV-1a), so each repo keeps its own watcher. */
export const pickFor = (path: string, names: string[]): string | undefined => {
  if (names.length === 0) return undefined
  let h = 2166136261
  for (let i = 0; i < path.length; i += 1) h = Math.imul(h ^ path.charCodeAt(i), 16777619)
  return [...names].sort()[(h >>> 0) % names.length]
}

const isHours = (x: unknown): x is [number, number] =>
  Array.isArray(x) && x.length === 2 && x.every(n => typeof n === 'number' && n >= 0 && n <= 24)

/**
 * Checks a parsed pack.json against the format; returns the pack, or the first
 * problem as a sentence. `present` is the set of frame files found in frames/.
 */
export const parsePack = (raw: unknown, dir: string, present: Set<string>): Pack | string => {
  if (typeof raw !== 'object' || raw === null) return 'pack.json is not an object'
  const p = raw as Record<string, unknown>
  if (p.format !== 1) return 'format must be 1'
  if (typeof p.name !== 'string' || !/^[a-z0-9][a-z0-9-]*$/.test(p.name)) return 'name must be lower-case letters, digits and dashes'
  if (typeof p.title !== 'string' || p.title.length === 0 || p.title.length > 24) return 'title must be 1 to 24 characters'
  const size = p.size as { columns?: unknown; rows?: unknown } | undefined
  const columns = size?.columns ?? 16
  const rows = size?.rows ?? 6
  if (typeof columns !== 'number' || columns < 4 || columns > 40) return 'size.columns must be 4 to 40'
  if (typeof rows !== 'number' || rows < 2 || rows > 12) return 'size.rows must be 2 to 12'
  const idleStep = p.idleStep ?? 1000
  if (typeof idleStep !== 'number' || idleStep < 250) return 'idleStep must be at least 250 (ms)'
  const doze = (p.doze ?? [{ after: 180 }]) as unknown
  if (!Array.isArray(doze)) return 'doze must be a list'
  for (const d of doze) {
    if (typeof d !== 'object' || d === null) return 'each doze rule must be an object'
    if (d.hours !== undefined && !isHours(d.hours)) return 'doze hours must be [from, to] in 0-24'
    if (d.after !== null && (typeof d.after !== 'number' || d.after < 10)) return 'doze after must be null or at least 10 (s)'
  }
  const lines = p.lines as Record<string, unknown> | undefined
  if (typeof lines !== 'object' || lines === null) return 'lines is missing'
  for (const mood of MOODS) {
    const list = lines[mood]
    if (!Array.isArray(list) || list.length === 0) return `lines.${mood} needs at least one line`
    for (const v of list) {
      if (typeof v?.text !== 'string') return `every line in lines.${mood} needs text`
      if (v.text.length > 80) return `a line in lines.${mood} is over 80 characters`
      if (v.hours !== undefined && !isHours(v.hours)) return `hours in lines.${mood} must be [from, to] in 0-24`
      if (v.tool !== undefined && typeof v.tool !== 'boolean') return `tool in lines.${mood} must be true or false`
    }
  }
  if (!present.has('idle-0')) return 'frames/idle-0.png is missing (the one frame every pack needs)'
  const frames = {} as Record<FrameName, string>
  for (const name of FRAME_NAMES) {
    const use = present.has(name) ? name : FALLBACK[name].find(f => present.has(f)) ?? 'idle-0'
    frames[name] = `${dir}/frames/${use}.png`
  }
  const colors = { ...DEFAULT_COLORS, ...((p.colors ?? {}) as Partial<Colors>) }
  return {
    name: p.name,
    title: p.title,
    about: typeof p.about === 'string' ? p.about : '',
    columns,
    rows,
    idleStep,
    doze: doze as Doze[],
    lines: lines as Record<Mood, Variant[]>,
    colors,
    dir,
    frames,
  }
}
