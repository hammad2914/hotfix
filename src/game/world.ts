import { Sim, type Process } from '../sim/engine'
import { Metrics, type Point } from '../sim/metrics'

/** Seconds of normal and then broken history simulated before the alarm rings at 0. */
export const HISTORY = 30 * 60

export interface LogLine {
  t: number
  level: 'info' | 'warn' | 'error'
  text: string
}

export interface Change {
  t: number
  who: string
  text: string
}

export interface Chart {
  title: string
  unit: string
  points: Point[]
  /** Top of the scale when the value has a natural ceiling. */
  max?: number
  limit?: { value: number; label: string }
}

export interface Table {
  columns: string[]
  rows: string[][]
  note?: string
}

export type LookView =
  | { kind: 'charts'; charts: Chart[] }
  | { kind: 'log'; lines: LogLine[] }
  | { kind: 'table'; table: Table }
  | { kind: 'changes'; changes: Change[] }

export interface Look {
  id: string
  /** Which part of the map this belongs to; null means the whole system. */
  node: string | null
  label: string
  minutes: number
  view: () => LookView
}

export interface NodeState {
  /** Slots in use and total. */
  busy: number
  size: number
  waiting: number
  caption: string
  /** Words for these numbers, when they do not count slots in use. */
  text?: string
  /** Show them in red. Without it they turn red when all slots are in use. */
  hot?: boolean
  /** Takes no orders at all right now. */
  down?: boolean
  /** Machines the player can see come and go one by one. */
  units?: { name: string; up: boolean }[]
}

export interface Voice {
  t: number
  name: string
  text: string
}

const NAMES = ['Maya', 'Tom', 'Aisha', 'Luca', 'Priya', 'Dan', 'Yuki', 'Omar', 'Elena', 'Sam', 'Noor', 'Jonas', 'Ines', 'Kofi', 'Ruth', 'Wei']

/** Everything the outages share: customers, money, logs and restarts. */
export abstract class World {
  readonly sim: Sim
  readonly m: Metrics
  lost = 0
  /** Dollars lost with each failed order. */
  protected orderValue = 20
  /** Seconds a customer waits for an order to go through before giving up. */
  protected patience = 10
  /** 0 = nobody gets in, 1 = everybody does. Restarts close the door for a moment. */
  open = 1
  generation = 0
  voices: Voice[] = []
  protected voiceTexts: string[] = []
  private results: { t: number; ok: boolean }[] = []
  private logs = new Map<string, LogLine[]>()
  private quiet = new Map<string, { until: number; missed: number }>()
  private saidRecovered = true

  constructor(
    readonly variant: string,
    seed: number,
  ) {
    this.sim = new Sim(-HISTORY, seed)
    this.m = new Metrics(this.sim, -HISTORY)
    this.sim.every(25, () => this.speak())
  }

  abstract looks: Look[]
  abstract changes: Change[]
  abstract node(id: string): NodeState
  /** Do one fix and say what was done. Says nothing about whether it helped. */
  abstract apply(action: string): string

  /** Keep customers coming at `rate()` a second. Those turned away call `refused`. */
  protected arrivals(rate: () => number, process: () => Process, refused?: () => void) {
    const next = () => {
      if (this.sim.random() < this.open) this.sim.start(process())
      else refused?.()
      this.sim.after(this.sim.exp(1 / rate()), next)
    }
    this.sim.after(this.sim.exp(1 / rate()), next)
  }

  /** Start the clock on one order. Call the result when it ends; the first answer counts. */
  protected order() {
    const started = this.sim.now
    const generation = this.generation
    let settled = false
    const settle = (ok: boolean) => {
      if (settled) return
      settled = true
      this.settleOrder(ok)
    }
    this.sim.after(this.patience, () => settle(false))
    this.m.count('orders.started')
    return (ok: boolean) => {
      this.m.sample('orders.seconds', this.sim.now - started)
      // An order that was in flight during a restart is lost with it.
      settle(ok && generation === this.generation)
    }
  }

