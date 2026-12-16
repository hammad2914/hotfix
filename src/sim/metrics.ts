/** Counts and averages in fixed time buckets: the same thing a monitoring tool keeps. */

export const BUCKET = 30

interface Cell {
  sum: number
  n: number
}

export interface Point {
  t: number
  v: number | null
}

export class Metrics {
  private cells = new Map<string, Map<number, Cell>>()

  constructor(
    private clock: { now: number },
    readonly start: number,
  ) {}

  private cell(key: string): Cell {
    let m = this.cells.get(key)
    if (!m) this.cells.set(key, (m = new Map()))
    const b = Math.floor(this.clock.now / BUCKET)
    let c = m.get(b)
    if (!c) m.set(b, (c = { sum: 0, n: 0 }))
    return c
  }

  count(key: string, by = 1) {
    const c = this.cell(key)
    c.sum += by
    c.n++
  }

  /** Record a measured value: a duration, or how full something is right now. */
  sample(key: string, value: number) {
    this.count(key, value)
  }

  private buckets() {
    const first = Math.ceil(this.start / BUCKET)
    const last = Math.floor(this.clock.now / BUCKET) - 1
    return Array.from({ length: Math.max(0, last - first + 1) }, (_, i) => first + i)
  }

  perMinute(key: string): Point[] {
    const m = this.cells.get(key)
    return this.buckets().map((b) => ({ t: b * BUCKET, v: ((m?.get(b)?.sum ?? 0) * 60) / BUCKET }))
  }

  average(key: string): Point[] {
    const m = this.cells.get(key)
    return this.buckets().map((b) => {
      const c = m?.get(b)
      return { t: b * BUCKET, v: c && c.n ? c.sum / c.n : null }
    })
  }

  /** `part` as a percentage of `part + rest`. */
  share(part: string, rest: string): Point[] {
    const p = this.cells.get(part)
    const r = this.cells.get(rest)
    return this.buckets().map((b) => {
      const a = p?.get(b)?.sum ?? 0
      const total = a + (r?.get(b)?.sum ?? 0)
      return { t: b * BUCKET, v: total ? (a / total) * 100 : null }
    })
  }

  /** Sum over the last `seconds`, for the live numbers on the map. */
  recent(key: string, seconds: number): number {
    const m = this.cells.get(key)
    if (!m) return 0
    const last = Math.floor(this.clock.now / BUCKET)
    const back = Math.round(seconds / BUCKET)
    let sum = 0
    for (let b = last - back; b <= last; b++) sum += m.get(b)?.sum ?? 0
    return sum
  }
}
