import { writeFileSync } from 'node:fs'
import { test } from 'vitest'
import { Incident } from '../src/game/incident'
import { levels, levelsOf, type PathId } from '../src/game/levels'

/**
 * Not a check, but a report to read while tuning a level. It writes probe.txt:
 * how each outage builds up, and what every fix does to it.
 *
 *   PROBE=frontend npx vitest run tests/probe.test.ts
 */
test.skipIf(!process.env.PROBE)('probe', { timeout: 300_000 }, () => {
  const out: string[] = []
  const chosen = process.env.PROBE === 'all' ? levels : levelsOf(process.env.PROBE as PathId)
  for (const level of chosen) {
    for (const variant of Object.keys(level.stories)) {
      const world = level.make(variant, 7)
      const before = [-900, -600, -400, -300, -200, -100, 0].map((t) => {
        world.sim.runUntil(t)
        return world.failing(60).toFixed(2)
      })
      out.push('', `${level.path} ${level.step}, ${variant}. Failing before the alarm: ${before.join(' ')}`)
      for (const action of level.actions) {
        const runs = [7, 8].map((seed) => {
          const game = new Incident(level, variant, seed)
          const wait = () => {
            game.wait()
            game.skip()
          }
          for (let i = 0; i < 6; i++) wait()
          game.act(action.id)
          game.skip()
          const after = game.world.failing(30).toFixed(2)
          const lost = game.lost
          const at = game.now
          for (let i = 0; i < 3 && !game.calm; i++) wait()
          if (!game.calm) return `${after} $${lost} not calm`
          const proof = level.stories[variant]!.proof[0]!
          game.opened.add(proof)
          game.close(variant, proof)
          game.skip()
          return `${after} $${lost} ${game.result ? 'HELD' : `back after ${Math.round((game.now - at) / 60)} min`}`
        })
        out.push(`  ${action.id.padEnd(10)} ${runs.join('   ')}`)
      }
    }
  }
  writeFileSync('probe.txt', out.join('\n'))
})
