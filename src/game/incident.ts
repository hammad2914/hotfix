import type { LevelDef } from './levels'
import type { World } from './world'

export const HINT_PRICE = 1000
const VERIFY = 30 * 60

export interface GameEvent {
  t: number
  kind: 'alarm' | 'fix' | 'hint' | 'closed' | 'back'
  title: string
  text?: string
}

export interface Result {
  handedOver: boolean
  stayedFixed: boolean
  /** The first cause named was the right one, whether proven or not. */
  named: boolean
  /** It was right, and so was the evidence chosen for it. */
  rightCause: boolean
  underPar: boolean
  marks: number
  lost: number
  minutes: number
  squares: string
}

interface Step {
  label: string
  from: number
  until: number
  at?: { time: number; run: () => void }
  stop?: () => boolean
  finish: () => void
}

/**
 * One outage from alarm to report. Time stands still until the player does
 * something; `advance` then moves the simulation, either animated by the page or
 * in one go by the tests.
 */
export class Incident {
  readonly world: World
  readonly opened = new Set<string>()
  readonly used = new Set<string>()
  events: GameEvent[]
  hints: string[] = []
  step: Step | null = null
  result: Result | null = null
  private spent = 0
  private guesses: { cause: string; proof: string }[] = []
  private returns = 0
  private health: number[] = []

  constructor(
    readonly level: LevelDef,
    readonly variant: string,
    readonly seed: number,
  ) {
    this.world = level.make(variant, seed)
    this.world.sim.runUntil(0)
    this.events = [{ t: 0, kind: 'alarm', title: level.headline, text: level.alarm }]
  }

  get now() {
    return this.world.sim.now
  }

  get lost() {
    return this.world.lost + this.spent
  }

  get story() {
    return this.level.stories[this.variant]!
  }

  /** Orders are going through, so the incident may be closed. */
  get calm() {
    return this.now > 0 && this.world.failing(30) < 0.05
  }

  /** Where the player is: 1 find clues, 2 fix it, 3 prove it. Calm alone proves nothing, because some outages come in waves. */
  get stage(): 1 | 2 | 3 {
    if (this.calm && this.used.size) return 3
    return this.opened.size ? 2 : 1
  }

  /** The evidence the player chose when closing for the first time. */
  get firstProof() {
    return this.guesses[0]?.proof
  }

  get progress() {
    return this.step ? (this.now - this.step.from) / (this.step.until - this.step.from) : 0
  }

  look(id: string) {
    const look = this.world.looks.find((l) => l.id === id)!
    if (this.step || this.result || this.opened.has(id)) return
    this.begin(look.label, look.minutes * 60, () => this.opened.add(id))
  }

  act(id: string) {
    const action = this.level.actions.find((a) => a.id === id)!
    if (this.step || this.result || (this.used.has(id) && !action.again)) return
    const before = this.world.failing(45)
    let done = ''
    const seconds = action.minutes * 60
    this.begin(
      action.label,
      seconds,
      () => {
        this.used.add(id)
        this.events.unshift({ t: this.now, kind: 'fix', title: action.label, text: `${done} ${outcome(before, this.world.failing(30))}` })
      },
      { time: this.now + Math.max(5, seconds - this.level.settle), run: () => (done = this.world.apply(id)) },
    )
  }

  wait() {
    if (!this.step && !this.result) this.begin('Waiting', 60, () => {})
  }

  hint() {
    if (this.step || this.result || this.hints.length >= 3) return
    const text = this.story.hints[this.hints.length]!
    this.hints.push(text)
    this.spent += HINT_PRICE
    this.events.unshift({ t: this.now, kind: 'hint', title: 'A senior engineer says', text })
  }

  /** What the player has read and may point to. A recent change is a suspect, not a proof. */
  get evidence() {
    return this.world.looks.filter((l) => l.node && this.opened.has(l.id))
  }

  /** Say what the cause was and what proves it, then see whether the next half hour stays quiet. */
  close(cause: string, proof: string) {
    if (this.step || this.result || !this.calm || !this.evidence.some((l) => l.id === proof)) return
    const closedAt = this.now
    this.guesses.push({ cause, proof })
    let back = false
    this.begin(
      'Watching the next 30 minutes',
      VERIFY,
      () => {
        if (!back) return this.finish(closedAt, false)
        this.returns++
        this.events.unshift({
          t: this.now,
          kind: 'back',
          title: 'It broke again',
          text: 'Orders are failing again, so the real cause is still there.',
        })
      },
      undefined,
      () => (back = this.now > closedAt + 60 && this.world.failing(60) > 0.3),
    )
  }

  handOver() {
    if (this.step || this.result) return
    this.finish(this.now, true)
  }

  private begin(label: string, seconds: number, finish: () => void, at?: Step['at'], stop?: () => boolean) {
    this.step = { label, from: this.now, until: this.now + seconds, finish, at, stop }
  }

  /** Move the simulation forward by up to `seconds`. Returns false once nothing is left to do. */
  advance(seconds: number): boolean {
    const step = this.step
    if (!step) return false
    const target = Math.min(step.until, this.now + seconds)
    while (this.now < target) {
      if (step.at && this.now >= step.at.time) {
        step.at.run()
        step.at = undefined
      }
      const next = Math.min(target, this.now + 5, step.at?.time ?? Infinity)
      const minute = Math.floor(next / 60)
      this.world.sim.runUntil(next)
      if (minute > this.health.length) this.health.push(this.world.failing(60))
      if (step.stop?.()) return this.end(step)
    }
    return this.now >= step.until ? this.end(step) : true
  }

  private end(step: Step) {
    this.step = null
    step.finish()
    return false
  }

  /** Run the current step to its end at once. */
  skip() {
    while (this.step) this.advance(600)
  }

  private finish(closedAt: number, handedOver: boolean) {
    const stayedFixed = !handedOver && this.returns === 0
    const first = this.guesses[0]
    const named = !handedOver && first?.cause === this.variant
    const rightCause = named && this.story.proof.includes(first!.proof)
    const underPar = !handedOver && this.lost <= this.story.par
    this.result = {
      handedOver,
      stayedFixed,
      named,
      rightCause,
      underPar,
      marks: [stayedFixed, rightCause, underPar].filter(Boolean).length,
      lost: this.lost,
      minutes: Math.max(1, Math.round(closedAt / 60)),
      squares: squares(this.health.slice(0, Math.max(1, Math.round(closedAt / 60))), !handedOver),
    }
    this.events.unshift({ t: closedAt, kind: 'closed', title: handedOver ? 'Handed over' : 'Closed' })
  }
}

export function outcome(before: number, after: number) {
  if (after < 0.05) return before < 0.05 ? 'Orders are still going through.' : 'Orders are going through again.'
  if (after > before + 0.12) return 'More orders are failing than before.'
  if (after < before - 0.2) return 'Fewer orders are failing, but it is not fixed.'
  return 'Orders are failing as much as before.'
}

/** At most ten squares, each covering an equal part of the outage. */
function squares(health: number[], fixed: boolean) {
  const n = Math.min(10, Math.max(1, health.length))
  return Array.from({ length: n }, (_, i) => {
    const part = health.slice(Math.floor((i * health.length) / n), Math.floor(((i + 1) * health.length) / n))
    const worst = fixed && i === n - 1 ? part.at(-1)! : Math.max(0, ...part)
    return worst > 0.5 ? '🟥' : worst > 0.08 ? '🟨' : '🟩'
  }).join('')
}
