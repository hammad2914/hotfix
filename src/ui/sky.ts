/** The sky, the city in front of it and the land up to your feet. Every picture in the game stands in this place. */

export const random = (seed: number) => () => {
  seed = (seed * 1664525 + 1013904223) >>> 0
  return seed / 4294967296
}

type Stops = [number, string][]

/** The same place at two times of day. */
export const TIMES = {
  dusk: {
    sky: [[0, '#070d18'], [0.35, '#0f1d33'], [0.65, '#243a57'], [0.83, '#5b5a70'], [0.94, '#b27a62'], [1, '#e7a56c']] as Stops,
    sun: { core: '255 190 120', edge: '240 130 90', power: 0.55 },
    cloud: [150, 110, 110],
    land: [[0, '#2b2a35'], [0.1, '#151a24'], [1, '#07090e']] as Stops,
    city: ['#6b5560', '#3a3746', '#181c28'],
    windows: 1,
    haze: '230 150 105',
    tar: [[0, '#4a4148'], [0.14, '#272a33'], [0.5, '#161a22'], [1, '#0c0f15']] as Stops,
    /** Share of the street lights that are on. */
    lit: 1,
  },
  dawn: {
    sky: [[0, '#6f93b8'], [0.4, '#a5bfd4'], [0.7, '#e3d8cf'], [0.88, '#f8d3ad'], [1, '#ffdf9f']] as Stops,
    sun: { core: '255 244 205', edge: '255 205 140', power: 0.95 },
    cloud: [255, 225, 200],
    land: [[0, '#b9a596'], [0.12, '#6f7479'], [0.5, '#3f4a52'], [1, '#1d262d']] as Stops,
    city: ['#d3b7a3', '#a7978f', '#72706f'],
    windows: 0.1,
    haze: '255 222 175',
    tar: [[0, '#b7a493'], [0.14, '#6c6d70'], [0.5, '#3d444b'], [1, '#1f262c']] as Stops,
    lit: 0,
  },
}
export type Time = keyof typeof TIMES

interface View {
  w: number
  h: number
  /** Where the land ends, and where the middle of town is. */
  horizon: number
  centre: number
  /** Height that the tallest houses are measured by. */
  high: number
}

export function paintSky(g: CanvasRenderingContext2D, view: View, time: Time, r: () => number) {
  const look = TIMES[time]
  const { w, h, horizon: hy, centre: vx, high } = view

  // Sky, down to the light of the sun behind the city.
  const sky = g.createLinearGradient(0, 0, 0, hy + 10)
  for (const [at, color] of look.sky) sky.addColorStop(at, color)
  g.fillStyle = sky
  g.fillRect(0, 0, w, hy + 10)
  const sun = g.createRadialGradient(vx + w * 0.08, hy, 0, vx + w * 0.08, hy, w * 0.42)
  sun.addColorStop(0, `rgb(${look.sun.core} / ${look.sun.power})`)
  sun.addColorStop(0.35, `rgb(${look.sun.edge} / ${look.sun.power * 0.36})`)
  sun.addColorStop(1, `rgb(${look.sun.edge} / 0)`)
  g.fillStyle = sun
  g.fillRect(0, 0, w, hy + 10)
  // Thin clouds, lit from below.
  for (let i = 0; i < 26; i++) {
    const cy = hy * (0.42 + 0.5 * r())
    const cx = w * r()
    const len = w * (0.1 + 0.3 * r())
    const thick = 2 + 9 * r()
    const c = g.createRadialGradient(0, 0, 0, 0, 0, 1)
    const heat = cy / hy
    c.addColorStop(0, `rgb(${look.cloud[0]! + 100 * heat} ${look.cloud[1]! + 40 * heat} ${look.cloud[2]!} / ${0.05 + 0.1 * r()})`)
    c.addColorStop(1, 'rgb(120 100 110 / 0)')
    g.save()
    g.translate(cx, cy)
    g.scale(len, thick)
    g.fillStyle = c
    g.fillRect(-1, -1, 2, 2)
    g.restore()
  }

  // The land, darker towards you.
  const land = g.createLinearGradient(0, hy, 0, h)
  for (const [at, color] of look.land) land.addColorStop(at, color)
  g.fillStyle = land
  g.fillRect(0, hy, w, h - hy)

  // The city: three rows of buildings, the furthest almost lost in the haze.
  const rows = [
    { tall: 0.085, wide: 0.013, body: look.city[0]!, lit: 0.12, size: 1 },
    { tall: 0.13, wide: 0.019, body: look.city[1]!, lit: 0.3, size: 1.2 },
    { tall: 0.085, wide: 0.028, body: look.city[2]!, lit: 0.34, size: 1.6 },
  ]
  for (const [n, row] of rows.entries()) {
    for (let x = -10; x < w + 10; ) {
      const bw = w * row.wide * (0.55 + r())
      // The centre of town stands where the road disappears.
      const town = Math.exp(-(((x - vx) / (w * 0.27)) ** 2))
      const bh = high * row.tall * (0.16 + (0.3 + 1.15 * r() ** 2) * town)
      g.fillStyle = row.body
      g.fillRect(x, hy - bh, bw, bh + 3)
      if (r() < 0.22 * town && n) g.fillRect(x + bw * 0.45, hy - bh - high * 0.03 * r(), 1.2, high * 0.03)
      const gap = row.size * 3
      for (let a = x + 2; a < x + bw - 2; a += gap)
        for (let b = hy - bh + 3; b < hy - 2; b += gap * 1.25)
          if (r() < row.lit * look.windows * (0.35 + 0.65 * town)) {
            g.fillStyle = r() < 0.8 ? `rgb(255 ${190 + 40 * r()} ${120 + 60 * r()} / ${0.25 + 0.6 * r()})` : `rgb(170 205 255 / ${0.2 + 0.5 * r()})`
            g.fillRect(a, b, row.size, row.size * 1.2)
          }
      x += bw + (r() < 0.3 ? w * 0.004 : 0)
    }
  }
  const haze = g.createLinearGradient(0, hy - h * 0.07, 0, hy + h * 0.07)
  haze.addColorStop(0, `rgb(${look.haze} / 0)`)
  haze.addColorStop(0.5, `rgb(${look.haze} / 0.42)`)
  haze.addColorStop(1, `rgb(${look.haze} / 0)`)
  g.fillStyle = haze
  g.fillRect(0, hy - h * 0.07, w, h * 0.14)
}

/** Film grain, which also keeps the sky free of bands. */
export function paintGrain(g: CanvasRenderingContext2D, r: () => number) {
  const grain = document.createElement('canvas')
  grain.width = grain.height = 256
  const gg = grain.getContext('2d')!
  const noise = gg.createImageData(256, 256)
  for (let i = 0; i < noise.data.length; i += 4) {
    noise.data[i] = noise.data[i + 1] = noise.data[i + 2] = r() * 255
    noise.data[i + 3] = 7
  }
  gg.putImageData(noise, 0, 0)
  g.setTransform(1, 0, 0, 1, 0, 0)
  g.fillStyle = g.createPattern(grain, 'repeat')!
  g.fillRect(0, 0, g.canvas.width, g.canvas.height)
}
