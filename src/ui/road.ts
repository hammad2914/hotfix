/**
 * A motorway, photographed with the shutter left open: at dusk when the alarm rings, and at dawn.
 * Orders come towards you as headlights. Failed ones leave on the other side as tail lights.
 *
 * The place is painted once. The lights are ribbons in 3D whose movement happens
 * entirely on the graphics card, so a frame costs almost no work in JavaScript.
 */

import { paintGrain, paintSky, random, TIMES, type Time } from './sky'

export type { Time }

const FAR = 1500
const EYE = 12.5
/** Closer than this the lights are below the edge of the picture. */
const NEAR = 14

/** Where the middle of the road runs, sideways and up, at a distance. */
const bendAt = (z: number) => 40 * Math.sin(z / 175) - 5
const riseAt = (z: number) => 5 * (1 - Math.cos(Math.min(z, 520) / 165))

interface Lens {
  w: number
  h: number
  f: number
  x: number
  y: number
}

function lensFor(w: number, h: number): Lens {
  const tall = w < 760
  return { w, h, f: tall ? h * 0.8 : Math.max(w * 0.78, h), x: tall ? w * 0.5 : w * 0.63, y: tall ? h * 0.63 : h * 0.47 }
}

/* ---------- The place ---------- */

function paintPlace(canvas: HTMLCanvasElement, lens: Lens, scale: number, time: Time) {
  const look = TIMES[time]
  const { w, h, f, x: vx, y: hy } = lens
  canvas.width = Math.round(w * scale)
  canvas.height = Math.round(h * scale)
  const g = canvas.getContext('2d')!
  g.scale(scale, scale)
  const r = random(11)
  const at = (x: number, y: number, z: number): [number, number] => [vx + (f * x) / z, hy - (f * (y - EYE)) / z]

  paintSky(g, { w, h, horizon: hy, centre: vx, high: h }, time, r)

  // Side streets, as short rows of lamps, and the houses between them.
  for (let i = 0; i < 70 * look.lit; i++) {
    const z0 = 150 * (FAR / 150) ** r()
    const x0 = (r() < 0.5 ? -1 : 1) * (45 + 520 * r())
    const turn = r() * Math.PI
    for (let k = 0; k < 16; k++) {
      const z = z0 + Math.sin(turn) * k * 16
      const off = x0 + Math.cos(turn) * k * 16
      if (Math.abs(off) < 26 || z < 120) continue
      const [x, y] = at(bendAt(z) + off, 4, z)
      const m = Math.max(1, 190 / z)
      const glow = g.createRadialGradient(x, y, 0, x, y, m * 3.2)
      glow.addColorStop(0, 'rgb(255 200 130 / 0.6)')
      glow.addColorStop(0.25, 'rgb(255 170 95 / 0.2)')
      glow.addColorStop(1, 'rgb(255 160 80 / 0)')
      g.fillStyle = glow
      g.fillRect(x - m * 4, y - m * 4, m * 8, m * 8)
    }
  }
  for (let i = 0; i < 1500 * look.lit; i++) {
    const z = 130 * (FAR / 130) ** Math.sqrt(r())
    const side = r() < 0.5 ? -1 : 1
    const [x, y] = at(bendAt(z) + side * (24 + 500 * r() ** 1.6), riseAt(z) * 0.4 + 3 * r(), z)
    if (x < 0 || x > w) continue
    g.fillStyle = r() < 0.82 ? `rgb(255 ${170 + 50 * r()} 100 / ${0.15 + 0.5 * r()})` : `rgb(190 215 255 / ${0.15 + 0.4 * r()})`
    const s = Math.min(2.2, 0.7 + 60 / z)
    g.fillRect(x, y, s, s)
  }

  // The road.
  const zs = Array.from({ length: 260 }, (_, i) => 9 * (FAR / 9) ** (i / 259))
  const strip = (from: number, to: number, lift = 0) => {
    g.beginPath()
    for (const z of zs) g.lineTo(...at(bendAt(z) + from, riseAt(z) + lift, z))
    for (const z of zs.toReversed()) g.lineTo(...at(bendAt(z) + to, riseAt(z) + lift, z))
    g.closePath()
  }
  const tar = g.createLinearGradient(0, hy, 0, h)
  for (const [at, color] of look.tar) tar.addColorStop(at, color)
  strip(-18, 18)
  g.fillStyle = tar
  g.fill()
  // Wet tarmac carries the colour of the lights above it.
  for (const [a, b, color] of [[-16.5, -2, '255 190 110'], [2, 16.5, '255 70 50']] as const)
    for (let i = 0; i < 46; i++) {
      const u = a + (b - a) * r()
      const wide = 0.15 + 0.7 * r()
      strip(u, u + wide)
      g.fillStyle = `rgb(${color} / ${0.008 + 0.022 * r()})`
      g.fill()
    }
  const paint = (u: number, wide: number, alpha: number, dash?: [number, number]) => {
    g.fillStyle = `rgb(235 232 222 / ${alpha})`
    if (!dash) {
      strip(u - wide / 2, u + wide / 2)
      g.fill()
      return
    }
    for (let z = 10; z < 520; z += dash[0] + dash[1]) {
      const a = z
      const b = z + dash[0]
      g.beginPath()
      g.lineTo(...at(bendAt(a) + u - wide / 2, riseAt(a), a))
      g.lineTo(...at(bendAt(b) + u - wide / 2, riseAt(b), b))
      g.lineTo(...at(bendAt(b) + u + wide / 2, riseAt(b), b))
      g.lineTo(...at(bendAt(a) + u + wide / 2, riseAt(a), a))
      g.fill()
    }
  }
  for (const s of [-1, 1]) {
    paint(s * 2.6, 0.22, 0.34)
    paint(s * 15.6, 0.22, 0.34)
    for (const u of [6.9, 11.2]) paint(s * u, 0.18, 0.4, [4, 8])
  }
  // The barrier in the middle and the rails at the sides.
  for (const [u, high, alpha] of [[0, 1, 0.5], [-18, 0.8, 0.3], [18, 0.8, 0.3]] as const) {
    g.beginPath()
    for (const z of zs) g.lineTo(...at(bendAt(z) + u, riseAt(z), z))
    for (const z of zs.toReversed()) g.lineTo(...at(bendAt(z) + u, riseAt(z) + high, z))
    g.fillStyle = `rgb(${u ? '60 64 76' : '88 84 92'} / ${alpha})`
    g.fill()
  }
  // Street lamps, the nearest last.
  for (let z = 640; z > 130; z -= 38) {
    const [x, base] = at(bendAt(z), riseAt(z), z)
    const [, top] = at(0, riseAt(z) + 11.5, z)
    const m = f / z
    g.fillStyle = `rgb(26 28 36 / ${Math.min(1, 130 / z + 0.25)})`
    g.fillRect(x - 0.08 * m, top, Math.max(0.7, 0.16 * m), base - top)
    for (const s of [-1, 1]) {
      g.fillRect(s > 0 ? x : x - 3 * m, top, 3 * m, Math.max(0.6, 0.1 * m))
      if (!look.lit) continue
      const lx = x + s * 3 * m
      const size = Math.max(4, 2.6 * m)
      const glow = g.createRadialGradient(lx, top, 0, lx, top, size)
      glow.addColorStop(0, 'rgb(255 236 200 / 1)')
      glow.addColorStop(0.12, 'rgb(255 205 140 / 0.75)')
      glow.addColorStop(0.4, 'rgb(255 165 90 / 0.16)')
      glow.addColorStop(1, 'rgb(255 150 80 / 0)')
      g.globalCompositeOperation = 'lighter'
      g.fillStyle = glow
      g.fillRect(lx - size, top - size, size * 2, size * 2)
      g.globalCompositeOperation = 'source-over'
      g.fillStyle = `rgb(26 28 36 / ${Math.min(1, 130 / z + 0.25)})`
    }
  }

  paintGrain(g, r)
}

