/**
 * A small discrete-event simulator.
 *
 * Every customer request is a generator that says what it needs next: wait some
 * time, or take a slot from a limited pool. Nothing here knows about pizza, caches
 * or outages. Queues, timeouts and collapses come out of the rules by themselves.
 */

export type Command =
  | { kind: 'sleep'; seconds: number }
  | { kind: 'acquire'; pool: Source; timeout: number }

/** A process receives `Ticket | null` after an acquire (null means it timed out). */
export type Process = Generator<Command, void, Ticket | null>

export interface Ticket {
  pool: Source
  epoch: number
}

/** Anything a process can wait for: a slot in a pool, or a lock. */
export interface Source {
  /** `resume` gets null after `timeout` seconds. Calling the result gives up early. */
  request(timeout: number, resume: (t: Ticket | null) => void): () => void
  release(ticket: Ticket): void
}

interface Event {
  at: number
  seq: number
  run: () => void
}

/** Seeded random numbers, so one seed always replays the same outage. */
export function makeRandom(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export class Sim {
  now: number
  readonly random: () => number
  private heap: Event[] = []
  private seq = 0

  constructor(start: number, seed: number) {
    this.now = start
    this.random = makeRandom(seed)
  }

  /** Random gap with the given average: what real arrivals look like. */
  exp(mean: number) {
    return -Math.log(1 - this.random()) * mean
  }

  /** A duration that varies by about a fifth either way. */
  vary(mean: number) {
    return mean * (0.8 + this.random() * 0.4)
  }

  at(time: number, run: () => void) {
    const h = this.heap
    const e: Event = { at: Math.max(time, this.now), seq: this.seq++, run }
    let i = h.length
    h.push(e)
    while (i > 0) {
      const p = (i - 1) >> 1
      if (!before(e, h[p]!)) break
      h[i] = h[p]!
      i = p
    }
    h[i] = e
  }

  after(seconds: number, run: () => void) {
    this.at(this.now + seconds, run)
  }

  every(seconds: number, run: () => void) {
    const tick = () => {
      run()
      this.after(seconds, tick)
    }
    this.after(seconds, tick)
  }

  start(process: Process) {
    this.step(process, null)
  }

  private step(process: Process, value: Ticket | null) {
    const next = process.next(value)
    if (next.done) return
    const c = next.value
    if (c.kind === 'sleep') this.after(c.seconds, () => this.step(process, null))
    else c.pool.request(c.timeout, (ticket) => this.step(process, ticket))
  }

  runUntil(time: number) {
    while (this.heap.length && this.heap[0]!.at <= time) {
      const e = this.pop()
      this.now = e.at
      e.run()
    }
    this.now = time
  }

  private pop(): Event {
    const h = this.heap
    const top = h[0]!
    const last = h.pop()!
    if (h.length) {
      let i = 0
      for (;;) {
        let c = i * 2 + 1
        if (c >= h.length) break
        if (c + 1 < h.length && before(h[c + 1]!, h[c]!)) c++
        if (!before(h[c]!, last)) break
        h[i] = h[c]!
        i = c
      }
      h[i] = last
    }
    return top
  }
}

const before = (a: Event, b: Event) => a.at < b.at || (a.at === b.at && a.seq < b.seq)

interface Waiter {
  done: boolean
  resume: (t: Ticket | null) => void
}

/** A limited number of slots with a first-come, first-served line. */
export class Pool implements Source {
  inUse = 0
  waiting = 0
  private epoch = 0
  private line: Waiter[] = []
  private head = 0

  constructor(
    private sim: Sim,
    public size: number,
  ) {}

  request(timeout: number, resume: (t: Ticket | null) => void) {
    if (this.inUse < this.size) {
      this.inUse++
      const ticket = { pool: this, epoch: this.epoch }
      this.sim.after(0, () => resume(ticket))
      return () => {}
    }
    const w: Waiter = { done: false, resume }
    this.line.push(w)
    this.waiting++
    const giveUp = () => {
      if (w.done) return
      w.done = true
      this.waiting--
      resume(null)
    }
    this.sim.after(timeout, giveUp)
    return giveUp
  }

  release(ticket: Ticket) {
    // A slot taken before a restart no longer exists, so there is nothing to give back.
    if (ticket.epoch !== this.epoch) return
    this.inUse--
    this.serve()
  }

  resize(size: number) {
    this.size = size
    this.serve()
  }

  /** What a restart does: every held slot and everyone in line is dropped. */
  reset() {
    this.epoch++
    this.inUse = 0
    const dropped = this.line.slice(this.head).filter((w) => !w.done)
    this.line = []
    this.head = 0
    this.waiting = 0
    for (const w of dropped) {
      w.done = true
      this.sim.after(0, () => w.resume(null))
    }
  }

  private serve() {
    while (this.inUse < this.size && this.head < this.line.length) {
      const w = this.line[this.head++]!
      if (w.done) continue
      w.done = true
      this.waiting--
      this.inUse++
      const ticket = { pool: this, epoch: this.epoch }
      this.sim.after(0, () => w.resume(ticket))
    }
    if (this.head > 512) {
      this.line = this.line.slice(this.head)
      this.head = 0
    }
  }
}

export const sleep = (seconds: number): Command => ({ kind: 'sleep', seconds })
export const acquire = (pool: Source, timeout: number): Command => ({ kind: 'acquire', pool, timeout })
