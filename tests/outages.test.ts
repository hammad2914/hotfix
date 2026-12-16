import { describe, expect, test } from 'vitest'
import { Incident } from '../src/game/incident'
import { levels } from '../src/game/levels'

/** What really solves each outage. Everything else must fail or come back. */
const solves: Record<string, string[]> = {
  leak: ['rollback'],
  slow: ['rollback'],
  spike: ['servers'],
  stampede: ['single'],
  full: ['settings', 'memory', 'single'],
  key: ['rollback'],
  email: ['receipts'],
  retries: ['retries', 'backup'],
  export: ['export'],
  stale: ['copies'],
  crash: ['rollback'],
  chat: ['chat'],
  heavy: ['rollback', 'lazy'],
  rerender: ['banner'],
  pileup: ['drivers'],
  rules: ['rules'],
  cookie: ['test'],
  renewal: ['logins', 'share'],
  dropped: ['index'],
  stats: ['numbers'],
  nplusone: ['rollback'],
  migration: ['column', 'report'],
  session: ['session'],
  deadlock: ['rollback'],
  backlog: ['cleanup', 'readmain'],
  paused: ['dashboard', 'copyA', 'readmain'],
  twomains: ['restart'],
  memory: ['rollback'],
  disk: ['logging'],
  check: ['check'],
  certificate: ['certificates'],
  // Undoing the release restarts the servers too, and then they read the new password.
  password: ['restart', 'rollback'],
  setting: ['setting', 'rollback'],
  scaler: ['scaler', 'fixed'],
  job: ['job'],
  link: ['move', 'fixed'],
}

const SEEDS = [1, 2, 3, 4]

/** Six minutes of reading, then one fix, then wait up to 4 minutes for calm. */
function play(level: (typeof levels)[number], variant: string, seed: number, fix: string) {
  const game = new Incident(level, variant, seed)
  for (let i = 0; i < 6; i++) {
    game.wait()
    game.skip()
  }
  game.act(fix)
  game.skip()
  for (let i = 0; i < 4 && !game.calm; i++) {
    game.wait()
    game.skip()
  }
  const calm = game.calm
  const lost = game.lost
  if (calm) {
    const proof = level.stories[variant]!.proof[0]!
    game.opened.add(proof)
    game.close(variant, proof)
    game.skip()
  }
  return { calm, lost, held: !!game.result?.stayedFixed, result: game.result }
}

for (const level of levels) {
  for (const [variant, story] of Object.entries(level.stories)) {
    describe(`level ${level.id}, ${variant}`, () => {
      test('is quiet at first and clearly broken when the alarm rings', () => {
        for (const seed of SEEDS) {
          const early = level.make(variant, seed)
          early.sim.runUntil(-900)
          expect(early.failing(600)).toBeLessThan(0.03)
          early.sim.runUntil(0)
          expect(early.failing(45)).toBeGreaterThan(0.5)
        }
      })

      test.each(solves[variant]!)('%s fixes it for good', (fix) => {
        for (const seed of SEEDS) expect(play(level, variant, seed, fix)).toMatchObject({ calm: true, held: true })
      })

      test.each(level.actions.map((a) => a.id).filter((a) => !solves[variant]!.includes(a)))('%s does not fix it for good', (fix) => {
        for (const seed of SEEDS.slice(0, 2)) expect(play(level, variant, seed, fix).held).toBe(false)
      })

      test('a careful player can earn all three marks', () => {
        for (const seed of SEEDS) {
          const { lost, result } = play(level, variant, seed, solves[variant]![0]!)
          expect(lost, `seed ${seed}`).toBeLessThanOrEqual(story.par)
          expect(result!.marks).toBe(3)
        }
      })
    })
  }
}

test('every cause has its own name, because progress is saved under it', () => {
  const names = levels.flatMap((l) => Object.keys(l.stories))
  expect(new Set(names).size).toBe(names.length)
})

test('the same seed always gives the same outage', () => {
  const run = () => play(levels[0]!, 'leak', 42, 'rollback').lost
  expect(run()).toBe(run())
})