/* ---------- The lights ---------- */

const VERTEX = `
attribute vec3 a, b;
attribute vec4 c; // side, seed, kind (0 head, 1 tail), size
uniform vec4 lens; // half width, half height, focal length, horizon
uniform float centre, wide, least, mirror;
varying float side, seed, kind, far;
vec2 on(vec3 p) { return vec2(centre + lens.z * p.x / p.z, lens.w - lens.z * (p.y - ${EYE.toFixed(1)}) / p.z); }
void main() {
  vec3 p = a, q = b;
  p.y -= mirror * 1.3;
  q.y -= mirror * 1.3;
  vec2 s = on(p), d = normalize(on(q) - s + vec2(1e-4));
  float half_ = max(least, lens.z * wide * c.w / p.z);
  s += vec2(-d.y, d.x) * c.x * half_;
  gl_Position = vec4(s.x / lens.x - 1.0, 1.0 - s.y / lens.y, 0.0, 1.0);
  side = c.x; seed = c.y; kind = c.z; far = a.z;
}`
const FRAGMENT = `
precision highp float;
uniform float time, open, failing, power, soft;
varying float side, seed, kind, far;
void main() {
  float across = 1.0 - abs(side);
  float shape = soft > 0.5 ? across * across * across : smoothstep(0.0, 0.7, across);
  // Cars move along the trail they leave behind.
  float way = kind < 0.5 ? 1.0 : -1.0;
  float s = far * 0.0042 + way * time * (0.05 + 0.03 * fract(seed * 7.3)) + seed * 13.0;
  float car = fract(s);
  float trail = kind < 0.5 ? pow(1.0 - car, 2.2) : pow(car, 2.2);
  float light = 0.2 + 1.15 * trail;
  // The right lanes are only as full as orders are failing.
  if (kind > 0.5) light *= smoothstep(seed - 0.04, seed + 0.04, failing * 1.08 - 0.04);
  // The shutter opens: the lights draw themselves from the city towards you.
  light *= smoothstep(0.0, 0.16, open * 1.2 - (1.0 - log(far / 9.0) / 5.12));
  light *= exp(-far / 1100.0) * smoothstep(14.0, 24.0, far);
  vec3 core = kind < 0.5 ? vec3(1.0, 0.9, 0.72) : vec3(1.0, 0.3, 0.2);
  vec3 glow = kind < 0.5 ? vec3(1.0, 0.6, 0.24) : vec3(1.0, 0.1, 0.07);
  vec3 color = mix(core, glow, soft);
  gl_FragColor = vec4(color * light * shape * power, 0.0);
}`

