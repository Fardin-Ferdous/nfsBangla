import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { rainBeads, richPaint } from './finish'
import { mergeGeometries, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js'

/** Cars built from code, plus the Terzo, which is loaded from a model file. Nose points at +z, wheels stand on y = 0. */

export type Model = 'shalik' | 'baaz' | 'terzo' | 'police' | 'sedan' | 'cng' | 'van'
/** z, half width, underside, shoulder, top */
type Station = [number, number, number, number, number]
type RGB = [number, number, number]

interface Shape {
  body: Station[]
  /** windscreen foot, roof front, roof back, rear foot, belt height, roof height, belt half width, roof half width */
  cabin: [number, number, number, number, number, number, number, number]
  wheels: [front: number, back: number, x: number, r: number]
  wing?: [z: number, y: number, w: number]
  bar?: boolean
}

const SHAPES: Record<Exclude<Model, 'cng' | 'terzo'>, Shape> = {
  shalik: {
    body: [[2.12, 0.7, 0.24, 0.48, 0.56], [1.95, 0.88, 0.2, 0.6, 0.7], [1.3, 0.96, 0.2, 0.72, 0.84], [0.8, 0.94, 0.2, 0.76, 0.92], [-0.6, 0.94, 0.2, 0.8, 0.95], [-1.3, 0.99, 0.2, 0.84, 0.97], [-1.9, 0.93, 0.24, 0.86, 0.98], [-2.08, 0.82, 0.36, 0.82, 0.93]],
    cabin: [0.95, 0.1, -0.95, -1.75, 0.9, 1.36, 0.82, 0.6],
    wheels: [1.32, -1.3, 0.86, 0.34], wing: [-1.95, 1.2, 0.8],
  },
  baaz: {
    body: [[2.3, 0.62, 0.18, 0.34, 0.4], [2.05, 0.94, 0.15, 0.48, 0.54], [1.4, 1.02, 0.15, 0.68, 0.76], [0.7, 0.95, 0.15, 0.66, 0.8], [-0.4, 0.97, 0.15, 0.76, 0.88], [-1.3, 1.06, 0.15, 0.84, 0.95], [-2.0, 1.0, 0.24, 0.84, 0.94], [-2.2, 0.9, 0.36, 0.8, 0.88]],
    cabin: [1.0, 0.05, -0.6, -1.85, 0.8, 1.16, 0.82, 0.54],
    wheels: [1.42, -1.38, 0.92, 0.35], wing: [-2.08, 1.24, 0.94],
  },
  police: {
    body: [[2.36, 0.76, 0.26, 0.54, 0.62], [2.15, 0.92, 0.22, 0.68, 0.76], [1.4, 0.96, 0.22, 0.78, 0.9], [0.9, 0.96, 0.22, 0.82, 0.96], [-1.0, 0.96, 0.22, 0.86, 0.98], [-1.7, 0.96, 0.22, 0.88, 1.0], [-2.2, 0.9, 0.26, 0.88, 0.98], [-2.34, 0.82, 0.36, 0.84, 0.92]],
    cabin: [1.05, 0.3, -0.95, -1.7, 0.94, 1.46, 0.84, 0.64],
    wheels: [1.42, -1.4, 0.87, 0.35], bar: true,
  },
  sedan: {
    body: [[2.2, 0.72, 0.28, 0.56, 0.64], [2.0, 0.84, 0.24, 0.68, 0.76], [1.3, 0.88, 0.24, 0.8, 0.9], [-1.5, 0.88, 0.24, 0.88, 0.98], [-2.1, 0.84, 0.28, 0.88, 0.98], [-2.24, 0.76, 0.38, 0.84, 0.92]],
    cabin: [1.0, 0.35, -0.95, -1.6, 0.92, 1.46, 0.78, 0.62],
    wheels: [1.35, -1.35, 0.8, 0.33],
  },
  van: {
    body: [[2.4, 0.84, 0.32, 0.8, 0.94], [2.25, 0.94, 0.28, 0.98, 1.1], [1.8, 0.96, 0.28, 1.08, 1.18], [-2.3, 0.96, 0.28, 1.1, 1.18], [-2.42, 0.92, 0.36, 1.06, 1.16]],
    cabin: [2.1, 1.45, -2.2, -2.38, 1.14, 2.05, 0.92, 0.82],
    wheels: [1.5, -1.5, 0.86, 0.36],
  },
}

/** Skin a stack of half profiles, mirrored left and right. */
function loft(rings: [number, number][][], zs: number[], crease = 0.55) {
  const pos: number[] = []
  const full = rings.map((r, i) => {
    const right = r.map(([x, y]) => new THREE.Vector3(x, y, zs[i]))
    const left = r.slice(1, -1).reverse().map(([x, y]) => new THREE.Vector3(-x, y, zs[i]))
    return [...right, ...left]
  })
  const tri = (...p: THREE.Vector3[]) => p.forEach((v) => pos.push(v.x, v.y, v.z))
  const m = full[0].length
  for (let i = 0; i < full.length - 1; i++) for (let j = 0; j < m; j++) {
    const a = full[i][j], b = full[i][(j + 1) % m], c = full[i + 1][(j + 1) % m], d = full[i + 1][j]
    tri(a, b, c)
    tri(a, c, d)
  }
  for (const [ring, flip] of [[full[0], true], [full[full.length - 1], false]] as const) {
    for (let j = 1; j < m - 1; j++) flip ? tri(ring[0], ring[j + 1], ring[j]) : tri(ring[0], ring[j], ring[j + 1])
  }
  // turn it outside out if the signed volume says so
  let vol = 0
  for (let i = 0; i < pos.length; i += 9) {
    const [ax, ay, az, bx, by, bz, cx, cy, cz] = pos.slice(i, i + 9)
    vol += ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx)
  }
  if (vol < 0) for (let i = 0; i < pos.length; i += 9) for (let k = 0; k < 3; k++) {
    const t = pos[i + 3 + k]
    pos[i + 3 + k] = pos[i + 6 + k]
    pos[i + 6 + k] = t
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  return toCreasedNormals(g, crease)
}

const bodyRing = ([, w, yb, ys, yt]: Station): [number, number][] => [
  [0, yb], [w * 0.88, yb], [w, yb + (ys - yb) * 0.3], [w * 0.985, yb + (ys - yb) * 0.68], [w * 0.95, ys], [w * 0.8, yt], [w * 0.4, yt + 0.025], [0, yt + 0.03],
]

/** Round the body off between its hand-placed stations. */
function smooth(s: Station[], steps = 4): Station[] {
  const out: Station[] = []
  for (let i = 0; i < s.length - 1; i++) for (let j = 0; j < steps; j++) {
    const [a, b, c, d] = [s[Math.max(0, i - 1)], s[i], s[i + 1], s[Math.min(s.length - 1, i + 2)]], t = j / steps
    out.push(b.map((v, k) => {
      // monotone tangents, so the curve never bulges past the stations
      const h = c[0] - b[0], slope = (p: Station, q: Station) => (q[0] === p[0] ? 0 : (q[k] - p[k]) / (q[0] - p[0]))
      if (!k) return b[0] + h * t
      const m = slope(b, c), l = slope(a, b), r = slope(c, d)
      const t0 = i && l * m > 0 ? (2 * l * m) / (l + m) : i ? 0 : m, t1 = i < s.length - 2 && r * m > 0 ? (2 * r * m) / (r + m) : i < s.length - 2 ? 0 : m
      const u = t * t, w = u * t
      return (2 * w - 3 * u + 1) * v + (w - 2 * u + t) * h * t0 + (3 * u - 2 * w) * c[k] + (w - u) * h * t1
    }) as Station)
  }
  out.push(s[s.length - 1])
  return out
}

function tint(g: THREE.BufferGeometry, [r, gr, b]: RGB) {
  const out = g.index ? g.toNonIndexed() : g
  for (const name of Object.keys(out.attributes)) if (name !== 'position' && name !== 'normal') out.deleteAttribute(name)
  const n = out.attributes.position.count
  const c = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) c.set([r, gr, b], i * 3)
  return out.setAttribute('color', new THREE.BufferAttribute(c, 3))
}
const box = (w: number, h: number, d: number, x: number, y: number, z: number, c: RGB) =>
  tint(new THREE.BoxGeometry(w, h, d).translate(x, y, z), c)
