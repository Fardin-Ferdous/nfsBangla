// Unwraps each front photo (assets-src/*.png) into a 360° label texture for the 3D can,
// and writes web-sized copies of the photos. Run: node scripts/bake-labels.mjs
import sharp from 'sharp'
import fs from 'node:fs'

const W = 2048, H = 1408, UP = 3
const paths = JSON.parse(fs.readFileSync('public/logo/paths.json', 'utf8'))
const cans = {
  original: { name: ['ORIGINAL', 'GREEN'], mg: 160, kcal: 230, oz: '16', fill: 'row', panel: '#0c0f0a', ink: '#9be60f' },
  ultra: { name: ['ZERO', 'ULTRA'], mg: 150, kcal: 10, oz: '16', fill: 'patch', panel: '#f4f6f7', ink: '#20272c' },
  zero: { name: ['ZERO', 'SUGAR'], mg: 160, kcal: 10, oz: '16', fill: 'row', panel: '#0c0f0a', ink: '#9be60f' },
  vanilla: { name: ['VANILLA', 'SHOT'], mg: 160, kcal: 220, oz: '16', fill: 'row', panel: '#0c0f0a', ink: '#ecd08a' },
  mango: { name: ['MANGO', 'LOCO'], mg: 150, kcal: 250, oz: '16', fill: 'patch', panel: '#0a2a3d', ink: '#ffa42b' },
  rehab: { name: ['TEA +', 'LEMONADE'], mg: 160, kcal: 25, oz: '15.5', fill: 'row', panel: '#0c0c0a', ink: '#ffdd00' },
  dubai: { name: ['DUBAI', 'CHOCOLATE'], mg: 200, kcal: 220, oz: '15', fill: 'patch', panel: '#3a2015', ink: '#d5e58d' },
  meanbean: { name: ['MEAN', 'BEAN'], mg: 200, kcal: 220, oz: '15', fill: 'patch', panel: '#2b1810', ink: '#ecca8c' },
}
const lerp = (a, b, t) => a + (b - a) * t
const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
const pong = (x, n) => { const m = ((x % (2 * n)) + 2 * n) % (2 * n); return m < n ? m : 2 * n - m }

async function bake(id, c) {
  const src = `assets-src/${id}.png`
  const { data, info } = await sharp(src).resize(250 * UP, 625 * UP, { kernel: 'lanczos3' }).sharpen({ sigma: 1.4 }).removeAlpha().raw().toBuffer({ resolveWithObject: true })
  const iw = info.width, ih = info.height
  const px = (x, y, o) => {
    x = Math.min(iw - 2, Math.max(0, x * UP)); y = Math.min(ih - 2, Math.max(0, y * UP))
    const x0 = x | 0, y0 = y | 0, fx = x - x0, fy = y - y0
    for (let k = 0; k < 3; k++) {
      const i = (y0 * iw + x0) * 3 + k
      o[k] = lerp(lerp(data[i], data[i + 3], fx), lerp(data[i + iw * 3], data[i + iw * 3 + 3], fx), fy)
    }
  }
  // photo position for a point on the can: row v (0 top..1 bottom), angle th from the front
  const at = (v, th, o) => {
    const ye = lerp(22, 581, v), b = lerp(11, 24, v)
    const r = lerp(100, 122.5, ss(26, 70, ye))
    px(125.5 + r * Math.sin(th), ye + b * Math.cos(th), o)
  }
  const out = Buffer.alloc(W * H * 3), a = [0, 0, 0], p = [0, 0, 0]
  const D = Math.PI / 180, F0 = 64 * D, F1 = 72 * D
  for (let y = 0; y < H; y++) {
    const v = y / (H - 1)
    let row = [0, 0, 0]
    if (c.fill === 'row') {
      const s = []
      for (let d = -60; d <= 60; d += 3) { at(v, d * D, p); s.push([...p]) }
      s.sort((m, n) => m[0] + m[1] + m[2] - n[0] - n[1] - n[2])
      row = s[s.length >> 1]
      if (v > 0.18 && v < 0.84 && id !== 'rehab') row = [12, 13, 11]
      if (id === 'rehab') row = v > 0.1 && v < 0.7 ? [226, 200, 0] : [14, 14, 12]
    }
    for (let x = 0; x < W; x++) {
      const th = (x / W - 0.5) * Math.PI * 2, t = Math.abs(th)
      const mix = ss(F0, F1, t)
      if (mix < 1) at(v, th, a)
      if (mix > 0) {
        if (c.fill === 'row') { p[0] = row[0]; p[1] = row[1]; p[2] = row[2] }
        else {
          const lo = 50 * D, span = 18 * D
          const q = lo + pong(t - F0, span)
          at(0.3 + pong(v, 0.34), Math.sign(th) * q, p)
        }
      }
      const i = (y * W + x) * 3
      for (let k = 0; k < 3; k++) out[i + k] = lerp(a[k], p[k], mix)
    }
  }
  const [vx, vy, vw, vh] = paths.viewBox
  const pw = 620, phh = 900
  const bars = Array.from({ length: 34 }, (_, i) => `<rect x="${330 + i * 6}" y="770" width="${[2, 4, 3, 5][(i * 7 + id.length) % 4]}" height="80"/>`).join('')
  const T = (x, y, s, t, an = 'start') => `<text x="${x}" y="${y}" font-size="${s}" text-anchor="${an}">${t}</text>`
  const fit = Math.min(112, 660 / Math.max(c.name[0].length, c.name[1].length))
  const panel = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${pw}" height="${phh}"><rect width="${pw}" height="${phh}" rx="26" fill="${c.panel}"/><g fill="${c.ink}" font-family="Impact, Arial Black, sans-serif">
  <svg x="50" y="44" width="120" height="172" viewBox="${vx} ${vy} ${vw} ${vh}"><path fill-rule="evenodd" d="${paths.claw}"/></svg>
  ${T(570, 130, fit, c.name[0], 'end')}${T(570, 130 + fit, fit, c.name[1], 'end')}
  <rect x="50" y="290" width="520" height="8"/>
  ${T(50, 372, 56, 'CAFFEINE')}${T(570, 372, 56, c.mg + ' MG', 'end')}<rect x="50" y="396" width="520" height="3"/>
  ${T(50, 464, 56, 'CALORIES')}${T(570, 464, 56, c.kcal, 'end')}<rect x="50" y="488" width="520" height="3"/>
  ${T(50, 556, 56, 'CAN')}${T(570, 556, 56, c.oz + ' FL OZ', 'end')}<rect x="50" y="580" width="520" height="8"/>
  ${T(50, 660, 44, 'SERVE ICE COLD')}${T(50, 710, 30, 'UNOFFICIAL FAN CONCEPT, NOT FOR SALE')}
  ${bars}</g></svg>`)
  const pimg = await sharp(panel).png().toBuffer()
  const half = pw / 2, top = 330
  const L = await sharp(pimg).extract({ left: half, top: 0, width: half, height: phh }).toBuffer()
  const R = await sharp(pimg).extract({ left: 0, top: 0, width: half, height: phh }).toBuffer()
  await sharp(out, { raw: { width: W, height: H, channels: 3 } })
    .composite([{ input: L, left: 0, top }, { input: R, left: W - half, top }])
    .webp({ quality: 88 }).toFile(`public/cans/${id}-label.webp`)
  await sharp(src).webp({ quality: 90 }).toFile(`public/cans/${id}.webp`)
}
await Promise.all(Object.entries(cans).map(([id, c]) => bake(id, c)))
