import { clamp, lerp } from './rig'

const N = 30
// Fixed jagged edges, so a scrubbed tear looks the same going back up.
const noise = Array.from({ length: 6 }, (_, k) =>
  Array.from({ length: N + 1 }, (_, i) => {
    const r = Math.sin((i + 1) * 127.1 + k * 311.7) * 43758.5453
    return (r - Math.floor(r)) * 2 - 1
  }),
)
const out = (t: number) => 1 - (1 - t) ** 3
const inOut = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2)

/** Three claw marks that tear down the screen, then widen until they cover it. p: 0..1 */
export function claws(c: CanvasRenderingContext2D, w: number, h: number, p: number, fill: string, edge: string | null) {
  if (p <= 0) return
  if (p >= 1) { c.fillStyle = fill; c.fillRect(0, 0, w, h); return }
  const lean = Math.min(w * 0.16, h * 0.2)
  for (const pass of edge ? [0, 1] : [1]) {
    c.fillStyle = pass ? fill : edge!
    for (let k = 0; k < 3; k++) {
      const t = clamp(p * 1.3 - k * 0.12)
      if (t <= 0) continue
      const tip = out(clamp(t / 0.5)) * h * 1.6
      const half = lerp(0.012, 0.36, inOut(clamp((t - 0.12) / 0.88))) * w + (pass ? 0 : Math.max(7, w * 0.008))
      const jag = Math.min(w * 0.022, half * 0.45)
      const cx = w * (0.2 + k * 0.31)
      const L: [number, number][] = [], R: [number, number][] = []
      for (let i = 0; i <= N; i++) {
        const y = (i / N) * Math.min(tip, h * 1.05) - h * 0.02
        const taper = clamp((tip - y) / (h * 0.55)) ** 0.8
        const x = cx + lean * (0.5 - y / h) + Math.sin(i * 0.5 + k) * w * 0.006
        L.push([x - half * taper - noise[k * 2][i] * jag * taper, y])
        R.push([x + half * taper + noise[k * 2 + 1][i] * jag * taper, y])
      }
      c.beginPath()
      L.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)))
      R.reverse().forEach(([x, y]) => c.lineTo(x, y))
      c.closePath()
      c.fill()
    }
  }
}