const pair = (w: number, h: number, d: number, x: number, y: number, z: number, c: RGB) =>
  [box(w, h, d, x, y, z, c), box(w, h, d, -x, y, z, c)]

const DARK: RGB = [0.012, 0.013, 0.015], GLASS: RGB = [0.008, 0.012, 0.016], STEEL: RGB = [0.35, 0.36, 0.38]
const LAMP: RGB = [2.1, 2, 1.7], RED: RGB = [1.5, 0.05, 0.03]

interface Parts {
  paint: THREE.BufferGeometry
  trim: THREE.BufferGeometry
  lamp: THREE.BufferGeometry
  tail: THREE.BufferGeometry
  red?: THREE.BufferGeometry
  blue?: THREE.BufferGeometry
  wheel: THREE.BufferGeometry
  wheels: [number, number, number, number]
  /** neon along the sills */
  neon?: THREE.BufferGeometry
  glass?: THREE.BufferGeometry
  /** loaded models: the back wheels differ, and rims carry their own light */
  back?: { wheel: THREE.BufferGeometry; x: number; r: number }
  rims?: [front: THREE.BufferGeometry, back: THREE.BufferGeometry]
}

function wheelGeometry(r: number) {
  const g = [tint(new THREE.CylinderGeometry(r, r, 0.24, 20).rotateZ(Math.PI / 2), DARK)]
  g.push(tint(new THREE.CylinderGeometry(r * 0.68, r * 0.68, 0.25, 16).rotateZ(Math.PI / 2), [0.05, 0.05, 0.055]))
  for (let i = 0; i < 5; i++) {
    g.push(tint(new THREE.BoxGeometry(0.27, r * 0.62, 0.055).translate(0, r * 0.33, 0).rotateX((i / 5) * Math.PI * 2), STEEL))
  }
  return mergeGeometries(g)
}