  protected settleOrder(ok: boolean) {
    this.m.count(ok ? 'orders.ok' : 'orders.failed')
    this.results.push({ t: this.sim.now, ok })
    if (this.results.length > 6000) this.results.splice(0, 3000)
    if (!ok && this.sim.now >= 0) this.lost += this.orderValue
  }

  /** Share of orders that failed in the last `seconds`, from 0 to 1. */
  failing(seconds = 45): number {
    let bad = 0
    let all = 0
    for (let i = this.results.length - 1; i >= 0; i--) {
      const r = this.results[i]!
      if (r.t < this.sim.now - seconds) break
      all++
      if (!r.ok) bad++
    }
    return all ? bad / all : 0
  }

  /** How many of the last 40 customers gave up. */
  protected lastCustomers(caption: string): NodeState {
    const last = this.results.slice(-40)
    const gaveUp = last.filter((r) => !r.ok).length
    return { busy: gaveUp, size: 40, waiting: 0, caption, text: `${gaveUp} of the last 40 gave up`, hot: gaveUp > 4 }
  }

  protected log(node: string, level: LogLine['level'], text: string) {
    const lines = this.logs.get(node) ?? []
    lines.push({ t: this.sim.now, level, text })
    if (lines.length > 300) lines.splice(0, 100)
    this.logs.set(node, lines)
  }

  /** Like `log`, but a message that repeats is written once per `gap` with a count. */
  protected logOften(node: string, level: LogLine['level'], key: string, gap: number, text: string) {
    const id = `${node}/${key}`
    const q = this.quiet.get(id)
    if (q && this.sim.now < q.until) {
      q.missed++
      return
    }
    this.log(node, level, q?.missed ? `${text} (and ${q.missed} more like this)` : text)
    this.quiet.set(id, { until: this.sim.now + gap, missed: 0 })
  }

  protected lines(node: string): LogLine[] {
    return (this.logs.get(node) ?? []).slice(-40).reverse()
  }

  /** Nobody gets in for `down` seconds, then traffic returns over `ramp` seconds. */
  protected closeDoor(down: number, ramp: number) {
    this.generation++
    this.open = 0
    const generation = this.generation
    const steps = Math.max(1, Math.round(ramp / 5))
    for (let i = 1; i <= steps; i++) {
      this.sim.after(down + ((i - 1) * ramp) / steps, () => {
        if (generation === this.generation) this.open = (i / steps) ** 2
      })
    }
  }

  private speak() {
    if (this.sim.now < -20) return
    const bad = this.failing(60)
    if (bad > 0.25) {
      this.saidRecovered = false
      if (this.sim.random() < 0.6) this.say(this.voiceTexts[Math.floor(this.sim.random() * this.voiceTexts.length)]!)
    } else if (bad < 0.04 && !this.saidRecovered) {
      this.saidRecovered = true
      this.say('It went through this time. Thank you.')
    }
  }

  private say(text: string) {
    if (this.voices.slice(-3).some((v) => v.text === text)) return
    const used = this.voices.slice(-6).map((v) => v.name)
    const free = NAMES.filter((n) => !used.includes(n))
    this.voices.push({ t: this.sim.now, name: free[Math.floor(this.sim.random() * free.length)]!, text })
  }

  protected customerLook(): Look {
    return {
      id: 'customers.graphs',
      node: 'customers',
      label: 'Order graphs',
      minutes: 1,
      view: () => ({
        kind: 'charts',
        charts: [
          { title: 'Orders started each minute', unit: '', points: this.m.perMinute('orders.started') },
          { title: 'Orders that failed', unit: '%', max: 100, points: this.m.share('orders.failed', 'orders.ok') },
        ],
      }),
    }
  }

  protected changesLook(): Look {
    return { id: 'changes', node: null, label: 'Recent changes', minutes: 1, view: () => ({ kind: 'changes', changes: this.changes }) }
  }

  protected customersNode(): NodeState {
    return { busy: 0, size: 0, waiting: 0, caption: 'Ordering dinner' }
  }
}
