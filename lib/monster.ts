import paths from '@/public/logo/paths.json'
import { clamp, smooth } from './rig'

const SKIN = '#0a0e08', LIME = '#9be60f'
const rnd = (i: number) => { const r = Math.sin(i * 127.1 + 11.7) * 43758.5453; return r - Math.floor(r) }

/** What the face is doing. gap: 0 jaws shut, 1 jaws gone. lids: 0 shut, 1 wide. */
export type Mood = { gap: number; lids: number; anger: number; lookX: number; lookY: number; fill: number; shake: number; t: number }

export const ROAR = 1.6 // seconds from "loaded" to "jaws gone"
/** The wake-up: glare, half-open roar, a snap shut, then wide open. */
export function roar(q: number): Pick<Mood, 'gap' | 'anger' | 'shake'> {
  const wide = clamp((q - 0.86) / (ROAR - 0.86))
  const gap = q < 0.62 ? 0.17 * (1 - (1 - clamp((q - 0.2) / 0.16)) ** 3) + (q > 0.3 ? Math.sin(q * 90) * 0.008 : 0)
    : q < 0.86 ? 0.17 * (1 - clamp((q - 0.62) / 0.1) ** 2)
    : wide < 0.5 ? 4 * wide ** 3 : 1 - (-2 * wide + 2) ** 3 / 2
  return { gap, anger: smooth(0, 0.18, q), shake: q > 0.22 && q < 0.62 ? 0.7 : q >= 0.72 ? Math.exp(-(q - 0.72) * 11) : 0 }
}