function build(model: Model): Parts {
  if (model === 'cng') return auto()
  if (model === 'terzo') throw new Error('call loadTerzo first')
  const s = SHAPES[model]
  const [z0, z1, z2, z3, yb, yr, wb, wr] = s.cabin
  const [zf, zr, wx, r] = s.wheels
  const front = s.body[0], back = s.body[s.body.length - 1]
  const skin = smooth(s.body)
  const glassRing = (w: number, y: number): [number, number][] => [[0, yb - 0.1], [wb, yb - 0.1], [w, y], [w * 0.5, y + 0.02], [0, y + 0.025]]
  const cabin = loft([glassRing(wb, yb), glassRing(wr, yr), glassRing(wr, yr - 0.02), glassRing(wb * 0.92, yb + 0.02)], [z0, z1, z2, z3])
  const roof = loft([yr, yr + 0.01, yr - 0.01].map((y) => [[0, y - 0.03], [wr, y - 0.03], [wr * 0.95, y + 0.03], [0, y + 0.05]] as [number, number][]), [z1 + 0.04, (z1 + z2) / 2, z2 - 0.04])
  const paint = [tint(loft(skin.map(bodyRing), skin.map((b) => b[0])), [1, 1, 1]), tint(roof, [1, 1, 1])]
  const trim = [tint(cabin, GLASS)]
  // arches, sills, grille, splitter, diffuser, mirrors
  for (const z of [zf, zr]) {
    for (const side of [-1, 1]) trim.push(tint(new THREE.CylinderGeometry(r * 1.2, r * 1.2, 0.05, 20).rotateZ(Math.PI / 2).translate(side * (wx + 0.075), r * 1.02, z), DARK))
  }
  trim.push(...pair(0.08, 0.12, (zf - zr) * 0.72, wx + 0.06, 0.22, 0, DARK))
  trim.push(box(front[1] * 1.3, 0.13, 0.08, 0, front[2] + 0.1, front[0] + 0.01, DARK), box(front[1] * 2.3, 0.04, 0.3, 0, front[2] - 0.05, front[0] - 0.12, DARK))
  trim.push(box(back[1] * 1.7, 0.16, 0.12, 0, back[2] + 0.02, back[0] - 0.02, DARK))
  trim.push(...pair(0.2, 0.1, 0.12, wb + 0.12, yb + 0.08, z0 - 0.42, DARK))
  trim.push(...pair(0.12, 0.1, 0.1, 0.5, back[2] + 0.02, back[0] - 0.08, STEEL))
  // shut lines, door handles, bonnet vents, diffuser fins
  const deck = (z: number) => {
    const i = Math.max(1, skin.findIndex((k) => k[0] <= z)), a = skin[i - 1], b = skin[i], t = (a[0] - z) / (a[0] - b[0] || 1)
    return a.map((v, k) => v + (b[k] - v) * t) as Station
  }
  for (const z of [z0 - 0.1, (z0 + z2) / 2 - 0.35]) {
    const d = deck(z)
    trim.push(...pair(0.012, (d[3] - d[2]) * 0.62, 0.014, d[1] * 0.99, d[2] + (d[3] - d[2]) * 0.62, z, DARK))
  }
  const handle = deck((z0 + z2) / 2 - 0.15)
  trim.push(...pair(0.03, 0.03, 0.17, handle[1] * 0.985, handle[3] - 0.05, handle[0], STEEL))
  for (const z of [z0 + 0.3, z0 + 0.4, z0 + 0.5]) {
    if (z < s.body[1][0] - 0.1) trim.push(...pair(0.3, 0.012, 0.045, 0.34, deck(z)[4] + 0.028, z, DARK))
  }
  for (const x of [-0.45, -0.15, 0.15, 0.45]) trim.push(box(0.025, 0.14, 0.24, x, back[2] - 0.05, back[0] + 0.05, DARK))
  if (s.wing) {
    const [z, y, w] = s.wing
    paint.push(box(w * 2, 0.035, 0.32, 0, y, z, [1, 1, 1]))
    trim.push(...pair(0.04, y - 0.9, 0.16, w * 0.7, (y + 0.9) / 2, z, DARK))
  }
  const second = s.body[1]
  const lamp = pair(front[1] * 0.42, 0.075, 0.1, front[1] * 0.86, (front[3] + second[3]) / 2 - 0.02, (front[0] + second[0]) / 2 + 0.06, LAMP)
  // dark rear panel with a plate, and two thin light blades each side
  const ty = back[3] - 0.1
  trim.push(box(back[1] * 1.86, 0.2, 0.05, 0, ty, back[0], DARK), box(0.5, 0.12, 0.05, 0, ty - 0.17, back[0] - 0.02, [0.5, 0.46, 0.3]))
  const tail = [0.045, -0.035].flatMap((o) => pair(back[1] * (o > 0 ? 0.6 : 0.4), 0.032, 0.05, back[1] * (o > 0 ? 0.6 : 0.7), ty + o, back[0] - 0.02, RED))
  const parts: Parts = {
    paint: mergeGeometries(paint), trim: mergeGeometries(trim), lamp: mergeGeometries(lamp), tail: mergeGeometries(tail),
    wheel: wheelGeometry(r), wheels: s.wheels,
    neon: mergeGeometries([...pair(0.02, 0.022, (zf - zr) * 0.68, wx + 0.1, 0.155, 0, [1, 1, 1]), box(front[1] * 1.6, 0.018, 0.02, 0, front[2] - 0.075, front[0] + 0.01, [1, 1, 1])]),
  }
  if (s.bar) {
    // white doors and roof on a dark car
    parts.paint = mergeGeometries([paint[0], tint(roof.clone(), [30, 30, 30]), ...pair(0.03, 0.42, 1.7, 0.955, 0.6, -0.15, [30, 30, 30])])
    parts.red = box(0.46, 0.11, 0.2, -0.3, yr + 0.12, -0.25, [7, 0.12, 0.1])
    parts.blue = box(0.46, 0.11, 0.2, 0.3, yr + 0.12, -0.25, [0.15, 0.5, 8])
  }
  return parts
}

