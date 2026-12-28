/** The road: a flat closed ribbon. `lat` is metres right of the centreline, heading 0 faces +z and grows to the left. */

export const HALF = 9 // half the road width
const STEP = 2

const POINTS: [number, number][] = [
  [-300, -290], [-60, -300], [200, -290], [370, -230], [430, -90], [350, 30], [190, 20], [60, -80],
  [-90, -70], [-130, 70], [-20, 180], [170, 180], [320, 260], [290, 410], [120, 450], [-130, 410],
  [-330, 440], [-470, 340], [-440, 180], [-310, 80], [-310, -40], [-450, -120], [-450, -240],
]

export interface Track {
  n: number
  step: number
  length: number
  x: Float32Array
  z: Float32Array
  /** unit tangent */
  tx: Float32Array
  tz: Float32Array
  /** curvature, positive bends left */
  k: Float32Array
  /** fastest sensible speed for AI cars, m/s */
  vmax: Float32Array
}

export const mod = (a: number, n: number) => ((a % n) + n) % n
export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))
export const wrapAngle = (a: number) => mod(a + Math.PI, Math.PI * 2) - Math.PI

export function buildTrack(): Track {
  const raw: [number, number][] = []
  const count = POINTS.length
  for (let i = 0; i < count; i++) {
    const [a, b, c, d] = [-1, 0, 1, 2].map((o) => POINTS[mod(i + o, count)])
    for (let j = 0; j < 80; j++) {
      const t = j / 80
      const f = (p: number, q: number, r: number, s: number) =>
        0.5 * (2 * q + (r - p) * t + (2 * p - 5 * q + 4 * r - s) * t * t + (3 * q - p - 3 * r + s) * t * t * t)
      raw.push([f(a[0], b[0], c[0], d[0]), f(a[1], b[1], c[1], d[1])])
    }
  }
  const dist = [0]
  for (let i = 0; i < raw.length; i++) {
    const p = raw[i], q = raw[(i + 1) % raw.length]
    dist.push(dist[i] + Math.hypot(q[0] - p[0], q[1] - p[1]))
  }
  const length = dist[raw.length]
  const n = Math.round(length / STEP)
  const step = length / n
  const arr = () => new Float32Array(n)
  const T: Track = { n, step, length, x: arr(), z: arr(), tx: arr(), tz: arr(), k: arr(), vmax: arr() }

  for (let i = 0, j = 0; i < n; i++) {
    const d = i * step
    while (dist[j + 1] < d) j++
    const f = (d - dist[j]) / (dist[j + 1] - dist[j])
    const p = raw[j], q = raw[(j + 1) % raw.length]
    T.x[i] = p[0] + (q[0] - p[0]) * f
    T.z[i] = p[1] + (q[1] - p[1]) * f
  }
  for (let i = 0; i < n; i++) {
    const a = mod(i - 1, n), b = (i + 1) % n
    const dx = T.x[b] - T.x[a], dz = T.z[b] - T.z[a], l = Math.hypot(dx, dz)
    T.tx[i] = dx / l
    T.tz[i] = dz / l
  }
  const bend = Array.from({ length: n }, (_, i) => {
    const j = (i + 1) % n
    return wrapAngle(Math.atan2(T.tx[j], T.tz[j]) - Math.atan2(T.tx[i], T.tz[i])) / step
  })
  for (let i = 0; i < n; i++) {
    let sum = 0
    for (let o = -4; o <= 4; o++) sum += bend[mod(i + o, n)]
    T.k[i] = sum / 9
    T.vmax[i] = Math.min(90, Math.sqrt(19 / Math.max(1e-4, Math.abs(T.k[i]))))
  }
  // brake early enough for the next corner; two passes close the loop
  for (let i = 2 * n - 1; i >= 0; i--) {
    const next = T.vmax[(i + 1) % n]
    T.vmax[i % n] = Math.min(T.vmax[i % n], Math.sqrt(next * next + 2 * 17 * step))
  }
  return T
}

export interface Spot { x: number; z: number; tx: number; tz: number; k: number }

/** World position of a point `s` metres along and `lat` metres right of centre. */
export function at(T: Track, s: number, lat = 0, out: Spot = { x: 0, z: 0, tx: 0, tz: 0, k: 0 }): Spot {
  const u = mod(s, T.length) / T.step
  const i = Math.floor(u) % T.n, j = (i + 1) % T.n, f = u - Math.floor(u)
  const tx = T.tx[i] + (T.tx[j] - T.tx[i]) * f, tz = T.tz[i] + (T.tz[j] - T.tz[i]) * f
  const l = Math.hypot(tx, tz)
  out.tx = tx / l
  out.tz = tz / l
  out.x = T.x[i] + (T.x[j] - T.x[i]) * f - out.tz * lat
  out.z = T.z[i] + (T.z[j] - T.z[i]) * f + out.tx * lat
  out.k = T.k[i] + (T.k[j] - T.k[i]) * f
  return out
}

export const speedAt = (T: Track, s: number) => T.vmax[Math.floor(mod(s, T.length) / T.step) % T.n]

/** Nearest road coordinate to a world point, searching around a known distance. */
export function project(T: Track, x: number, z: number, near: number, window = 14): { s: number; lat: number } {
  const c = Math.round(mod(near, T.length) / T.step)
  let best = 0, bd = Infinity
  for (let o = -window; o <= window; o++) {
    const i = mod(c + o, T.n)
    const d = (T.x[i] - x) ** 2 + (T.z[i] - z) ** 2
    if (d < bd) { bd = d; best = i }
  }
  const dx = x - T.x[best], dz = z - T.z[best]
  const along = dx * T.tx[best] + dz * T.tz[best]
  const s = mod(best * T.step + along, T.length)
  const p = at(T, s)
  return { s, lat: -(x - p.x) * p.tz + (z - p.z) * p.tx }
}

/** Signed shortest distance along the loop from b to a. */
export const gap = (T: Track, a: number, b: number) => mod(a - b + T.length / 2, T.length) - T.length / 2