function trails() {
  const r = random(5)
  const n = 72
  const data: number[] = []
  const index: number[] = []
  const add = (lane: number, to: number, high: number, kind: 0 | 1, seed: number, size: number) => {
    const turn = 60 + 380 * r()
    const point = (i: number): [number, number, number] => {
      const z = NEAR * (FAR / NEAR) ** (i / n)
      const t = Math.min(1, Math.max(0, (z - turn) / 130))
      return [bendAt(z) + lane + (to - lane) * t * t * (3 - 2 * t), riseAt(z) + high, z]
    }
    for (let i = 0; i <= n; i++) {
      const first = data.length / 10
      for (const side of [-1, 1]) data.push(...point(i), ...point(i + 1), side, seed, kind, size)
      if (i < n) index.push(first, first + 1, first + 2, first + 1, first + 3, first + 2)
    }
  }
  const lanes = [4.75, 9.05, 13.4]
  for (const kind of [0, 1] as const) {
    const dir = kind ? 1 : -1
    for (const lane of lanes)
      for (let i = 0; i < 13; i++) {
        const seed = r()
        const x = lane + (r() - 0.5) * 1.1
        const next = r() < 0.2 ? lanes[Math.floor(r() * 3)]! + (r() - 0.5) : x
        const high = kind ? 0.75 + 0.3 * r() : 0.6 + 0.2 * r()
        for (const lamp of [-0.72, 0.72]) add(dir * (x + lamp), dir * (next + lamp), high, kind, seed, 0.7 + 0.7 * r())
        // A lorry has small lights along its roof as well.
        if (r() < 0.16) for (const lamp of [-1.1, 1.1]) add(dir * (x + lamp), dir * (next + lamp), 3.4, kind, seed, 0.4)
      }
  }
  return { data: new Float32Array(data), index: new Uint16Array(index), count: index.length, vertices: data.length / 10 }
}

export interface Road {
  /** Share of orders failing, 0 to 1. */
  failing: number
  stop: () => void
}

