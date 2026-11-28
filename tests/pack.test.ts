import { expect, test } from 'claude-code/testing'

import { clipForTool, dozeAfter, flavorFor, framePath, inHours, lineFor, parsePack, pickFor, stride } from '../hooks/pack'
import type { Pack } from '../hooks/pack'

const RAW = {
  format: 2,
  name: 'night-owl',
  title: 'OWL',
  size: { columns: 16, rows: 5 },
  runway: 20,
  flavors: ['mocha', 'latte'],
  clips: {
    idle: { frames: 2, fps: 12, loop: true },
    think: { frames: 2, fps: 12, loop: true },
    run: { frames: 2, fps: 24, loop: true, move: 1 },
    hop: { frames: 2, fps: 24 },
  },
  on: { thinking: 'think', done: 'hop' },
  tools: { Bash: 'run', '*': 'think' },
  doze: [{ hours: [20, 6], after: null }, { after: 180 }],
  lines: {
    idle: [{ hours: [20, 6], text: '(on watch, {time})' }, { text: '(day shift)' }],
    run: [{ tool: true, text: '(chasing {tool})' }],
    error: [{ text: '({tool} failed in {project})' }],
  },
}

const ALL = new Set(['idle-0', 'idle-1', 'think-0', 'think-1', 'run-0', 'run-1', 'hop-0', 'hop-1'])
const load = (raw: object = RAW, have = ALL) => parsePack(raw, '/p/owl', () => have)
const pack = () => load() as Pack
const ctx = { hour: 3, minute: 7, tool: null, project: 'lowlight' }

test('hours wrap past midnight', async () => {
  expect(inHours(23, [20, 6])).toBe(true)
  expect(inHours(3, [20, 6])).toBe(true)
  expect(inHours(6, [20, 6])).toBe(false)
})

test('a full pack loads; moments it leaves out play idle', async () => {
  const p = pack()
  expect(p.on.thinking).toBe('think')
  expect(p.on.error).toBe('idle')
  expect(p.clips.run!.move).toBe(1)
})

test('a missing frame, an unknown clip or a bad field is refused in words', async () => {
  const missing = new Set([...ALL].filter(f => f !== 'run-1'))
  expect(load(RAW, missing)).toBe('frames/mocha/run-1.png is missing')
  expect(load({ ...RAW, on: { done: 'dance' } })).toBe('on.done names "dance", which is not a clip')
  expect(load({ ...RAW, tools: { Bash: 'fly' } })).toBe('tools.Bash names "fly", which is not a clip')
  expect(load({ ...RAW, format: 1 })).toBe('format must be 2 (see docs/PACK.md)')
  expect(load({ ...RAW, clips: { ...RAW.clips, run: { frames: 2, fps: 30 } } })).toBe('clip run: fps must be above 0 and at most 24')
})

test('fidgets default to blink and look, if the pack has them, and must be clips', async () => {
  expect(pack().fidgets).toEqual([])
  expect(load({ ...RAW, fidgets: ['hop', 'hop', 'idle'] }) as Pack).toHaveProperty('fidgets', ['hop', 'hop', 'idle'])
  expect(load({ ...RAW, fidgets: ['dance'] })).toBe('fidgets names "dance", which is not a clip')
})

test('tools pick their clip, then "*", then thinking', async () => {
  expect(clipForTool(pack(), 'Bash')).toBe('run')
  expect(clipForTool(pack(), 'Read')).toBe('think')
})

test('lines: the clip first, then the moment, then idle', async () => {
  const p = pack()
  expect(lineFor(p, 'run', 'thinking', { ...ctx, tool: 'Bash' })).toBe('(chasing Bash)')
  expect(lineFor(p, 'idle', 'error', { ...ctx, tool: 'Edit' })).toBe('(Edit failed in lowlight)')
  expect(lineFor(p, 'think', 'thinking', ctx)).toBe('(on watch, 03:07)')
  expect(lineFor(p, 'think', 'thinking', { ...ctx, hour: 14 })).toBe('(day shift)')
})

test('the theme picks the flavour, if the pack has it', async () => {
  expect(flavorFor('light', ['mocha', 'latte'])).toBe('latte')
  expect(flavorFor('dark-daltonized', ['mocha', 'latte'])).toBe('mocha')
  expect(flavorFor('light-ansi', ['mocha'])).toBe('mocha')
  expect(framePath(pack(), 'latte', 'run', 1, true)).toBe('/p/owl/frames/latte/run-1-l.png')
})

test('the runway: walk right, turn at the end, walk back', async () => {
  expect(stride(19, 1, 1, 20)).toEqual({ x: 20, dir: -1 })
  expect(stride(20, -1, 1, 20)).toEqual({ x: 19, dir: -1 })
  expect(stride(1, -1, 1, 20)).toEqual({ x: 0, dir: 1 })
  expect(stride(5, 1, 0, 20)).toEqual({ x: 5, dir: 1 })
})

test('doze, and the same pick per project', async () => {
  expect(dozeAfter(pack(), 2)).toBe(null)
  expect(dozeAfter(pack(), 14)).toBe(180_000)
  const a = pickFor('/home/me/Projects/one', ['cat', 'owl', 'panda'])
  expect(pickFor('/home/me/Projects/one', ['panda', 'cat', 'owl'])).toBe(a)
})
