import { backend } from './backend'
import { database } from './database'
import { devops } from './devops'
import { frontend } from './frontend'
import { mix } from './mix'
import type { LevelDef, PathId, Rung } from './types'

export type { ActionDef, GuideStep, LevelDef, NodeDef, PathId, Rung, Story } from './types'

export const paths: { id: PathId; name: string; label?: string }[] = [
  { id: 'backend', name: 'Backend' },
  { id: 'frontend', name: 'Frontend' },
  { id: 'database', name: 'Database' },
  { id: 'devops', name: 'DevOps' },
  { id: 'mix', name: 'Mix', label: 'A mix of everything' },
]

export const levels: LevelDef[] = [...backend, ...frontend, ...database, ...devops]
export const rungs: Rung[] = [...levels, ...mix]

export const levelsOf = (path: PathId) => levels.filter((l) => l.path === path)
export const rungsOf = (path: PathId) => rungs.filter((r) => r.path === path)
export const pathName = (path: PathId) => paths.find((p) => p.id === path)!.name

/** The levels a call on this rung can come from: one, or for the Mix path one of each team. */
export const sources = (rung: Rung) => (rung.path === 'mix' ? levels.filter((l) => l.step === rung.step) : levels.filter((l) => l.id === rung.id))
