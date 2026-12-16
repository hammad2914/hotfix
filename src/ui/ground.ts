/** What stands still in the picture of the app: the land, its houses and the roads. And the gates, which change with the app. */
import type { LevelDef } from '../game/levels'
import type { NodeState } from '../game/world'
import { bend, doorway, entry, exit, gatesOf, isBlocked, onTheWay, placeOf, unitPlace, type Camera, type Gate, type Spot, type UV } from './map'
import { paintGrain, paintSky, random } from './sky'

type Draw = CanvasRenderingContext2D

const fill = (g: Draw, points: Iterable<readonly [number, number, ...number[]]>, style: string | CanvasGradient) => {
  g.beginPath()
  for (const [x, y] of points) g.lineTo(x, y)
  g.closePath()
  g.fillStyle = style
  g.fill()
}

function glow(g: Draw, x: number, y: number, size: number, color: string, power: number) {
  const light = g.createRadialGradient(x, y, 0, x, y, size)
  light.addColorStop(0, `rgb(${color} / ${power})`)
  light.addColorStop(0.2, `rgb(${color} / ${power * 0.35})`)
  light.addColorStop(1, `rgb(${color} / 0)`)
  g.fillStyle = light
  g.fillRect(x - size, y - size, size * 2, size * 2)
}

interface Strip {
  path: UV[]
  /** Half its width at the beginning and at the end. */
  from: number
  to: number
  lanes: number
}

function stripsOf(cam: Camera, level: LevelDef, state: (id: string) => NodeState): Strip[] {
  const { unit } = cam
  const door = placeOf(cam, level.nodes[1]!)
  const broad = (back: boolean) => (cam.tall ? (back ? 0.075 : 0.135) * cam.w : (back ? 0.042 : 0.062) * cam.h)
  const strips: Strip[] = [false, true].map((back) => ({ path: bend(entry(cam, 0, back), doorway(cam, door, 0, back), 0.55), from: broad(back), to: 18 * unit, lanes: back ? 2 : 3 }))
  const spots = (id: string): UV[] => {
    const node = level.nodes.find((n) => n.id === id)!
    const count = state(id).units?.length ?? 1
    return Array.from({ length: count }, (_, i) => unitPlace(cam, node, i, count))
  }
  const way = onTheWay(level)
  const side = 13 * unit
  for (const [a, b] of level.edges) {
    if (a === 'customers') continue
    for (const p of spots(a))
      for (const q of spots(b)) strips.push({ path: bend(p, q), from: way.has(a) ? side : 7 * unit, to: way.has(a) ? side : 7 * unit, lanes: way.has(a) ? 2 : 1 })
  }
  // On to the kitchen.
  const keep = cam.tall || isBlocked(level) ? 1 : 0.3
  for (const n of level.nodes.slice(1))
    if (way.has(n.id) && !level.edges.some(([a]) => a === n.id)) for (const p of spots(n.id)) strips.push({ path: bend(p, exit(cam, p[1] * keep)), from: side, to: side * 1.5, lanes: 2 })
  return strips
}

/** A line along a strip, at a share of its width. */
function side({ path, from, to }: Strip, share: number, cam: Camera): Spot[] {
  return path.map(([u, v], i) => {
    const [au, av] = path[Math.max(0, i - 1)]!
    const [bu, bv] = path[Math.min(path.length - 1, i + 1)]!
    const long = Math.hypot(bu - au, bv - av) || 1
    const half = (from + ((to - from) * i) / (path.length - 1)) * share
    return cam.on([u - ((bv - av) / long) * half, v + ((bu - au) / long) * half])
  })
}

