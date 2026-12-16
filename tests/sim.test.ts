import { expect, test } from 'vitest'
import { Cores } from '../src/sim/cores'
import { acquire, Sim, sleep, type Source } from '../src/sim/engine'
import { Lock } from '../src/sim/lock'

/** Ask for a lock at `at`, keep it for `keep` seconds, and note when it was given. */
function holder(sim: Sim, log: string[], name: string, lock: Source, at: number, keep: number, patience = 1000) {
  sim.at(at, () =>
    sim.start(
      (function* () {
        const ticket = yield acquire(lock, patience)
        log.push(`${name} ${ticket ? 'got it' : 'gave up'} at ${Math.round(sim.now)}`)
        if (!ticket) return
        yield sleep(keep)
        ticket.pool.release(ticket)
      })(),
    ),
  )
}

test('a lock is shared by readers, but one that wants it alone holds up everybody behind it', () => {
  const sim = new Sim(0, 1)
  const lock = new Lock(sim)
  const log: string[] = []
  holder(sim, log, 'report', lock.shared, 1, 20)
  holder(sim, log, 'order 1', lock.shared, 2, 1)
  holder(sim, log, 'change', lock.alone, 5, 3)
  holder(sim, log, 'order 2', lock.shared, 6, 1)
  sim.runUntil(60)
  expect(log).toEqual(['report got it at 1', 'order 1 got it at 2', 'change got it at 21', 'order 2 got it at 24'])
})

test('when the one that wants it alone gives up, the others go on at once', () => {
  const sim = new Sim(0, 1)
  const lock = new Lock(sim)
  const log: string[] = []
  holder(sim, log, 'report', lock.shared, 1, 50)
  holder(sim, log, 'change', lock.alone, 5, 3, 10)
  holder(sim, log, 'order', lock.shared, 6, 1)
  sim.runUntil(60)
  expect(log).toEqual(['report got it at 1', 'change gave up at 15', 'order got it at 15'])
  expect(lock.waiting).toBe(0)
})

test('work slows down when there is more of it than cores, and stops at its limit', () => {
  const sim = new Sim(0, 1)
  const cores = new Cores(sim, 2)
  const ends: string[] = []
  const start = (work: number, limit: number) => sim.start(cores.run(work, limit, (ok) => ends.push(`${ok ? 'done' : 'cancelled'} at ${Math.round(sim.now)}`)))
  for (let i = 0; i < 4; i++) start(5, 100)
  sim.runUntil(30)
  expect(ends).toEqual(Array(4).fill('done at 10'))
  start(50, 8)
  sim.runUntil(60)
  expect(ends[4]).toBe('cancelled at 38')
  expect(cores.active).toBe(0)
})
