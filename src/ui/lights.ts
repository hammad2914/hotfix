/** Where a point lies and how near it is, the light there (0 to 1) and which color it has. */
export type Trail = { points: [x: number, y: number, size: number][]; light: number[]; color: number[]; wide: boolean }

export interface Painter {
  size: (width: number, height: number, scale: number) => void
  paint: (trails: Trail[]) => void
}

/** Lamps, tail lights, and work that is not an order. */
const COLORS = [
  [1, 0.8, 0.53],
  [1, 0.25, 0.18],
  [0.55, 0.77, 0.91],
] as const

const VERTEX = `
attribute vec4 spot;
attribute vec4 paint;
uniform vec2 size;
varying float away;
varying float reach;
varying vec4 light;
void main() {
  away = spot.z;
  reach = spot.w;
  light = paint;
  gl_Position = vec4(spot.x / size.x * 2.0 - 1.0, 1.0 - spot.y / size.y * 2.0, 0.0, 1.0);
}`

/** A sharp line with a soft glow around it. */
const FRAGMENT = `
precision mediump float;
varying float away;
varying float reach;
varying vec4 light;
void main() {
  float d = abs(away);
  float core = exp(-d * d * (reach > 7.0 ? 0.75 : 1.9));
  float glow = max(0.0, 1.0 - d / reach);
  float k = core * pow(light.a, 1.4) * 0.85 + glow * glow * light.a * 0.16;
  gl_FragColor = vec4(light.rgb * k, k);
}`

const FLOATS = 8

/** Draws on the graphics card: about seven times faster than strokes on a canvas. */
function cardPainter(canvas: HTMLCanvasElement): Painter | null {
  const gl = canvas.getContext('webgl', { antialias: false, depth: false })
  if (!gl) return null
  let width = 1
  let height = 1
  let sizeAt: WebGLUniformLocation | null = null
  let vertices = new Float32Array(0)
  let corners = new Uint16Array(0)

  const setUp = () => {
    const program = gl.createProgram()
    for (const [type, text] of [
      [gl.VERTEX_SHADER, VERTEX],
      [gl.FRAGMENT_SHADER, FRAGMENT],
    ] as const) {
      const shader = gl.createShader(type)!
      gl.shaderSource(shader, text)
      gl.compileShader(shader)
      gl.attachShader(program, shader)
    }
    gl.linkProgram(program)
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return false
    gl.useProgram(program)
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer())
    ;['spot', 'paint'].forEach((name, i) => {
      const at = gl.getAttribLocation(program, name)
      gl.enableVertexAttribArray(at)
      gl.vertexAttribPointer(at, 4, gl.FLOAT, false, FLOATS * 4, i * 16)
    })
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE, gl.ONE) // Light on light gets brighter.
    sizeAt = gl.getUniformLocation(program, 'size')
    return true
  }
  if (!setUp()) return null
  // The system may take the card away, for example when the computer sleeps.
  canvas.addEventListener('webglcontextlost', (e) => e.preventDefault())
  canvas.addEventListener('webglcontextrestored', setUp)

  return {
    size(w, h, scale) {
      width = w
      height = h
      canvas.width = Math.round(w * scale)
      canvas.height = Math.round(h * scale)
    },
    paint(trails) {
      const count = trails.reduce((n, t) => n + t.points.length, 0)
      if (vertices.length < count * 2 * FLOATS) {
        vertices = new Float32Array(count * 3 * FLOATS)
        corners = new Uint16Array(count * 9)
      }
      let v = 0
      let c = 0
      let spot = 0
      for (const { points, light, color, wide } of trails) {
        const reach = wide ? 7.5 : 4.5
        points.forEach(([x, y, near], i) => {
          // Thinner than this a line would flicker.
          const size = Math.max(0.62, near)
          const [ax, ay] = points[Math.max(0, i - 1)]!
          const [bx, by] = points[Math.min(points.length - 1, i + 1)]!
          const length = Math.hypot(bx - ax, by - ay) || 1
          const nx = (-(by - ay) / length) * reach * size
          const ny = ((bx - ax) / length) * reach * size
          const [r, g, b] = COLORS[color[i]!]!
          for (const side of [1, -1]) {
            vertices[v++] = x + nx * side
            vertices[v++] = y + ny * side
            vertices[v++] = reach * side
            vertices[v++] = reach
            vertices[v++] = r
            vertices[v++] = g
            vertices[v++] = b
            vertices[v++] = light[i]!
          }
          if (i > 0) {
            corners[c++] = spot - 2
            corners[c++] = spot - 1
            corners[c++] = spot
            corners[c++] = spot
            corners[c++] = spot - 1
            corners[c++] = spot + 1
          }
          spot += 2
        })
      }
      gl.viewport(0, 0, canvas.width, canvas.height)
      gl.uniform2f(sizeAt, width, height)
      gl.clear(gl.COLOR_BUFFER_BIT)
      gl.bufferData(gl.ARRAY_BUFFER, vertices.subarray(0, v), gl.DYNAMIC_DRAW)
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, corners.subarray(0, c), gl.DYNAMIC_DRAW)
      gl.drawElements(gl.TRIANGLES, c, gl.UNSIGNED_SHORT, 0)
    },
  }
}

/** Without a graphics card: plain lines, no glow. */
function plainPainter(canvas: HTMLCanvasElement): Painter {
  const ctx = canvas.getContext('2d')!
  let scale = 1
  return {
    size(w, h, s) {
      scale = s
      canvas.width = Math.round(w * s)
      canvas.height = Math.round(h * s)
    },
    paint(trails) {
      ctx.setTransform(scale, 0, 0, scale, 0, 0)
      ctx.clearRect(0, 0, canvas.width, canvas.height)
      const paths = COLORS.map(() => new Path2D())
      for (const { points, color } of trails) {
        for (let i = 1; i < points.length; i++) {
          const path = paths[color[i]!]!
          path.moveTo(points[i - 1]![0], points[i - 1]![1])
          path.lineTo(points[i]![0], points[i]![1])
        }
      }
      paths.forEach((path, i) => {
        ctx.strokeStyle = `rgb(${COLORS[i]!.map((x) => x * 255).join(' ')} / 0.75)`
        ctx.stroke(path)
      })
    },
  }
}

export const painter = (canvas: HTMLCanvasElement) => cardPainter(canvas) ?? plainPainter(canvas)