export function road(place: HTMLCanvasElement, lights: HTMLCanvasElement, time: Time, failing: number): Road {
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches
  const state: Road = { failing, stop: () => {} }
  const gl = lights.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: true })
  let lens = lensFor(1, 1)
  let draw = (_: number) => {}

  if (gl) {
    const program = gl.createProgram()!
    for (const [type, code] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
      const shader = gl.createShader(type)!
      gl.shaderSource(shader, code)
      gl.compileShader(shader)
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(shader))
      gl.attachShader(program, shader)
    }
    gl.linkProgram(program)
    gl.useProgram(program)
    const all = trails()
    if (all.vertices > 65535) console.error('Too many lights for one buffer')
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
    gl.bufferData(gl.ARRAY_BUFFER, all.data, gl.STATIC_DRAW)
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer())
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, all.index, gl.STATIC_DRAW)
    for (const [name, size, offset] of [['a', 3, 0], ['b', 3, 3], ['c', 4, 6]] as const) {
      const where = gl.getAttribLocation(program, name)
      gl.enableVertexAttribArray(where)
      gl.vertexAttribPointer(where, size, gl.FLOAT, false, 40, offset * 4)
    }
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE, gl.ONE)
    const u = (name: string) => gl.getUniformLocation(program, name)
    const at = Object.fromEntries(['lens', 'centre', 'wide', 'least', 'mirror', 'time', 'open', 'failing', 'power', 'soft'].map((k) => [k, u(k)]))
    // The shutter opens when the picture is first seen.
    let began = 0
    let shown = state.failing
    draw = (now) => {
      began ||= now
      const t = (now - began) / 1000
      shown += (state.failing - shown) * 0.03
      gl.viewport(0, 0, lights.width, lights.height)
      gl.clear(gl.COLOR_BUFFER_BIT)
      gl.uniform4f(at.lens!, lens.w / 2, lens.h / 2, lens.f, lens.y)
      gl.uniform1f(at.centre!, lens.x)
      gl.uniform1f(at.time!, still ? 4 : t)
      gl.uniform1f(at.open!, still ? 1 : 1 - (1 - Math.min(1, t / 2.6)) ** 3)
      gl.uniform1f(at.failing!, still ? state.failing : shown)
      // First the glow, low enough to shine on the wet road as well, then the lamps themselves.
      for (const [wide, least, mirror, power, soft] of [[0.6, 2.5, 0.35, 0.16, 1], [0.055, 0.85, 0, 0.8, 0]] as const) {
        gl.uniform1f(at.wide!, wide)
        gl.uniform1f(at.least!, least)
        gl.uniform1f(at.mirror!, mirror)
        gl.uniform1f(at.power!, power)
        gl.uniform1f(at.soft!, soft)
        gl.drawElements(gl.TRIANGLES, all.count, gl.UNSIGNED_SHORT, 0)
      }
    }
  }

  /** Share of the full sharpness. Goes down on a computer that cannot keep up. */
  let quality = 1
  let slow = 0
  let before = 0
  const sharpen = () => {
    const scale = Math.min(2, devicePixelRatio || 1) * quality
    lights.width = Math.round(lens.w * scale)
    lights.height = Math.round(lens.h * scale)
  }
  const fit = () => {
    const w = lights.clientWidth
    const h = lights.clientHeight
    if (!w || !h) return
    lens = lensFor(w, h)
    paintPlace(place, lens, Math.min(2, devicePixelRatio || 1), time)
    sharpen()
    if (still) draw(performance.now())
  }
  // Painting the place takes a moment. Further down the page it can wait until the page is there,
  // and after a change of size until the window has stopped moving.
  if (lights.getBoundingClientRect().top < innerHeight) fit()
  let waiting = 0
  const resize = new ResizeObserver(() => {
    if (lights.clientWidth === lens.w && lights.clientHeight === lens.h) return
    clearTimeout(waiting)
    waiting = window.setTimeout(fit, 140)
  })
  resize.observe(lights)
  let seen = false
  const view = new IntersectionObserver(([e]) => (seen = e!.isIntersecting))
  view.observe(lights)
  let frame = 0
  const tick = (now: number) => {
    frame = requestAnimationFrame(tick)
    if (!seen) return
    // Very long gaps only mean that nobody is looking at this tab.
    const gap = now - before
    before = now
    slow = gap > 24 && gap < 250 ? slow + 1 : Math.max(0, slow - 1)
    if (slow > 45 && quality > 0.5) {
      slow = 0
      quality *= 0.75
      sharpen()
    }
    draw(now)
  }
  if (!still) frame = requestAnimationFrame(tick)
  state.stop = () => {
    cancelAnimationFrame(frame)
    clearTimeout(waiting)
    resize.disconnect()
    view.disconnect()
    // A browser keeps only a few graphics contexts, so give this one back once the page has let go of it.
    setTimeout(() => {
      if (!lights.isConnected) gl?.getExtension('WEBGL_lose_context')?.loseContext()
    })
  }
  return state
}