/** Green three-wheeler with a canvas roof and an open cabin. */
function auto(): Parts {
  const W: RGB = [1, 1, 1]
  const nose = loft([[[0, 0.35], [0.25, 0.35], [0.28, 0.8], [0, 0.86]], [[0, 0.3], [0.5, 0.3], [0.56, 0.95], [0, 1.02]], [[0, 0.28], [0.62, 0.28], [0.64, 0.98], [0, 1.02]]], [1.3, 1.0, 0.7])
  const tub = loft([[[0, 0.28], [0.62, 0.28], [0.64, 0.62], [0, 0.64]], [[0, 0.28], [0.66, 0.28], [0.68, 0.78], [0, 0.8]], [[0, 0.32], [0.64, 0.32], [0.66, 1.05], [0, 1.1]], [[0, 0.4], [0.58, 0.4], [0.6, 1.02], [0, 1.05]]], [0.7, -0.2, -0.75, -1.3])
  const roof = loft([[[0, 1.6], [0.55, 1.6], [0.56, 1.66], [0, 1.72]], [[0, 1.66], [0.64, 1.62], [0.62, 1.74], [0, 1.82]], [[0, 1.6], [0.64, 1.56], [0.62, 1.72], [0, 1.78]], [[0, 1.0], [0.6, 1.0], [0.58, 1.56], [0, 1.6]]], [0.72, 0.2, -0.8, -1.28])
  const posts = [...pair(0.05, 0.75, 0.05, 0.56, 1.3, 0.72, DARK), ...pair(0.05, 0.85, 0.05, 0.62, 1.2, -0.25, DARK)]
  return {
    paint: mergeGeometries([nose, tub, roof].map((g) => tint(g, W))),
    trim: mergeGeometries([...posts, box(1.1, 0.5, 0.03, 0, 1.32, 0.74, GLASS), box(1, 0.5, 0.2, 0, 0.95, -0.7, [0.09, 0.02, 0.015]), box(0.5, 0.05, 0.4, 0, 0.55, 1.16, DARK)]),
    lamp: mergeGeometries([tint(new THREE.CylinderGeometry(0.09, 0.09, 0.06, 12).rotateX(Math.PI / 2).translate(0, 0.72, 1.28), LAMP)]),
    tail: mergeGeometries(pair(0.14, 0.1, 0.05, 0.46, 0.78, -1.31, RED)),
    wheel: wheelGeometry(0.24), wheels: [1.12, -0.85, 0.55, 0.24],
  }
}