export function paintGround(canvas: HTMLCanvasElement, cam: Camera, level: LevelDef, state: (id: string) => NodeState, scale: number) {
  const { w, h, tall, unit, horizon } = cam
  canvas.width = Math.round(w * scale)
  canvas.height = Math.round(h * scale)
  const g = canvas.getContext('2d')!
  g.scale(scale, scale)
  const r = random(level.headline.length * 97 + level.nodes.length)

  if (tall) {
    const land = g.createLinearGradient(0, 0, 0, h)
    for (const [at, color] of [[0, '#2a2832'], [0.3, '#171c26'], [1, '#0a0d13']] as const) land.addColorStop(at, color)
    g.fillStyle = land
    g.fillRect(0, 0, w, h)
  } else paintSky(g, { w, h, horizon, centre: w * 0.74, high: h * 0.62 }, 'dusk', r)

  const strips = stripsOf(cam, level, state)
  // Where the roads lie on the screen, so that no house stands in the way.
  const taken = strips.flatMap((s) => [-1.5, 0, 1.5].flatMap((k) => side(s, k, cam).filter((_, i) => i % 4 === 0)))
  const free = (x0: number, y0: number, x1: number, y1: number) => !taken.some(([x, y]) => x > x0 - 5 && x < x1 + 5 && y > y0 - 3 && y < y1 + 5)

  // Lamps of the streets around, dense far away and sparse close by.
  g.globalCompositeOperation = 'lighter'
  for (let i = 0; i < (tall ? 260 : 900); i++) {
    const x = w * r()
    const y = tall ? h * r() : horizon + 4 + (h - horizon) * r() ** 2.1
    const size = cam.on(cam.under(x, y))[2] * unit
    if (!free(x, y, x, y)) continue
    const warm = r() < 0.85
    if (r() < 0.22) glow(g, x, y, 3 + 5 * size, warm ? '255 170 90' : '170 205 255', 0.35 + 0.3 * r())
    g.fillStyle = warm ? `rgb(255 ${175 + 45 * r()} 110 / ${0.2 + 0.5 * r()})` : `rgb(185 212 255 / ${0.2 + 0.4 * r()})`
    const s = Math.min(2, 0.6 + size * 0.6)
    g.fillRect(x, y, s, s)
  }
  g.globalCompositeOperation = 'source-over'

  // Houses, the furthest first.
  const homes: { at: UV; far: number; du: number; dv: number; high: number }[] = []
  for (let i = 0; i < (tall ? 110 : 520); i++) {
    const x = w * (r() * 1.1 - 0.05)
    const y = tall ? h * (r() * 1.15 - 0.05) : horizon + h * (0.035 + 0.95 * r() ** 1.7)
    const at = cam.under(x, y)
    homes.push({ at, far: 1 / cam.on(at)[2], du: (7 + 8 * r()) * unit * (tall ? 1 : 1.5), dv: (6 + 6 * r()) * unit * (tall ? 1.2 : 0.6), high: (14 + 46 * r() ** 2.2) * unit * (tall ? 0.7 : 1) })
  }
  homes.sort((a, b) => b.far - a.far)
  for (const { at: [u, v], du, dv, high } of homes) {
    const feet = ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const).map(([a, b]) => cam.on([u + a * du, v + b * dv]))
    const tops = feet.map(([x, y, s]): Spot => [x, y - high * s, s])
    const xs = feet.map((p) => p[0])
    if (!free(Math.min(...xs), Math.min(...tops.map((p) => p[1])), Math.max(...xs), Math.max(...feet.map((p) => p[1])))) continue
    // The two walls that look this way.
    const walls: [number, number, string][] = tall ? [[cam.on([u, v])[0] < w / 2 ? 2 : 1, cam.on([u, v])[0] < w / 2 ? 3 : 0, '#0d1119'], [1, 2, '#141a25']] : [[3, 0, '#171c28'], [3, 2, '#0f141d']]
    for (const [a, b, color] of walls) {
      // The street lights the foot of a wall.
      const wall = g.createLinearGradient(0, Math.min(tops[a]![1], tops[b]![1]), 0, Math.max(feet[a]![1], feet[b]![1]))
      wall.addColorStop(0, color)
      wall.addColorStop(0.45, color)
      wall.addColorStop(1, '#3a2b26')
      fill(g, [feet[a]!, feet[b]!, tops[b]!, tops[a]!], wall)
      const [ax, ay, as] = feet[a]!
      const [bx, by, bs] = feet[b]!
      const cols = Math.floor(Math.hypot(bx - ax, by - ay) / 4)
      const floors = Math.floor((high * as) / 5)
      for (let c = 1; c < cols; c++)
        for (let f = 1; f <= floors; f++) {
          if (r() > 0.42) continue
          const t = c / cols
          g.fillStyle = r() < 0.85 ? `rgb(255 ${185 + 40 * r()} ${115 + 50 * r()} / ${0.25 + 0.55 * r()})` : `rgb(180 210 255 / ${0.2 + 0.4 * r()})`
          g.fillRect(ax + (bx - ax) * t, ay + (by - ay) * t - ((high * (as + (bs - as) * t)) / (floors + 1)) * f, 1.4, 1.6)
        }
    }
    fill(g, tops, '#10141d')
  }

  // The roads: tarmac, then its markings.
  const tar = g.createLinearGradient(0, Math.max(0, horizon), 0, h)
  for (const [at, color] of [[0, '#3d3940'], [0.25, '#282b35'], [0.6, '#1c212b'], [1, '#12161e']] as const) tar.addColorStop(at, color)
  for (const s of strips) fill(g, [...side(s, -1.18, cam), ...side(s, 1.18, cam).reverse()], '#0b0e14')
  for (const s of strips) fill(g, [...side(s, -1, cam), ...side(s, 1, cam).reverse()], tar)
  const line = (s: Strip, share: number, alpha: number, dashed: boolean) => {
    const points = side(s, share, cam)
    for (let i = 0; i < points.length - 1; i += dashed ? 7 : 1) {
      const [ax, ay, size] = points[i]!
      const [bx, by] = points[Math.min(points.length - 1, i + (dashed ? 3 : 1))]!
      g.beginPath()
      g.moveTo(ax, ay)
      g.lineTo(bx, by)
      g.lineWidth = Math.min(2.6, 1.1 * size * unit)
      g.strokeStyle = `rgb(235 232 222 / ${alpha})`
      g.stroke()
    }
  }
  for (const s of strips) {
    if (s.lanes > 1) for (const k of [-0.9, 0.9]) line(s, k, 0.26, false)
    for (let k = 1; k < s.lanes; k++) line(s, (k / s.lanes) * 2 - 1, 0.32, true)
  }

  // Street lamps along both sides of the big road.
  for (const [n, s] of strips.slice(0, 2).entries()) {
    const edge = side(s, n ? 1.5 : -1.5, cam)
    for (let i = 4; i < edge.length - 5; i += 11) {
      const [x, y, size] = edge[i]!
      const m = size * unit
      g.fillStyle = '#20242e'
      g.fillRect(x - 0.6 * m, y - 27 * m, Math.max(0.8, 1.1 * m), 27 * m)
      g.globalCompositeOperation = 'lighter'
      glow(g, x, y, 34 * m, '255 160 85', 0.1)
      glow(g, x, y - 27 * m, 11 * m, '255 200 135', 0.95)
      g.globalCompositeOperation = 'source-over'
    }
  }
  paintGrain(g, r)
}

