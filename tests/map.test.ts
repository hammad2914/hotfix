import { describe, expect, test } from 'vitest'
import { Incident } from '../src/game/incident'
import { levels } from '../src/game/levels'
import { camera, gatesOf } from '../src/ui/map'

const sizes = [
  [1920, 510],
  [1360, 433],
  [1280, 388],
  [800, 480],
  [432, 496],
  [375, 432],
] as const

describe.each(sizes)('the picture at %i by %i', (w, h) => {
  test.each(levels.map((l) => [l.headline, l] as const))('%s: every gate is in view', (_, level) => {
    const { world } = new Incident(level, Object.keys(level.stories)[0]!, 3)
    const cam = camera(w, h, 0.62)
    for (const gate of gatesOf(cam, level, (id) => world.node(id)))
      for (const [x, y, size] of [gate.far, gate.near]) {
        expect(x, `${gate.node.name} across`).toBeGreaterThan(0)
        expect(x, `${gate.node.name} across`).toBeLessThan(w)
        expect(y - gate.high * size, `${gate.node.name} top`).toBeGreaterThan(h * 0.15)
        expect(y, `${gate.node.name} foot`).toBeLessThan(h * 0.96)
      }
  })

  test('a point on the screen and the ground below it belong together', () => {
    const cam = camera(w, h, 0.62)
    const [x, y] = cam.on(cam.under(w * 0.7, h * 0.6))
    expect(x).toBeCloseTo(w * 0.7)
    expect(y).toBeCloseTo(h * 0.6)
  })
})