const cache = new Map<Model, Parts>()

/** Fetch the player's car. The ones built from code are always ready. */
export async function loadTerzo() {
  if (cache.has('terzo')) return
  const { scene } = await new GLTFLoader().loadAsync('/race/terzo.glb')
  const get = (name: string) => (scene.getObjectByName(name) as THREE.Mesh).geometry
  const { F, R } = scene.userData.hubs as Record<'F' | 'R', { x: number; z: number; r: number }>
  cache.set('terzo', {
    paint: get('paint'), trim: get('trim'), lamp: get('lamp'), tail: get('tail'), neon: get('neon'), glass: get('glass'),
    wheel: get('wheelF'), wheels: [F.z, R.z, F.x, F.r], back: { wheel: get('wheelR'), x: R.x, r: R.r }, rims: [get('glowF'), get('glowR')],
  })
}

const trimMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.18, metalness: 0.3, envMapIntensity: 1.1 })
const glassMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.06, metalness: 0.4, envMapIntensity: 1.3, transparent: true, opacity: 0.72, depthWrite: false })
const wheelMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.5 })
const lampMat = new THREE.MeshBasicMaterial({ vertexColors: true })
const tailMat = new THREE.MeshBasicMaterial({ vertexColors: true })
/** Shared by every police car, so they flash together. */
export const redMat = new THREE.MeshBasicMaterial({ vertexColors: true })
export const blueMat = new THREE.MeshBasicMaterial({ vertexColors: true })

export interface Car {
  group: THREE.Group
  /** leans and pitches; everything but the wheels */
  body: THREE.Group
  wheels: THREE.Object3D[]
  radius: number
  paint: THREE.MeshPhysicalMaterial
  tail: THREE.MeshBasicMaterial
  /** player only: spinning-wheel blur and glowing brake discs */
  spin?: THREE.MeshBasicMaterial
  discs?: THREE.MeshBasicMaterial
}

