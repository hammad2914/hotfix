/**
 * The app as a place: its parts lie on flat ground, and one camera looks at it.
 * Everything in the picture goes through this camera, so roads, gates, lights and words fit together.
 */
import type { LevelDef, NodeDef } from '../game/levels'
import type { NodeState } from '../game/world'

/** On the ground, in pixels: along the road, then across it. Across is 0 in the middle. */
export type UV = [number, number]
/** On the screen, and how large things are there. */
export type Spot = [x: number, y: number, size: number]

/** Narrower than this, the traffic runs from top to bottom. */
const TALL = 640
/** Distance between two points of a road. */
const STEP = 7

export interface Camera {
  tall: boolean
  w: number
  h: number
  /** A length that fits the size of the picture. */
  unit: number
  /** Where the land ends, above the picture when looking down steeply. */
  horizon: number
  on: (at: UV) => Spot
  /** The ground below a point of the screen. */
  under: (x: number, y: number) => UV
  /** The point of a lane that is this far to the right on the screen. Only for wide pictures. */
  along: (x: number, v: number) => number
}

export function camera(w: number, h: number, middle: number): Camera {
  if (w < TALL) {
    // Nearly from above. Orders come from the far end towards you.
    const [top, reach, far, slope, wide] = [-0.6, 0.837, 1.35, 0.9, 0.9]
    return {
      tall: true,
      w,
      h,
      unit: w / 400,
      horizon: top * h,
      on: ([u, v]) => {
        const z = Math.max(0.3, far - (slope * u) / h)
        return [w / 2 + (v * wide) / z, h * (top + reach / z), 1 / z]
      },
      under: (x, y) => {
        const z = reach / (y / h - top)
        return [((far - z) * h) / slope, ((x - w / 2) * z) / wide]
      },
      along: (x) => x,
    }
  }
  // From a hill beside the road. The road comes from the left, close by, and leaves for the city.
  const [top, away, near, turn] = [0.24, 0.5, 2.1, -0.2]
  const reach = middle - top
  return {
    tall: false,
    w,
    h,
    unit: h / 400,
    horizon: top * h,
    on: ([u, v]) => {
      const a = u / w
      const b = v / h
      const z = Math.max(0.2, 1 + away * a - near * b)
      return [w * (0.5 + (a + turn * b) / z), h * (top + reach / z), 1 / z]
    },
    under: (x, y) => {
      const X = x / w - 0.5
      const z = reach / Math.max(0.01, y / h - top)
      const b = (away * X * z + 1 - z) / (away * turn + near)
      return [(X * z - turn * b) * w, b * h]
    },
    along: (x, v) => {
      const X = x / w - 0.5
      const b = v / h
      return ((X * (1 - near * b) - turn * b) / (1 - away * X)) * w
    },
  }
}

export function placeOf(cam: Camera, n: NodeDef): UV {
  if (cam.tall) return cam.under((cam.w * n.tall[0]) / 100, cam.h * n.tall[1] * 0.0088)
  // Close by, the same step on the ground looks longer.
  const v = cam.h * (n.wide[1] - 50) * (n.wide[1] > 50 ? 0.0054 : 0.0062)
  return [cam.along((cam.w * n.wide[0]) / 100, v), v]
}

const gapOf = (cam: Camera, n: NodeDef, count: number) => {
  if (!cam.tall) return Math.min(62 * cam.unit, (cam.h * 0.5) / count)
  return (cam.w * 0.8) / Math.max(count, 3) / cam.on(placeOf(cam, n))[2]
}

export function unitPlace(cam: Camera, n: NodeDef, i: number, count: number): UV {
  const [u, v] = placeOf(cam, n)
  return [u, v + (i - (count - 1) / 2) * gapOf(cam, n, count)]
}

/* ---------- Gates ---------- */

/** What an order drives through. It stands across the road like a toll gate. */
export interface Gate {
  node: NodeDef
  /** The foot of both posts. */
  far: Spot
  near: Spot
  /** Its height at size 1. */
  high: number
  down: boolean
  full: boolean
  /** Share of its lamps that are lit. */
  load: number
  name?: string
}

export const isFull = (s: NodeState) => s.hot ?? (s.size > 0 && s.busy >= s.size)

export function gatesOf(cam: Camera, level: LevelDef, state: (id: string) => NodeState): Gate[] {
  return level.nodes.slice(1).flatMap((node, i) => {
    const s = state(node.id)
    const units = s.units ?? [{ name: '', up: !s.down }]
    const half = i === 0 && !s.units ? 47 * cam.unit : Math.min((cam.tall ? 24 : 14) * cam.unit, gapOf(cam, node, units.length) * 0.36)
    return units.map((unit, k) => {
      const [u, v] = unitPlace(cam, node, k, units.length)
      return {
        node,
        far: cam.on([u, v - half]),
        near: cam.on([u, v + half]),
        high: (cam.tall ? 25 : 38) * cam.unit,
        down: !unit.up,
        full: isFull(s),
        load: s.size > 0 && !s.units ? Math.min(1, s.busy / s.size) : 1,
        name: s.units && unit.name,
      }
    })
  })
}

/* ---------- Roads ---------- */

/** A smooth road between two points that leaves and arrives level. */
export function bend([ax, ay]: UV, [bx, by]: UV, ease = 0.5): UV[] {
  const n = Math.max(2, Math.round(Math.hypot(bx - ax, by - ay) / STEP))
  const c = (bx - ax) * ease
  return Array.from({ length: n }, (_, i) => {
    const t = i / (n - 1)
    const u = 1 - t
    return [u * u * u * ax + 3 * u * u * t * (ax + c) + 3 * u * t * t * (bx - c) + t * t * t * bx, (u * u * u + 3 * u * u * t) * ay + (3 * u * t * t + t * t * t) * by]
  })
}

/** The tight turn in front of the door. */
export function turnBack([x, y]: UV, [bx, by]: UV): UV[] {
  const r = (by - y) / 2
  return Array.from({ length: 9 }, (_, i) => {
    const a = -Math.PI / 2 + (i / 8) * Math.PI
    return [x + Math.cos(a) * r * 1.5 + ((bx - x) * i) / 8, y + r + Math.sin(a) * r]
  })
}

/** Where an order comes into the picture, and where a failed one leaves it. The lane runs from -1 to 1. */
export function entry(cam: Camera, lane: number, back: boolean): UV {
  const { tall, w, h } = cam
  if (tall) return [cam.under(0, -0.04 * h)[0], (back ? 0.17 + lane * 0.06 : -0.11 + lane * 0.12) * w]
  const v = (back ? 0.1 + lane * 0.03 : -0.06 + lane * 0.05) * h
  return [cam.along(-0.05 * w, v), v]
}

/** The same two lanes at the front door. */
export const doorway = (cam: Camera, [u, v]: UV, lane: number, back: boolean): UV => [u, v + (back ? 19 : -18) * cam.unit + lane * 13 * cam.unit]

/** Where orders leave the picture, on to the kitchen. */
export const exit = (cam: Camera, v: number): UV => (cam.tall ? [cam.under(0, 1.08 * cam.h)[0], v] : [cam.w * 1.05, v])

/** Parts an order passes through. The others only send work of their own. */
export function onTheWay(level: LevelDef) {
  const ids = new Set(['customers'])
  for (const _ of level.nodes) for (const [a, b] of level.edges) if (ids.has(a)) ids.add(b)
  return ids
}

/** Something stands in the middle of the way out, so the roads stay apart. */
export const isBlocked = (level: LevelDef) => level.nodes.some((n) => !onTheWay(level).has(n.id) && n.wide[1] === 50)
