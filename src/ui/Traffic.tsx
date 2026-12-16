import { useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import type { Incident } from '../game/incident'
import type { NodeDef } from '../game/levels'
import type { NodeState } from '../game/world'
import { paintGates, paintGround } from './ground'
import { painter, type Trail } from './lights'
import { bend, camera, doorway, entry, exit, gatesOf, isBlocked, isFull, onTheWay, placeOf, turnBack, unitPlace, type Camera, type Gate, type Spot, type UV } from './map'

interface Props {
  incident: Incident
  /** Height of the main road, as a share of the picture. */
  middle: number
  labels?: boolean
  part?: string | null
  onPart?: (id: string) => void
}

/**
 * The app as evening traffic in a long exposure. Orders are headlights. The share
 * that turns around with red lights is the share of orders failing right now.
 * They always turn at the front door, so the picture never gives the cause away.
 */
export function Traffic({ incident, middle, labels = true, part, onPart }: Props) {
  const { level, world } = incident
  const frame = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState<[number, number] | null>(null)
  useLayoutEffect(() => {
    const el = frame.current!
    const fit = () => setSize((s) => (!el.clientWidth || (s && s[0] === el.clientWidth && s[1] === el.clientHeight) ? s : [el.clientWidth, el.clientHeight]))
    fit()
    // Painting the place takes a moment, so wait until the window has its new size.
    let waiting = 0
    const resize = new ResizeObserver(() => {
      clearTimeout(waiting)
      waiting = window.setTimeout(fit, 120)
    })
    resize.observe(el)
    return () => {
      clearTimeout(waiting)
      resize.disconnect()
    }
  }, [])
  const cam = useMemo(() => size && camera(size[0], size[1], middle), [size, middle])
  const gates = cam && labels ? gatesOf(cam, level, (id) => world.node(id)) : []

  return (
    <div className="traffic" ref={frame}>
      {cam && <Picture incident={incident} cam={cam} />}
      {cam && labels && (
        <>
          {level.nodes.slice(1).map((n) => {
            const face = <Label node={n} state={world.node(n.id)} />
            const { kind, ...place } = labelPlace(cam, n, gates.filter((g) => g.node === n))
            return onPart ? (
              <button key={n.id} type="button" className={`part ${kind}`} style={place} aria-pressed={part === n.id} onClick={() => onPart(n.id)}>
                {face}
              </button>
            ) : (
              <div key={n.id} className={`part ${kind}`} style={place}>
                {face}
              </div>
            )
          })}
          {!cam.tall &&
            gates
              .filter((g) => g.name)
              .map((g) => {
                const right = Math.max(g.far[0], g.near[0]) + 6
                return (
                  <span key={g.name} className="unit" style={{ left: Math.min(right, cam.w - 112), top: g.near[1] - 6 }}>
                    {g.name}
                    {g.down && <em> down</em>}
                  </span>
                )
              })}
          <span className="sign" style={signPlace(cam, false)}>
            Orders coming in
          </span>
          {world.failing(45) > 0.05 && (
            <span className="sign failed" style={signPlace(cam, true)}>
              Failed orders
            </span>
          )}
        </>
      )}
    </div>
  )
}

/** The words of a part stand where its gate leaves room for them. */
function labelPlace(cam: Camera, n: NodeDef, gates: Gate[]): CSSProperties & { kind: string } {
  const xs = gates.flatMap((g) => [g.far[0], g.near[0]])
  const left = Math.min(...xs)
  const right = Math.max(...xs)
  const top = Math.min(...gates.flatMap((g) => [g.far, g.near].map(([, y, s]) => y - g.high * s)))
  const foot = Math.max(...gates.flatMap((g) => [g.far[1], g.near[1]]))
  if (cam.tall) {
    if (n.tall[0] === 50 && n.tall[1] < 80) return { kind: 'left', right: cam.w - left + 10, top: (top + foot) / 2, maxWidth: left - 22 }
    return { kind: 'under', left: (left + right) / 2, top: foot + 4 }
  }
  // Above the first of several, which is the furthest.
  if (gates.length > 1) return { kind: 'over', left: (gates[0]!.far[0] + gates[0]!.near[0]) / 2, top: top - 8 }
  const room = cam.w - right - 20
  if ((n.wide[0] >= 80 || n.wide[1] > 60) && room > 110) {
    // Parts at the back stand close together on the screen, so their words move up.
    const back = n.wide[1] < 40
    return { kind: back ? 'right high' : 'right', left: right + 12, top: back ? foot + (n.wide[1] < 30 ? -9 : 4) : (top + foot) / 2, maxWidth: room }
  }
  return { kind: 'over', left: (left + right) / 2, top: top - 8 }
}

function signPlace(cam: Camera, failed: boolean): CSSProperties {
  if (cam.tall) return { [failed ? 'right' : 'left']: '1rem', top: cam.h * 0.05, maxWidth: failed ? '3.6rem' : '5rem', textAlign: failed ? 'right' : undefined }
  const v = (failed ? 0.16 : -0.14) * cam.h
  const [left, top] = cam.on([cam.along(cam.w * (failed ? 0.25 : 0.16), v), v])
  // The words of the customers stand at the bottom of the picture.
  return { left, top: failed ? Math.min(top, cam.h - 58) : top, transform: failed ? 'translate(-50%, 0)' : 'translate(-50%, -100%)' }
}

function Label({ node, state }: { node: NodeDef; state: NodeState }) {
  return (
    <>
      <b>{node.name}</b>
      <span>{state.caption}</span>
      {state.size > 0 && (
        <span className={isFull(state) ? 'bad' : undefined}>
          {state.text ?? `${state.busy} of ${state.size} busy`}
          {state.waiting > 0 && `, ${state.waiting.toLocaleString('en-US')} waiting`}
        </span>
      )}
    </>
  )
}

interface Car {
  road: Spot[]
  /** From this step on it is a failed order on its way back. */
  turn: number
  /** Work that is not an order, such as a report. */
  side: boolean
  head: number
  speed: number
  length: number
  wide: boolean
}

const pick = <T,>(list: T[]) => list[Math.floor(Math.random() * list.length)]!
/** How much faster the lights run while minutes pass. */
const RUSH = 3.2

/** Three layers: the place, the lights on its roads, and the gates above them. */
function Picture({ incident, cam }: { incident: Incident; cam: Camera }) {
  const place = useRef<HTMLCanvasElement>(null)
  const later = useRef<HTMLDivElement>(null)
  const lights = useRef<HTMLCanvasElement>(null)
  const front = useRef<HTMLCanvasElement>(null)

  useLayoutEffect(() => {
    const canvas = lights.current!
    const { size, paint } = painter(canvas)
    const { level, world } = incident
    const { w: W, h: H, unit } = cam
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches
    const door = level.nodes[1]!
    const way = onTheWay(level)
    const sideRoads = level.edges.filter(([a]) => !way.has(a))
    const keep = cam.tall || isBlocked(level) ? 1 : 0.3
    const sharp = Math.min(2, devicePixelRatio || 1)

    let cars: Car[] = []
    let states = new Map<string, NodeState>()
    let failing = 0
    let frame = 0
    let before = performance.now()
    let rush = 1
    /** Share of the lights to draw. Goes down on a computer that cannot keep up. */
    let quality = 1
    let slow = 0
    let drawn = ''

    const look = () => {
      states = new Map(level.nodes.map((n) => [n.id, world.node(n.id)]))
      failing = world.failing(25)
      // The gates only need a new coat when the app has changed.
      const key = JSON.stringify([...states.values()].map((s) => [s.busy, s.size, s.down, s.hot, s.units?.map((u) => u.up)]))
      if (key !== drawn) paintGates(front.current!, cam, level, (id) => states.get(id)!, sharp)
      drawn = key
    }
    const node = (id: string) => level.nodes.find((n) => n.id === id)!
    /** Where an order enters this part, or null when the part takes nothing. */
    const entrance = (id: string): UV | null => {
      const state = states.get(id)!
      if (state.down) return null
      if (!state.units) return placeOf(cam, node(id))
      const up = state.units.flatMap((s, i) => (s.up ? [i] : []))
      return up.length ? unitPlace(cam, node(id), pick(up), state.units.length) : null
    }

    const newCar = (under: boolean): Car => {
      const lane = (Math.random() + Math.random() + Math.random()) / 1.5 - 1 // thicker in the middle
      const car = { turn: Infinity, side: false, speed: 34 + Math.random() * 26, length: 16 + Math.random() * 34, wide: Math.random() < 0.22 }
      const done = (road: UV[], extra?: Partial<Car>): Car => ({ ...car, ...extra, road: road.map(cam.on), head: under ? Math.random() * road.length : 0 })

      if (sideRoads.length && Math.random() < 0.05) {
        const [a, b] = pick(sideRoads)
        const from = placeOf(cam, node(a))
        const to = placeOf(cam, node(b))
        return done(bend([from[0], from[1] + lane * 4 * unit], [to[0], to[1] + lane * 4 * unit]), { side: true, speed: 20 + Math.random() * 10, wide: false })
      }

      const at = placeOf(cam, door)
      const gate = doorway(cam, at, lane, false)
      const road = bend(entry(cam, lane, false), gate, 0.55)
      let here = door.id
      let last = gate
      const next = () =>
        level.edges
          .filter(([a]) => a === here)
          .flatMap(([, b]) => {
            const e = entrance(b)
            return e ? [[b, e] as const] : []
          })
      let ways = next()
      if (Math.random() < failing || !ways.length) {
        const turn = road.length
        const back = doorway(cam, at, lane, true)
        road.push(...turnBack(gate, back), ...bend(back, entry(cam, lane, true), 0.55))
        return done(road, { turn })
      }
      while (ways.length) {
        const [id, to] = pick(ways)
        const point: UV = [to[0], to[1] + lane * 9 * unit]
        road.push(...bend(last, point))
        here = id
        last = point
        ways = next()
      }
      road.push(...bend(last, exit(cam, last[1] * keep + lane * 6 * unit)))
      return done(road)
    }

    const draw = () => {
      const trails: Trail[] = []
      for (const c of cars) {
        const trail: Trail = { points: [], light: [], color: [], wide: c.wide }
        // While minutes pass the shutter stays open longer, and the same light is spread over a longer line.
        const stretch = 1 + (rush - 1) * 0.3
        const length = c.length * stretch
        const power = 0.82 / stretch
        const start = c.head - length
        const last = Math.min(c.road.length - 1, c.head)
        const add = (i: number) => {
          const [ax, ay, as] = c.road[Math.floor(i)]!
          const [bx, by, bs] = c.road[Math.ceil(i)]!
          const t = i % 1
          trail.points.push([ax + (bx - ax) * t, ay + (by - ay) * t, (as + (bs - as) * t) * unit])
          trail.light.push((power * Math.max(0, i - start)) / length)
          trail.color.push(c.side ? 2 : i >= c.turn ? 1 : 0)
        }
        // Every second step is enough for a smooth line. The front lies exactly where the light is.
        for (let i = Math.max(0, Math.ceil(start / 2) * 2); i < last; i += 2) add(i)
        add(last)
        if (trail.points.length > 1) trails.push(trail)
      }
      paint(trails)
      // It gets later.
      later.current!.style.opacity = String(Math.min(0.5, Math.max(0, incident.now) / 5400))
    }

    const fill = () => {
      size(W, H, quality < 1 ? 1 : sharp)
      look()
      cars = Array.from({ length: Math.round(Math.min(340, 90 + W / 6) * quality) }, () => newCar(true))
      draw()
    }

    let seen = true
    const tick = (now: number) => {
      frame = requestAnimationFrame(tick)
      if (!seen) return
      // A frame may carry a time from just before the last picture was set up.
      const gap = Math.max(0, now - before)
      const seconds = Math.min(0.05, gap / 1000)
      before = now
      // Very long gaps only mean that nobody is looking at this tab.
      slow = gap > 45 && gap < 250 ? slow + 1 : Math.max(0, slow - 1)
      if (slow > 40 && quality > 0.4) {
        slow = 0
        quality *= 0.65
        fill()
      }
      look()
      rush += ((incident.step ? RUSH : 1) - rush) * Math.min(1, seconds * 5)
      cars = cars.map((c) => {
        c.head += c.speed * seconds * rush
        return c.head - c.length > c.road.length ? newCar(false) : c
      })
      draw()
    }

    front.current!.width = Math.round(W * sharp)
    front.current!.height = Math.round(H * sharp)
    paintGround(place.current!, cam, level, (id) => world.node(id), sharp)
    fill()
    const view = new IntersectionObserver(([e]) => (seen = e!.isIntersecting))
    view.observe(canvas)
    // Without motion the picture is a still that is taken again every second.
    const timer = still ? setInterval(fill, 1000) : undefined
    if (!still) frame = requestAnimationFrame(tick)
    return () => {
      cancelAnimationFrame(frame)
      clearInterval(timer)
      view.disconnect()
      // A browser keeps only a few graphics contexts, so give this one back once the page has let go of it.
      setTimeout(() => {
        if (!canvas.isConnected) (canvas.getContext('webgl') as WebGLRenderingContext | null)?.getExtension('WEBGL_lose_context')?.loseContext()
      })
    }
  }, [incident, cam])
  return (
    <div className="picture" aria-hidden="true">
      <canvas ref={place} />
      <div className="later" ref={later} />
      <canvas ref={lights} />
      <canvas ref={front} />
    </div>
  )
}
