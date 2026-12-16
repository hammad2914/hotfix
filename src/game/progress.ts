import { rungsOf, sources, type LevelDef, type PathId, type Rung } from './levels'
import type { Result } from './incident'

/** Saved in the player's own browser. There is no account and nothing is sent anywhere. */

const KEY = 'hotfix.progress.v1'
export const MARKS_TO_PASS = 2

export interface Best {
  marks: number
  lost: number
  minutes: number
}

export interface Progress {
  path: PathId | null
  best: Record<number, Best>
  /** Levels passed. A lucky fix is not enough: the cause has to be named and proven. */
  passed: number[]
  /** For each cause: how often it came up, and whether the last answer was right. */
  causes: Record<string, { seen: number; right: boolean }>
}

const empty = (): Progress => ({ path: null, best: {}, passed: [], causes: {} })

export function load(): Progress {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Progress | null
    return saved && typeof saved === 'object' ? { ...empty(), ...saved } : empty()
  } catch {
    return empty()
  }
}

export function save(p: Progress) {
  try {
    localStorage.setItem(KEY, JSON.stringify(p))
  } catch {
    // Private windows may refuse to store anything. The game still works.
  }
}

export const unlocked = (p: Progress, rung: Rung) => rung.step === 1 || p.passed.includes(rungsOf(rung.path)[rung.step - 2]!.id)

/** The next thing worth playing on a path: the first level not passed, or else the weakest. */
export function nextLevel(p: Progress, path: PathId): Rung {
  const open = rungsOf(path).filter((l) => unlocked(p, l))
  return open.find((l) => !p.passed.includes(l.id)) ?? open.toSorted((a, b) => (p.best[a.id]?.marks ?? 0) - (p.best[b.id]?.marks ?? 0))[0]!
}

export interface Outage {
  level: LevelDef
  variant: string
}

/** Something new first, then what was got wrong, then anything but the last one. */
export function chooseOutage(p: Progress, rung: Rung, last: Outage | null, random = Math.random): Outage {
  const all = sources(rung).flatMap((level) => Object.keys(level.stories).map((variant) => ({ level, variant })))
  const others = all.filter((o) => o.variant !== last?.variant)
  const unseen = all.filter((o) => !p.causes[o.variant])
  const missed = others.filter((o) => p.causes[o.variant] && !p.causes[o.variant]!.right)
  const from = unseen.length ? unseen : missed.length ? missed : others
  // On the Mix path, the next call should come from another team if one is left.
  const elsewhere = from.filter((o) => o.level.path !== last?.level.path)
  const pick = rung.path === 'mix' && elsewhere.length ? elsewhere : from
  return pick[Math.floor(random() * pick.length)]!
}

/** The outage a new player is walked through. It is on the first level of the path they chose. */
export function guidedOutage(rung: Rung, random = Math.random): Outage {
  const from = sources(rungsOf(rung.path)[0]!)
  const level = from[Math.floor(random() * from.length)]!
  return { level, variant: level.guide!.variant }
}

export function record(p: Progress, rung: Rung, variant: string, r: Result): Progress {
  const old = p.best[rung.id]
  const better = !old || r.marks > old.marks || (r.marks === old.marks && r.lost < old.lost)
  const pass = r.rightCause && r.marks >= MARKS_TO_PASS && !p.passed.includes(rung.id)
  return {
    ...p,
    passed: pass ? [...p.passed, rung.id] : p.passed,
    best: !r.handedOver && better ? { ...p.best, [rung.id]: { marks: r.marks, lost: r.lost, minutes: r.minutes } } : p.best,
    causes: { ...p.causes, [variant]: { seen: (p.causes[variant]?.seen ?? 0) + 1, right: r.rightCause } },
  }
}