export function createMonster() {
  const fur = document.createElement('canvas')
  const mark = new Path2D(paths.claw)
  const [vx, vy, vw, vh] = paths.viewBox

  const groom = (W: number, H: number) => {
    fur.width = W; fur.height = H
    const c = fur.getContext('2d')!, n = Math.round((W * H) / 900)
    c.lineCap = 'round'
    for (let i = 0; i < n; i++) {
      const x = rnd(i) * W, y = rnd(i + 0.31) * H, len = H * (0.02 + rnd(i + 0.7) * 0.035)
      const a = Math.PI / 2 + (x / W - 0.5) * -1.1 + (rnd(i + 0.9) - 0.5) * 0.5
      c.strokeStyle = `rgba(${70 + rnd(i + 0.2) * 40},${120 + rnd(i + 0.4) * 50},45,${0.05 + rnd(i + 0.5) * 0.13})`
      c.lineWidth = H * 0.0018
      c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + Math.cos(a) * len * 0.5, y + Math.sin(a) * len * 0.5, x + Math.cos(a + 0.35) * len, y + Math.sin(a + 0.35) * len); c.stroke()
    }
  }

  return (c: CanvasRenderingContext2D, m: Mood) => {
    const W = c.canvas.width, H = c.canvas.height
    if (fur.width !== W || fur.height !== H) groom(W, H)
    c.setTransform(1, 0, 0, 1, 0, 0)
    c.clearRect(0, 0, W, H)
    if (m.gap >= 1) return
    const tall = H > W, M = H * 0.7, bite = H * (tall ? 0.1 : 0.17), count = tall ? 6 : 11, tw = W / count
    const lip = (x: number) => M - H * 0.085 * (2 * (x / W) - 1) ** 2 + Math.sin(x * 0.013) * H * 0.004
    const jx = Math.sin(m.t * 83) * H * 0.014 * m.shake, jy = Math.cos(m.t * 71) * H * 0.014 * m.shake
    const up = -m.gap * (M + bite * 1.6) + jy, down = m.gap * (H - M + H * 0.1 + bite * 1.6) - jy

    const half = (top: boolean) => {
      c.save(); c.translate(jx, top ? up : down)
      c.beginPath(); c.moveTo(-60, lip(0))
      for (let i = 0; i <= 40; i++) c.lineTo((i / 40) * W, lip((i / 40) * W))
      c.lineTo(W + 60, lip(W)); c.lineTo(W + 60, top ? -H * 0.2 : H * 1.3); c.lineTo(-60, top ? -H * 0.2 : H * 1.3); c.closePath()
      c.fillStyle = SKIN; c.fill()
      c.save(); c.clip(); c.drawImage(fur, 0, 0); c.restore()
      // gums
      c.beginPath(); for (let i = 0; i <= 40; i++) { const x = (i / 40) * W; if (i) c.lineTo(x, lip(x)); else c.moveTo(x, lip(x)) }
      c.lineWidth = H * 0.026; c.strokeStyle = '#1c3a0c'; c.stroke(); c.lineWidth = H * 0.007; c.strokeStyle = '#3f7d14'; c.stroke()
      c.restore()
    }
    const teeth = (top: boolean) => {
      c.save(); c.translate(jx, top ? up : down)
      const s = top ? 1 : -1
      for (let i = top ? 0 : -1; i < count; i++) {
        const k = i + (top ? 3 : 40), x = (i + (top ? 0.5 : 1)) * tw, y = lip(x) - s * H * 0.008
        const fang = top && (i === Math.floor(count * 0.27) || i === count - 1 - Math.floor(count * 0.27))
        const len = bite * (fang ? 1.42 : 0.62 + rnd(k) * 0.42), w = tw * (0.43 + rnd(k + 9) * 0.06), bend = (rnd(k + 5) - 0.5) * tw * 0.24
        const g = c.createLinearGradient(0, y, 0, y + s * len)
        g.addColorStop(0, '#8b9a5c'); g.addColorStop(0.28, '#dfe6bd'); g.addColorStop(1, '#fbfdee')
        c.beginPath(); c.moveTo(x - w, y)
        c.quadraticCurveTo(x - w * 0.72, y + s * len * 0.62, x + bend, y + s * len)
        c.quadraticCurveTo(x + w * 0.8, y + s * len * 0.55, x + w, y); c.closePath()
        c.fillStyle = g; c.fill()
        c.lineWidth = H * 0.004; c.strokeStyle = SKIN; c.stroke()
      }
      c.restore()
    }
    half(true); half(false)
    teeth(false); teeth(true)

    c.save(); c.translate(jx, up)
    // the logo is a scar on its forehead, and it lights up as the page loads
    const sh = H * (tall ? 0.15 : 0.23), sc = sh / vh
    c.save(); c.translate(W / 2 - (vw * sc) / 2, H * (tall ? 0.16 : 0.07)); c.scale(sc, sc); c.translate(-vx, -vy)
    c.fillStyle = 'rgba(155,230,15,.13)'; c.fill(mark, 'evenodd')
    c.beginPath(); c.rect(vx - 400, m.fill >= 1 ? vy - 400 : vy + vh * (1 - m.fill), vw + 800, vh + 800); c.clip()
    c.shadowColor = LIME; c.shadowBlur = H * 0.03; c.fillStyle = '#86df10'; c.fill(mark, 'evenodd')
    c.restore()

    const ew = Math.min(W * 0.3, H * 0.36), eh = ew * 0.34, ex = Math.min(W * 0.25, H * 0.36), ey = H * (tall ? 0.43 : 0.42)
    for (const s of [-1, 1]) {
      c.save(); c.translate(W / 2 + s * ex, ey); c.scale(s, 1); c.rotate(-0.1 - m.anger * 0.12)
      const o = Math.max(0, m.lids)
      c.beginPath(); c.moveTo(-ew / 2, eh * 0.3)
      c.quadraticCurveTo(-ew * 0.02, -eh * 1.5 * o * (1 - m.anger * 0.42) + eh * 0.3 * (1 - o), ew / 2, -eh * 0.3)
      c.quadraticCurveTo(ew * 0.08, eh * 1.35 * o + eh * 0.1, -ew / 2, eh * 0.3); c.closePath()
      if (o > 0.02) {
        c.shadowColor = LIME; c.shadowBlur = H * (0.05 + m.anger * 0.06)
        const g = c.createRadialGradient(0, 0, eh * 0.1, 0, 0, ew * 0.52)
        g.addColorStop(0, '#fbffc4'); g.addColorStop(0.35, '#d6fa35'); g.addColorStop(0.75, '#7fd60f'); g.addColorStop(1, '#2f7a08')
        c.fillStyle = g; c.fill(); c.shadowBlur = 0
        c.clip()
        const px = m.lookX * s * ew * 0.17, py = m.lookY * eh * 0.24
        c.fillStyle = '#060903'; c.beginPath(); c.ellipse(px, py, ew * (0.062 - m.anger * 0.028), eh * 0.92, 0, 0, 7); c.fill()
        c.fillStyle = 'rgba(255,255,255,.85)'; c.beginPath(); c.ellipse(px + s * ew * 0.055, py - eh * 0.26, ew * 0.022, ew * 0.03, 0, 0, 7); c.fill()
      }
      c.restore()
    }
    c.restore()
  }
}
