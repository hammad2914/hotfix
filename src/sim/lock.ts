import type { Sim, Source, Ticket } from './engine'

interface Waiter {
  alone: boolean
  done: boolean
  resume: (t: Ticket | null) => void
}

/**
 * A table lock. Any number may share it, or one may have it alone.
 *
 * The line is strictly first come, first served, as in a real database. So one
 * that wants the table alone also holds up everybody who arrives after it.
 */
export class Lock {
  private sharing = 0
  private taken = false
  private epoch = 0
  private line: Waiter[] = []
  readonly shared: Source
  readonly alone: Source

  constructor(private sim: Sim) {
    this.shared = this.source(false)
    this.alone = this.source(true)
  }

  get waiting() {
    return this.line.length
  }

  /** Drop every holder and everyone in line, as a restart does. */
  reset() {
    this.epoch++
    this.sharing = 0
    this.taken = false
    const dropped = this.line
    this.line = []
    for (const w of dropped) this.settle(w, null)
  }

  private source(alone: boolean): Source {
    const source: Source = {
      request: (timeout, resume) => {
        const w: Waiter = { alone, done: false, resume }
        this.line.push(w)
        this.serve()
        const giveUp = () => {
          if (w.done) return
          this.line.splice(this.line.indexOf(w), 1)
          this.settle(w, null)
          this.serve()
        }
        if (!w.done && Number.isFinite(timeout)) this.sim.after(timeout, giveUp)
        return giveUp
      },
      release: (ticket) => {
        if (ticket.epoch !== this.epoch) return
        if (alone) this.taken = false
        else this.sharing--
        this.serve()
      },
    }
    return source
  }

  private settle(w: Waiter, ticket: Ticket | null) {
    w.done = true
    this.sim.after(0, () => w.resume(ticket))
  }

  private serve() {
    while (this.line.length) {
      const next = this.line[0]!
      if (this.taken || (next.alone && this.sharing)) return
      this.line.shift()
      if (next.alone) this.taken = true
      else this.sharing++
      this.settle(next, { pool: next.alone ? this.alone : this.shared, epoch: this.epoch })
    }
  }
}
