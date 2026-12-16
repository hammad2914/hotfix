import { expect, test } from 'vitest'
import { Incident } from '../src/game/incident'
import { levels, paths, rungsOf } from '../src/game/levels'
import { parts } from '../src/game/parts'
import { guidedOutage } from '../src/game/progress'

const guided = levels.filter((l) => l.guide)

test('every path has a guided first call', () => {
  expect(guided.map((l) => l.rank)).toEqual(['Intern', 'Intern', 'Intern', 'Intern'])
  for (const p of paths) expect(guidedOutage(rungsOf(p.id)[2]!).level.step).toBe(1)
})

test.each(guided.map((l) => [l.path, l] as const))('following the guide on the %s path earns all three marks', (_, level) => {
  for (const seed of [1, 2, 3, 4, 5, 6]) {
    const { variant, steps } = level.guide!
    const game = new Incident(level, variant, seed)
    expect(game.stage).toBe(1)
    for (const s of steps) {
      expect(game.stage).toBe(s === steps[0] ? 1 : 2)
      if (s.open) game.look(s.open)
      else game.act(s.fix!)
      expect(game.step, 'the guide points at something that exists').not.toBeNull()
      game.skip()
    }
    for (let i = 0; i < 3 && !game.calm; i++) {
      game.wait()
      game.skip()
    }
    expect(game.stage).toBe(3)
    // The first clue is also the proof, as the last words of the guide say.
    game.close(variant, steps[0]!.open!)
    game.skip()
    expect(game.result!.marks).toBe(3)
  }
})

test('an Intern has at most four fixes to choose from', () => {
  for (const l of levels.filter((l) => l.step === 1)) expect(l.actions.length).toBeLessThanOrEqual(4)
})

test('every part on the picture is explained', () => {
  for (const l of levels) for (const n of l.nodes) expect(parts[n.name], n.name).toBeTruthy()
})
