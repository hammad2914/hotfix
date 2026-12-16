import type { World } from '../world'

/** Words in [[double brackets]] are explained when tapped. See glossary.ts. */

export interface NodeDef {
  id: string
  name: string
  /** Centre on the map in percent: wide screens, then phones. */
  wide: [number, number]
  tall: [number, number]
}

export interface ActionDef {
  id: string
  label: string
  minutes: number
  again?: boolean
}

export interface Story {
  title: string
  happened: string
  clue: string
  prevent: string
  /** Evidence that shows this cause and not one of the others, the clearest first. */
  proof: string[]
  /** Money a calm, careful engineer would lose on this one. */
  par: number
  hints: [string, string, string]
}

/** One thing to do in a guided outage: open a clue or press a fix. `say` tells the player what and why. */
export interface GuideStep {
  open?: string
  fix?: string
  say: string
}

export type PathId = 'backend' | 'frontend' | 'database' | 'devops' | 'mix'

/** One step of a path, as the player sees it on the first page. */
export interface Rung {
  /** Saved with the player's progress, so never change one. */
  id: number
  path: PathId
  /** 1 is the easiest level of its path. */
  step: number
  rank: string
  headline: string
  teaser: string
}

/** A rung with a system of its own. The Mix path has none: it borrows those of the others. */
export interface LevelDef extends Rung {
  alarm: string
  /** Seconds before the end of a fix that it takes effect, so its result can be seen. */
  settle: number
  nodes: NodeDef[]
  edges: [string, string][]
  actions: ActionDef[]
  causes: { id: string; label: string }[]
  stories: Record<string, Story>
  /** A walk through one of the outages, for a player's very first time. */
  guide?: { variant: string; steps: GuideStep[] }
  make: (variant: string, seed: number) => World
}
