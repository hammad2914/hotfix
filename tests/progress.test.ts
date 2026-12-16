import { expect, test } from 'vitest'
import { levels, rungs, rungsOf, sources } from '../src/game/levels'
import type { Result } from '../src/game/incident'
import { chooseOutage, nextLevel, record, unlocked, type Progress } from '../src/game/progress'

const start: Progress = { path: 'backend', best: {}, passed: [], causes: {} }
const result = (marks: number, rightCause = true, lost = 1000): Result => ({
  handedOver: false, stayedFixed: true, named: true, rightCause, underPar: false, marks, lost, minutes: 5, squares: '',
})
const [one, two] = [levels[0]!, levels[1]!]

test('two marks open the next level, one does not', () => {
  expect(unlocked(record(start, one, 'leak', result(1)), two)).toBe(false)
  const passed = record(start, one, 'leak', result(2))
  expect(unlocked(passed, two)).toBe(true)
  expect(nextLevel(passed, 'backend')).toBe(two)
})

test('a lucky fix with the wrong cause does not pass', () => {
  expect(unlocked(record(start, one, 'leak', result(2, false)), two)).toBe(false)
})

test('a worse result never replaces a better one', () => {
  const p = record(record(start, one, 'leak', result(3)), one, 'slow', result(1))
  expect(p.best[1]!.marks).toBe(3)
})

test('handing over is remembered but is not a result', () => {
  const p = record(start, one, 'leak', { ...result(0, false), handedOver: true })
  expect(p.best[1]).toBeUndefined()
  expect(p.causes.leak).toEqual({ seen: 1, right: false })
})

test('new causes come first, then the ones that were missed', () => {
  let p = record(start, one, 'leak', result(3))
  expect(['slow', 'spike']).toContain(chooseOutage(p, one, { level: one, variant: 'leak' }).variant)
  p = record(record(p, one, 'slow', result(1, false)), one, 'spike', result(3))
  expect(chooseOutage(p, one, { level: one, variant: 'spike' }).variant).toBe('slow')
})

test('every level has its own number, because progress is saved under it', () => {
  expect(new Set(rungs.map((r) => r.id)).size).toBe(rungs.length)
})

test('a mix call can be any outage of its rank, from all four teams', () => {
  for (const rung of rungsOf('mix')) {
    const from = sources(rung)
    expect(from.map((l) => l.path)).toEqual(['backend', 'frontend', 'database', 'devops'])
    expect(from.every((l) => l.rank === rung.rank)).toBe(true)
  }
})

test('twelve mix calls show twelve different outages, never the same team twice in a row while others are left', () => {
  const rung = rungsOf('mix')[0]!
  for (let round = 0; round < 20; round++) {
    let p = start
    let last = null as ReturnType<typeof chooseOutage> | null
    const met = new Set<string>()
    for (let i = 0; i < 12; i++) {
      const next = chooseOutage(p, rung, last)
      const left = sources(rung).filter((l) => Object.keys(l.stories).some((v) => !met.has(v)))
      if (last && left.some((l) => l.path !== last!.level.path)) expect(next.level.path).not.toBe(last.level.path)
      met.add(next.variant)
      p = record(p, rung, next.variant, result(3))
      last = next
    }
    expect(met.size).toBe(12)
  }
})

test('passing a mix call opens the next mix level only', () => {
  const [first, second] = rungsOf('mix')
  const p = record(start, first!, 'leak', result(2))
  expect(unlocked(p, second!)).toBe(true)
  expect(unlocked(p, two)).toBe(false)
  // The outage itself still counts as met, whichever path it was met on.
  expect(p.causes.leak).toEqual({ seen: 1, right: true })
})