/* ---------- Gates ---------- */

const GOLD = '255 205 140'
const RED = '255 82 62'

/** Drawn again whenever the app changes. */
export function paintGates(canvas: HTMLCanvasElement, cam: Camera, level: LevelDef, state: (id: string) => NodeState, scale: number) {
  const g = canvas.getContext('2d')!
  g.setTransform(scale, 0, 0, scale, 0, 0)
  g.clearRect(0, 0, cam.w, cam.h)
  const gates = gatesOf(cam, level, state)
  for (const gate of gates.sort((a, b) => a.near[2] - b.near[2])) paintGate(g, cam, gate)
}

function paintGate(g: Draw, cam: Camera, { far, near, high, down, full, load }: Gate) {
  const { unit } = cam
  const light = down || full ? RED : GOLD
  const top = ([x, y, s]: Spot, up = 1): [number, number] => [x, y - high * up * s]
  // The light that falls on the road below.
  g.globalCompositeOperation = 'lighter'
  const [mx, my, ms] = [(far[0] + near[0]) / 2, (far[1] + near[1]) / 2, (far[2] + near[2]) / 2]
  if (!down) glow(g, mx, my, 62 * ms * unit, light, 0.2)
  g.globalCompositeOperation = 'source-over'

  // Two posts and the beam between them.
  for (const [x, y, s] of [far, near]) {
    const wide = 3.4 * s * unit
    g.fillStyle = '#2b313d'
    g.fillRect(x - wide / 2, y - high * s, wide, high * s)
    g.fillStyle = down ? '#5d2a2a' : '#7b7672'
    g.fillRect(x - wide / 2, y - high * s, Math.max(0.8, wide * 0.28), high * s)
  }
  const beam = 0.26
  fill(g, [top(far), top(near), top(near, 1 - beam), top(far, 1 - beam)], down ? '#1b1216' : '#232935')
  const edge = [top(far), top(near)] as const
  g.beginPath()
  g.moveTo(...edge[0])
  g.lineTo(...edge[1])
  g.lineWidth = 1.2
  g.strokeStyle = down ? 'rgb(255 110 90 / 0.5)' : 'rgb(255 236 210 / 0.55)'
  g.stroke()

  // The lamps on the beam show how busy it is.
  const count = Math.max(4, Math.min(12, Math.round(Math.hypot(near[0] - far[0], near[1] - far[1]) / (6.5 * unit))))
  g.globalCompositeOperation = 'lighter'
  for (let i = 0; i < count; i++) {
    const t = (i + 0.5) / count
    const s = far[2] + (near[2] - far[2]) * t
    const x = far[0] + (near[0] - far[0]) * t
    const y = far[1] + (near[1] - far[1]) * t - high * s * (1 - beam / 2)
    const on = down ? i === 0 || i === count - 1 : i < Math.max(1, Math.round(load * count))
    const size = 1.7 * s * unit
    if (on) glow(g, x, y, size * 5, light, 0.75)
    g.beginPath()
    g.arc(x, y, size, 0, 7)
    g.fillStyle = on ? (light === RED ? '#ff8d7c' : '#fff0d2') : 'rgb(120 128 145 / 0.3)'
    g.fill()
  }
  g.globalCompositeOperation = 'source-over'
}
