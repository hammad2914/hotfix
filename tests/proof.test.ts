import { expect, test } from 'vitest'
import { Incident } from '../src/game/incident'
import { levels } from '../src/game/levels'

const find = (variant: string) => levels.find((l) => l.stories[variant])!

/** Press a fix at once, then wait until orders go through. */
function fixed(variant: string, action: string) {
  const game = new Incident(find(variant), variant, 1)
  game.act(action)
  game.skip()
  for (let i = 0; i < 6 && !game.calm; i++) {
    game.wait()
    game.skip()
  }
  expect(game.calm).toBe(true)
  return game
}

function open(game: Incident, id: string) {
  game.look(id)
  game.skip()
  const view = game.world.looks.find((l) => l.id === id)!.view()
  return JSON.stringify(view)
}

test('every cause has proof, and every proof is something the player can open', () => {
  for (const level of levels) {
    for (const [variant, story] of Object.entries(level.stories)) {
      const looks = level.make(variant, 1).looks
      expect(story.proof.length, variant).toBeGreaterThan(0)
      for (const id of story.proof) expect(looks.find((l) => l.id === id)?.node, `${variant}: ${id}`).toBeTruthy()
      // If everything counted as proof, choosing would mean nothing.
      expect(story.proof.length, variant).toBeLessThan(looks.length / 2 + 1)
    }
  }
})

test('undoing the release and guessing is not enough any more', () => {
  const game = fixed('memory', 'rollback')
  game.close('memory', 'servers.graphs')
  expect(game.step).toBeNull() // Nothing was opened, so nothing can be shown.

  open(game, 'changes')
  game.close('memory', 'changes')
  expect(game.step).toBeNull() // A recent change is not proof.

  open(game, 'customers.graphs')
  game.close('memory', 'customers.graphs')
  game.skip()
  expect(game.result).toMatchObject({ stayedFixed: true, named: true, rightCause: false, marks: 2 })
})

test('fixing first and proving it afterwards earns the mark', () => {
  const game = fixed('memory', 'rollback')
  open(game, 'servers.graphs')
  game.close('memory', 'servers.graphs')
  game.skip()
  expect(game.result).toMatchObject({ named: true, rightCause: true, marks: 3 })
})

test('the first answer counts, also when the second one is right', () => {
  const game = new Incident(find('leak'), 'leak', 1)
  open(game, 'customers.graphs')
  open(game, 'app.logs')
  game.act('restart')
  game.skip()
  expect(game.calm).toBe(true)
  game.close('spike', 'customers.graphs')
  game.skip()
  expect(game.result).toBeNull()
  game.act('rollback')
  game.skip()
  for (let i = 0; i < 4 && !game.calm; i++) {
    game.wait()
    game.skip()
  }
  game.close('leak', 'app.logs')
  game.skip()
  expect(game.result).toMatchObject({ stayedFixed: false, named: false, rightCause: false })
})

test('the proof can still be read after the fix', () => {
  expect(open(fixed('dropped', 'index'), 'db.plan')).toContain('When the alarm rang')
  expect(open(fixed('stats', 'numbers'), 'db.plan')).toContain('"900"')
  expect(open(fixed('session', 'session'), 'db.logs')).toContain('Support session: opened a transaction')
  expect(open(fixed('check', 'check'), 'servers.why')).toContain('allowed 0.2 s')
  expect(open(fixed('certificate', 'certificates'), 'gateway.logs')).toContain('The old one ended today')
  expect(open(fixed('password', 'restart'), 'db.logs')).toContain('wrong password')
  expect(open(fixed('job', 'job'), 'centreA.work')).toContain('It was every 5 minutes')
  expect(open(fixed('twomains', 'restart'), 'main.logs')).toContain('Machine 2 is the main database now')
})