/** A five-spoke wheel smeared into rings. */
function spokes() {
  const el = document.createElement('canvas')
  el.width = el.height = 128
  const c = el.getContext('2d')!
  const g = c.createRadialGradient(64, 64, 0, 64, 64, 64)
  for (const [at, a, l] of [[0, 0.9, 120], [0.14, 0.85, 105], [0.2, 0.7, 60], [0.8, 0.55, 74], [0.9, 0.85, 96], [0.97, 0.7, 40], [1, 0, 20]]) g.addColorStop(at, `rgba(${l},${l + 2},${l + 5},${a})`)
  c.fillStyle = g
  c.fillRect(0, 0, 128, 128)
  const t = new THREE.CanvasTexture(el)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

export function makeCar(model: Model, color: THREE.ColorRepresentation, own = false, rich?: { live: THREE.Texture | null; glow: string; beads: number }): Car {
  let p = cache.get(model)
  if (!p) cache.set(model, (p = build(model)))
  const paint = new THREE.MeshPhysicalMaterial({ color, vertexColors: true, roughness: 0.32, metalness: 0.55, clearcoat: 1, clearcoatRoughness: 0.2, envMapIntensity: 1.5 })
  const tail = own ? tailMat.clone() : tailMat
  const group = new THREE.Group(), body = new THREE.Group()
  const add = (g: THREE.BufferGeometry | undefined, m: THREE.Material) => g && body.add(new THREE.Mesh(g, m))
  add(p.paint, paint)
  add(p.trim, trimMat)
  add(p.lamp, lampMat)
  add(p.tail, tail)
  add(p.red, redMat)
  add(p.blue, blueMat)
  add(p.glass, glassMat)
  group.add(body)
  const [zf, zr, x, r] = p.wheels
  const spots = model === 'cng' ? [[0, zf], [-x, zr], [x, zr]] : [[-x, zf], [x, zf], [-x, zr], [x, zr]]
  const rim = p.rims && new THREE.MeshBasicMaterial({ color: new THREE.Color(rich?.glow ?? '#ff5a10').multiplyScalar(2) })
  const wheels = spots.map(([wx, wz], i) => {
    const back = i > 1 ? p.back : undefined, side = Math.sign(wx)
    const w = new THREE.Group()
    const wheel = new THREE.Mesh(back?.wheel ?? p.wheel, wheelMat)
    // modelled wheels face right; turn them round for the left side
    if (p.back && side < 0) wheel.rotation.y = Math.PI
    if (p.rims) wheel.add(new THREE.Mesh(p.rims[back ? 1 : 0], rim))
    w.add(wheel)
    w.position.set(back ? side * back.x : wx, back?.r ?? r, wz)
    w.rotation.order = 'YXZ'
    group.add(w)
    return w
  })
  if (!rich) return { group, body, wheels, radius: r, paint, tail }

  richPaint(paint, rich.live)
  body.add(rainBeads(p.glass ? p.paint : mergeGeometries([p.paint, p.trim]), rich.beads))
  if (p.neon) body.add(new THREE.Mesh(p.neon, new THREE.MeshBasicMaterial({ color: new THREE.Color(rich.glow).multiplyScalar(2.4) })))
  // motion blur the post pass cannot see: the wheels turn while the car stands still on screen
  const spin = new THREE.MeshBasicMaterial({ map: spokes(), transparent: true, opacity: 0, depthWrite: false })
  const discs = new THREE.MeshBasicMaterial({ color: 0 })
  if (!p.rims) for (const w of wheels) {
    const out = Math.sign(w.position.x)
    const blur = new THREE.Mesh(new THREE.CircleGeometry(r * 0.72, 24).rotateY((out * Math.PI) / 2).translate(out * 0.142, 0, 0), spin)
    const disc = new THREE.Mesh(new THREE.TorusGeometry(r * 0.4, 0.035, 4, 24).rotateY(Math.PI / 2).translate(out * 0.122, 0, 0), discs)
    w.add(blur, disc)
  }
  return { group, body, wheels, radius: r, paint, tail, spin, discs }
}
