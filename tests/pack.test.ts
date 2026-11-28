import { expect, test } from 'claude-code/testing'

import { dozeAfter, inHours, lineFor, parsePack, pickFor } from '../hooks/pack'
import type { Pack } from '../hooks/pack'

const RAW = {
  format: 1,
  name: 'night-owl',
  title: 'OWL',
  doze: [{ hours: [20, 6], after: null }, { after: 180 }],
  lines: {
    idle: [{ hours: [20, 6], text: '(on watch, {time})' }, { text: '(day shift)' }],
    work: [{ tool: true, text: '(logging {tool})' }, { text: '(taking notes)' }],
    flinch: [{ text: '({tool} failed in {project})' }],
    sleep: [{ text: '(asleep)' }],
  },
}

const load = (present: string[]) => parsePack(RAW, '/p/night-owl', new Set(present))

test('hours wrap past midnight', async () => {
  expect(inHours(23, [20, 6])).toBe(true)
  expect(inHours(3, [20, 6])).toBe(true)
  expect(inHours(6, [20, 6])).toBe(false)
  expect(inHours(9, [6, 12])).toBe(true)
  expect(inHours(12, [6, 12])).toBe(false)
})

test('a pack with only idle-0 loads, and every frame falls back to it', async () => {
  const pack = load(['idle-0']) as Pack
  expect(typeof pack).toBe('object')
  expect(pack.frames['work-3']).toBe('/p/night-owl/frames/idle-0.png')
  expect(pack.frames['sleep-1']).toBe('/p/night-owl/frames/idle-0.png')
})

test('missing frames borrow the nearest one they have', async () => {
  const pack = load(['idle-0', 'idle-1', 'blink', 'work-0']) as Pack
  expect(pack.frames['work-1']).toBe('/p/night-owl/frames/work-0.png')
  expect(pack.frames['sleep-0']).toBe('/p/night-owl/frames/blink.png')
  expect(pack.frames['idle-3']).toBe('/p/night-owl/frames/idle-1.png')
})

test('a pack without idle-0, or with a bad field, is refused in words', async () => {
  expect(load(['idle-1'])).toBe('frames/idle-0.png is missing (the one frame every pack needs)')
  expect(parsePack({ ...RAW, name: 'Night Owl' }, '/p', new Set(['idle-0']))).toBe(
    'name must be lower-case letters, digits and dashes',
  )
  expect(parsePack({ ...RAW, lines: { ...RAW.lines, sleep: [] } }, '/p', new Set(['idle-0']))).toBe(
    'lines.sleep needs at least one line',
  )
})

test('lines pick the first fit and fill the blanks', async () => {
  const pack = load(['idle-0']) as Pack
  const ctx = { hour: 3, minute: 7, tool: null, project: 'lowlight' }
  expect(lineFor(pack, 'idle', ctx)).toBe('(on watch, 03:07)')
  expect(lineFor(pack, 'idle', { ...ctx, hour: 14 })).toBe('(day shift)')
  expect(lineFor(pack, 'work', { ...ctx, tool: 'Bash' })).toBe('(logging Bash)')
  expect(lineFor(pack, 'work', ctx)).toBe('(taking notes)')
  expect(lineFor(pack, 'flinch', { ...ctx, tool: 'Edit' })).toBe('(Edit failed in lowlight)')
})

test('doze: null keeps watch, a number is seconds', async () => {
  const pack = load(['idle-0']) as Pack
  expect(dozeAfter(pack, 2)).toBe(null)
  expect(dozeAfter(pack, 14)).toBe(180_000)
})

test('each project keeps the same pick, whatever order the packs load in', async () => {
  const a = pickFor('/home/me/Projects/one', ['cat', 'owl', 'panda'])
  expect(pickFor('/home/me/Projects/one', ['panda', 'cat', 'owl'])).toBe(a)
  expect(pickFor('/x', [])).toBe(undefined)
})
