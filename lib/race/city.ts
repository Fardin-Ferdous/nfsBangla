import * as THREE from 'three'
import { Reflector } from 'three/addons/objects/Reflector.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { roadShader } from './road'
import { HALF, at, mod, type Track } from './track'

/** Everything that stands still. Objects on layer 1 are left out of the road's reflection. */

const SODIUM = new THREE.Color(1, 0.5, 0.16)

const SIGNS: [text: string, color: string, solid?: boolean][] = [
  ['চা ঘর', '#ffb347'], ['বিরিয়ানি', '#ff4b2e', true], ['ফার্মেসি', '#3df08a'], ['মিষ্টি', '#ff6fa3'],
  ['গ্যারেজ', '#a9a493', true], ['সেলুন', '#58c9ff'], ['কাবাব', '#ff7a2b'], ['সিনেমা', '#c79a1e', true],
  ['বইঘর', '#8ce0c8'], ['ফুচকা', '#ffd23b'], ['মোবাইল', '#4d9dff', true], ['রাতের বাজার', '#ff5a4a'],
  ['টায়ার', '#e8e4d6'], ['ফটোকপি', '#35d6a6', true],
]
const CHEVRON = 14, START = 15

function random(seed: number) {
  return () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
}

function canvas(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) {
  const el = document.createElement('canvas')
  el.width = w
  el.height = h
  draw(el.getContext('2d')!)
  const t = new THREE.CanvasTexture(el)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 8
  return t
}

export const glowTexture = () => canvas(128, 128, (c) => {
  const g = c.createRadialGradient(64, 64, 0, 64, 64, 64)
  g.addColorStop(0, 'rgba(255,255,255,1)')
  g.addColorStop(0.25, 'rgba(255,255,255,.42)')
  g.addColorStop(0.6, 'rgba(255,255,255,.09)')
  g.addColorStop(1, 'rgba(255,255,255,0)')
  c.fillStyle = g
  c.fillRect(0, 0, 128, 128)
})

const signAtlas = () => canvas(2048, 1024, (c) => {
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  for (let i = 0; i < 16; i++) {
    c.save()
    c.translate((i % 4) * 512, Math.floor(i / 4) * 256)
    c.beginPath()
    c.rect(0, 0, 512, 256)
    c.clip()
    if (i === CHEVRON) {
      c.fillStyle = '#b87a00'
      c.fillRect(0, 0, 512, 256)
      c.fillStyle = '#0b0b0b'
      for (const x of [70, 250]) {
        c.beginPath()
        for (const [px, py] of [[110, 20], [190, 20], [80, 128], [190, 236], [110, 236], [0, 128]]) c.lineTo(x + px, py)
        c.fill()
      }
    } else if (i === START) {
      c.fillStyle = '#0c0f10'
      c.fillRect(0, 0, 512, 256)
      c.fillStyle = '#f6f2e6'
      for (let x = 0; x < 16; x++) for (const y of [0, 1, 6, 7]) if ((x + y) % 2) c.fillRect(x * 32, y * 32, 32, 32)
      c.font = 'italic 800 128px "Barlow Condensed", "Arial Narrow", sans-serif'
      c.fillText('START', 256, 134)
    } else {
      const [text, color, solid] = SIGNS[i]
      c.fillStyle = solid ? color : '#0a0c0d'
      c.fillRect(0, 0, 512, 256)
      c.strokeStyle = solid ? '#14100c' : color
      c.lineWidth = 9
      c.strokeRect(17, 17, 478, 222)
      let size = 150
      do c.font = `700 ${size}px "Nirmala UI", "Noto Sans Bengali", "Vrinda", sans-serif`
      while (c.measureText(text).width > 420 && (size -= 8) > 40)
      c.fillStyle = solid ? '#14100c' : color
      if (!solid) { c.shadowColor = color; c.shadowBlur = 26 }
      c.fillText(text, 256, 138)
    }
    c.restore()
  }
})

/** 24 m of four-lane asphalt. Alpha is how dry it is: puddles let the reflection through. */
const roadTexture = () => canvas(512, 1024, (c) => {
  const r = random(41)
  c.fillStyle = 'rgba(29,32,34,.86)'
  c.fillRect(0, 0, 512, 1024)
  c.globalCompositeOperation = 'destination-out'
  for (let i = 0; i < 26; i++) {
    const x = r() * 512, y = r() * 1024, a = 30 + r() * 90
    for (const oy of [-1024, 0, 1024]) {
      const g = c.createRadialGradient(0, 0, 0, 0, 0, a)
      g.addColorStop(0, 'rgba(0,0,0,.5)')
      g.addColorStop(0.7, 'rgba(0,0,0,.34)')
      g.addColorStop(1, 'rgba(0,0,0,0)')
      c.save()
      c.translate(x, y + oy)
      c.scale(0.6, 1.5)
      c.fillStyle = g
      c.fillRect(-a, -a, a * 2, a * 2)
      c.restore()
    }
  }
  c.globalCompositeOperation = 'source-over'
  for (let i = 0; i < 9000; i++) {
    c.fillStyle = `rgba(${r() > 0.5 ? '120,124,126' : '4,5,6'},${r() * 0.16})`
    c.fillRect(r() * 512, r() * 1024, 1 + r() * 2, 1 + r() * 4)
  }
  const x = (lat: number) => ((lat + HALF) / (2 * HALF)) * 512
  c.fillStyle = 'rgba(214,208,190,.82)'
  for (const lat of [-4.5, 0, 4.5]) for (const y of [0, 512]) c.fillRect(x(lat) - 2, y + 128, 4, 256)
  c.fillStyle = 'rgba(224,160,52,.85)'
  for (const lat of [-8.5, 8.5]) c.fillRect(x(lat) - 2.5, 0, 5, 1024)
})

/** Strip that follows the road between two (offset, height) edges. */
function ribbon(T: Track, a: [number, number], b: [number, number], from = 0, to = T.n, repeat = 1) {
  const pos: number[] = [], uv: number[] = [], index: number[] = []
  for (let i = from; i <= to; i++) {
    const p = at(T, i * T.step, a[0]), q = at(T, i * T.step, b[0])
    pos.push(p.x, a[1], p.z, q.x, b[1], q.z)
    const v = (i / T.n) * repeat
    uv.push(0, v, 1, v)
    const o = (i - from) * 2
    if (i < to) index.push(o, o + 1, o + 2, o + 1, o + 3, o + 2)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.setIndex(index)
  g.computeVertexNormals()
  return g
}

/** Upright panels facing the oncoming driver, one draw call for all of them. */
class Panels {
  pos: number[] = []
  uv: number[] = []
  index: number[] = []
  add(p: { x: number; z: number; tx: number; tz: number }, y: number, w: number, h: number, tile: number, flip = false) {
    const o = this.pos.length / 3
    const rx = (-p.tz * w) / 2, rz = (p.tx * w) / 2
    this.pos.push(p.x - rx, y - h / 2, p.z - rz, p.x + rx, y - h / 2, p.z + rz, p.x + rx, y + h / 2, p.z + rz, p.x - rx, y + h / 2, p.z - rz)
    const e = 0.003
    let u0 = (tile % 4) / 4 + e, u1 = u0 + 0.25 - 2 * e
    const v1 = 1 - Math.floor(tile / 4) / 4 - e, v0 = v1 - 0.25 + 2 * e
    if (flip) [u0, u1] = [u1, u0]
    this.uv.push(u0, v0, u1, v0, u1, v1, u0, v1)
    this.index.push(o, o + 1, o + 2, o, o + 2, o + 3)
  }
  geometry() {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3))
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2))
    g.setIndex(this.index)
    return g
  }
}

const facade = () => new THREE.ShaderMaterial({
  uniforms: { sodium: { value: SODIUM } },
  vertexShader: /* glsl */ `
    attribute vec4 info; // width, height, depth, seed
    varying vec2 vUv2; varying vec3 vN; varying float vSeed; varying float vTop;
    void main() {
      vN = normal; vSeed = info.w; vTop = info.y;
      vUv2 = vec2(abs(normal.x) > .5 ? position.z * info.z + 7. : position.x * info.x, position.y * info.y);
      vec4 mv = modelViewMatrix * instanceMatrix * vec4(position, 1.);
      gl_Position = projectionMatrix * mv;
    }`,
  fragmentShader: /* glsl */ `
    uniform vec3 sodium;
    varying vec2 vUv2; varying vec3 vN; varying float vSeed; varying float vTop;
    float hash(vec2 p) { p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
    void main() {
      vec3 wall = mix(vec3(.018, .022, .025), vec3(.05, .042, .035), hash(vec2(vSeed, 3.1)));
      vec3 col = wall;
      if (vN.y < .5) {
        vec2 size = vec2(2.2 + 1.4 * hash(vec2(vSeed, 7.7)), 3.3);
        vec2 g = vUv2 / size, id = floor(g), f = fract(g);
        float h = hash(id + vSeed * 17.), h2 = hash(id.yx + vSeed * 5.);
        float lit = step(.66 - .18 * hash(vec2(vSeed, 1.)), h);
        vec3 tone = h2 < .62 ? vec3(1., .66, .3) : h2 < .85 ? vec3(.72, .9, 1.) : vec3(.45, 1., .72);
        float win = step(.2, f.x) * step(f.x, .8) * step(.26, f.y) * step(f.y, .78);
        float frame = 1. - .55 * step(.47, f.x) * step(f.x, .53);
        float ledge = step(f.y, .07);
        float far = smoothstep(.25, .9, max(fwidth(g.x), fwidth(g.y)));
        vec3 near = wall + ledge * .02 + win * (lit * tone * frame * (.22 + .6 * h2) * (.7 + .5 * f.y) + vec3(.004, .007, .01));
        col = mix(near, wall + vec3(.1, .075, .045), far);
        // shops at street level
        if (vUv2.y < 3.6 && vTop > 6.) {
          float bay = floor(vUv2.x / 5.), b = hash(vec2(bay, vSeed * 3.)), x = fract(vUv2.x / 5.);
          float open = step(.45, b) * step(.06, x) * step(x, .94) * step(.3, vUv2.y) * step(vUv2.y, 2.9);
          // shelves of goods, a counter, a door frame, and an awning above
          vec2 shelf = vec2(x * 16., vUv2.y * 2.2); float item = hash(floor(shelf) + b * 91.);
          float goods = step(.28, item) * step(.12, fract(shelf.x)) * step(fract(shelf.y), .35 + .5 * item) * step(.9, vUv2.y) * step(vUv2.y, 2.5);
          open *= (1. - .72 * goods * smoothstep(.9, .2, fwidth(shelf.x))) * (1. - .8 * step(vUv2.y, .9) * step(.3, x)) * (1. - .85 * step(abs(x - .3), .012));
          vec3 shop = b < .7 ? vec3(1., .74, .42) : b < .86 ? vec3(.8, .95, 1.) : vec3(1., .42, .3);
          float shutter = .02 * step(.5, fract(vUv2.y * 5.));
          col = wall + shutter + open * shop * (.22 + .5 * vUv2.y / 3.);
          if (vUv2.y > 2.95 && b > .45) col = mix(vec3(.16, .03, .02), vec3(.02, .09, .07), step(.72, b)) * (.5 + .5 * step(.5, fract(x * 7.)));
        }
        col += sodium * .06 * exp(-vUv2.y / 7.);
      }
      gl_FragColor = vec4(col, 1.);
    }`,
})

export interface Lamp { x: number; y: number; z: number; color: THREE.Color; s: number }
export interface City { update(time: number): void; showcase: number; road: Reflector; lamps: Lamp[] }

export function buildCity(scene: THREE.Scene, T: Track): City {
  const r = random(20261)
  const world = new THREE.Group()
  const only = new THREE.Group() // flat on the ground, no reflection
  const add = (o: THREE.Object3D, to: THREE.Group = world) => { o.frustumCulled = false; to.add(o); return o }
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0), V = new THREE.Vector3(), S = new THREE.Vector3()
  const turn = (p: { tx: number; tz: number }) => q.setFromAxisAngle(UP, Math.atan2(p.tx, p.tz))
  const rail: [number, number] = [Math.round(T.n * 0.5), Math.round(T.n * 0.68)]
  const underRail = (s: number) => { const i = mod(s, T.length) / T.step; return i > rail[0] - 4 && i < rail[1] + 4 }

  // ground, with the road cut out
  const edge = (lat: number) => Array.from({ length: Math.floor(T.n / 2) }, (_, i) => { const p = at(T, i * 2 * T.step, lat); return new THREE.Vector2(p.x, -p.z) })
  const [left, right] = [edge(-HALF - 0.2), edge(HALF + 0.2)]
  const leftIsOuter = Math.abs(THREE.ShapeUtils.area(left)) > Math.abs(THREE.ShapeUtils.area(right))
  const outer = new THREE.Shape([[-1500, -1500], [1500, -1500], [1500, 1500], [-1500, 1500]].map(([x, y]) => new THREE.Vector2(x, y)))
  outer.holes.push(new THREE.Path(leftIsOuter ? left : right))
  const ground = new THREE.ShapeGeometry([outer, new THREE.Shape(leftIsOuter ? right : left)]).rotateX(-Math.PI / 2)
  add(new THREE.Mesh(ground, new THREE.MeshBasicMaterial({ color: 0x0b0d0e })), only)

  // road, pavements, barriers
  const roadMap = roadTexture()
  roadMap.wrapT = THREE.RepeatWrapping
  const road = new Reflector(
    // Reflector mirrors about its own +z, so lay the geometry flat and stand the mesh up
    ribbon(T, [-HALF - 0.2, 0], [HALF + 0.2, 0], 0, T.n, Math.round(T.length / 24)).rotateX(Math.PI / 2),
    { shader: roadShader(roadMap), textureWidth: 512, textureHeight: 288, multisample: 0, clipBias: 0.002 },
  )
  road.rotation.x = -Math.PI / 2
  add(road, only)
  const grain = canvas(256, 256, (c) => {
    const g = random(97)
    c.fillStyle = '#999'
    c.fillRect(0, 0, 256, 256)
    for (let i = 0; i < 5200; i++) {
      c.fillStyle = `rgba(${g() > 0.5 ? '255,255,255' : '0,0,0'},${g() * 0.16})`
      const a = 1 + g() * g() * 22
      c.fillRect(g() * 256, g() * 256, a, 1 + g() * 5)
    }
  })
  grain.colorSpace = THREE.NoColorSpace
  grain.wrapS = grain.wrapT = THREE.RepeatWrapping
  grain.repeat.set(1, T.length / 4)
  const concrete = new THREE.MeshStandardMaterial({ color: 0x4a4a46, map: grain, bumpMap: grain, bumpScale: 2, roughnessMap: grain, roughness: 1, side: THREE.DoubleSide, envMapIntensity: 0.5 })
  const pavement = new THREE.MeshStandardMaterial({ color: 0x34373a, bumpMap: grain, bumpScale: 3, roughnessMap: grain, roughness: 0.9, envMapIntensity: 0.35 })
  const stripe = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.75, 0.34, 0.06), side: THREE.DoubleSide })
  for (const s of [-1, 1]) {
    add(new THREE.Mesh(ribbon(T, [s < 0 ? -HALF - 8 : HALF + 0.6, 0.03], [s < 0 ? -HALF - 0.6 : HALF + 8, 0.03]), pavement), only)
    add(new THREE.Mesh(mergeGeometries([ribbon(T, [s * (HALF + 0.2), 0], [s * (HALF + 0.32), 0.8]), ribbon(T, [s * (HALF + 0.32), 0.8], [s * (HALF + 0.6), 0.8])]), concrete))
    add(new THREE.Mesh(ribbon(T, [s * (HALF + 0.26), 0.52], [s * (HALF + 0.27), 0.6]), stripe))
  }

  // buildings, with their signs on the street side
  const panels = new Panels()
  const boxes: { m: THREE.Matrix4; info: number[] }[] = []
  const clear = (x: number, z: number, d: number) => {
    for (let i = 0; i < T.n; i += 4) if (Math.hypot(T.x[i] - x, T.z[i] - z) < d) return false
    return true
  }
  for (const row of [0, 1]) for (const side of [-1, 1]) {
    for (let s = 6; s < T.length - 8;) {
      const w = 11 + r() * 11, d = 12 + r() * 9
      const h = row ? 26 + r() * 52 : 9 + r() * r() * 34
      const front = HALF + 8 + (row ? 24 + r() * 16 : 0)
      const p = at(T, s + w / 2, side * (front + d / 2))
      const ok = [-1, 1].every((a) => [0, 1].every((b) => {
        const c = at(T, s + w / 2, side * (front + b * d))
        return clear(c.x + (c.tx * a * w) / 2, c.z + (c.tz * a * w) / 2, HALF + 5)
      }))
      if (ok) {
        m.compose(V.set(p.x, 0, p.z), turn(p), S.set(d, h, w))
        boxes.push({ m: m.clone(), info: [d, h, w, Math.floor(r() * 900) / 10] })
        if (!row && r() < 0.72) {
          let y = 5.4 + r() * 1.2
          for (let k = 0; k < 3 && y < h - 1.5; k++) {
            const sw = 3.4 + r() * 2.6
            panels.add(at(T, s + w * r(), side * (HALF + 8.2 - sw / 2)), y, sw, sw / 2, Math.floor(r() * 14))
            if (r() < 0.4) break
            y += sw / 2 + 0.9 + r()
          }
        }
        if (!row && h > 16 && r() < 0.3) panels.add(at(T, s, side * (front + 6)), h + 3.4, 11, 5.5, Math.floor(r() * 14))
      }
      s += w + (row ? 8 + r() * 14 : r() < 0.2 ? 6 : 0.6)
    }
  }
  const unit = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0)
  const blocks = new THREE.InstancedMesh(unit, facade(), boxes.length)
  unit.setAttribute('info', new THREE.InstancedBufferAttribute(new Float32Array(boxes.flatMap((b) => b.info)), 4))
  boxes.forEach((b, i) => blocks.setMatrixAt(i, b.m))
  add(blocks)

  // arrows on the outside of every real bend
  for (let i = 0; i < T.n; i += 7) {
    if (Math.abs(T.k[i]) < 1 / 105) continue
    const side = Math.sign(T.k[i])
    panels.add(at(T, i * T.step, side * (HALF + 1.6)), 1.75, 2.5, 1.2, CHEVRON, side < 0)
  }
  // start gantry
  const line = at(T, 0)
  panels.add(at(T, -0.5), 7.2, 5.2, 2.6, START)
  const steel = new THREE.MeshStandardMaterial({ color: 0x4a4d50, roughness: 0.6, metalness: 0.5 })
  const gantry = new THREE.Mesh(mergeGeometries([
    new THREE.BoxGeometry(0.4, 8.4, 0.4).translate(-HALF - 1, 4.2, 0), new THREE.BoxGeometry(0.4, 8.4, 0.4).translate(HALF + 1, 4.2, 0),
    new THREE.BoxGeometry(HALF * 2 + 2, 0.35, 0.35).translate(0, 8.3, 0), new THREE.BoxGeometry(HALF * 2 + 2, 0.35, 0.35).translate(0, 6, 0),
  ]), steel)
  gantry.position.set(line.x, 0, line.z)
  gantry.quaternion.copy(turn(line))
  add(gantry)
  const checker = canvas(512, 64, (c) => {
    for (let x = 0; x < 24; x++) for (let y = 0; y < 3; y++) { c.fillStyle = (x + y) % 2 ? '#e8e4d8' : '#0c0d0e'; c.fillRect((x * 512) / 24, (y * 64) / 3, 512 / 24, 64 / 3) }
  })
  const finish = new THREE.Mesh(new THREE.PlaneGeometry(HALF * 2, 2.25).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: checker, color: 0x8a8a8a, transparent: true, opacity: 0.85, depthWrite: false }))
  finish.position.set(line.x, 0.02, line.z)
  finish.quaternion.copy(gantry.quaternion)
  finish.renderOrder = 2
  add(finish, only)

  const signs = new THREE.MeshBasicMaterial({ map: signAtlas(), color: new THREE.Color(1.5, 1.5, 1.5) })
  add(new THREE.Mesh(panels.geometry(), signs))

  // lamps: sodium on the open street, cold white under the railway
  const glow = glowTexture()
  const spots: { s: number; side: number; cold: boolean }[] = []
  for (let s = 14, i = 0; s < T.length - 10; s += 31, i++) spots.push({ s, side: i % 2 ? 1 : -1, cold: underRail(s) })
  const post = mergeGeometries([
    new THREE.CylinderGeometry(0.07, 0.12, 8, 8).translate(0, 4, 0), new THREE.BoxGeometry(2.7, 0.09, 0.09).translate(1.3, 7.95, 0),
  ])
  const warm = spots.filter((l) => !l.cold)
  const posts = new THREE.InstancedMesh(post, steel, warm.length)
  const heads = new THREE.InstancedMesh(new THREE.BoxGeometry(0.85, 0.1, 0.32), new THREE.MeshBasicMaterial(), spots.length)
  const pools = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ map: glow, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }), spots.length,
  )
  const lamps: Lamp[] = []
  const halo: number[] = [], haloColor: number[] = []
  warm.forEach((l, i) => {
    const p = at(T, l.s, l.side * (HALF + 0.9))
    // the arm points along local +x, which is the driver's left
    posts.setMatrixAt(i, m.compose(V.set(p.x, 0, p.z), q.setFromAxisAngle(UP, Math.atan2(p.tx, p.tz) + (l.side > 0 ? 0 : Math.PI)), S.set(1, 1, 1)))
  })
  spots.forEach((l, i) => {
    const p = at(T, l.s, l.cold ? 0 : l.side * (HALF - 1.6)), y = l.cold ? 8.65 : 7.88
    const c = l.cold ? new THREE.Color(0.7, 0.95, 1) : SODIUM
    heads.setMatrixAt(i, m.compose(V.set(p.x, y, p.z), turn(p), S.set(l.cold ? 3 : 1, 1, 1)))
    heads.setColorAt(i, c.clone().multiplyScalar(4))
    pools.setMatrixAt(i, m.compose(V.set(p.x, 0.04, p.z), turn(p), S.set(24, 1, 28)))
    pools.setColorAt(i, c.clone().multiplyScalar(l.cold ? 0.12 : 0.24))
    halo.push(p.x, y, p.z)
    lamps.push({ x: p.x, y, z: p.z, color: c.clone().multiplyScalar(l.cold ? 0.6 : 1), s: l.s })
    haloColor.push(c.r * 0.5, c.g * 0.5, c.b * 0.5)
  })
  pools.renderOrder = 2
  add(posts)
  add(heads)
  add(pools, only)
  const points = (pos: number[], color: number[], size: number) => {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    g.setAttribute('color', new THREE.Float32BufferAttribute(color, 3))
    return new THREE.Points(g, new THREE.PointsMaterial({ size, map: glow, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }))
  }
  add(points(halo, haloColor, 5.5))

  // festival lights strung across two stretches of street
  const showcase = T.length * 0.115
  const bulbs: number[] = [], bulbColor: number[] = []
  const hues: RGB3[] = [[2.6, 1.5, 0.5], [2.6, 0.4, 0.25], [0.4, 2.2, 0.8], [0.5, 1.1, 2.8]]
  for (const [a, b] of [[showcase - 70, showcase + 170], [T.length * 0.8, T.length * 0.8 + 220]]) {
    for (let s = a, n = 0; s < b; s += 11, n++) {
      for (let i = 0; i <= 30; i++) {
        const u = i / 15 - 1, p = at(T, s + (n % 2 ? 4 : -4) * u, u * (HALF + 7))
        bulbs.push(p.x, 6.2 + 1.9 * u * u, p.z)
        bulbColor.push(...(n % 3 ? hues[0] : hues[1 + (i % 3)]))
      }
    }
  }
  add(points(bulbs, bulbColor, 0.75))

  // elevated railway over the back of the lap, and its train
  const deck = [[-4, 9, 4, 9], [-4, 9, -4.4, 10.6], [4, 9, 4.4, 10.6]].map(([a, ya, b, yb]) => ribbon(T, [a, ya], [b, yb], rail[0], rail[1]))
  add(new THREE.Mesh(mergeGeometries(deck), concrete))
  const frames: THREE.Matrix4[] = []
  for (let i = rail[0]; i <= rail[1]; i += 15) {
    const p = at(T, i * T.step)
    frames.push(new THREE.Matrix4().compose(V.set(p.x, 0, p.z), turn(p), S.set(1, 1, 1)))
  }
  const frame = mergeGeometries([
    new THREE.BoxGeometry(1.1, 9, 1.4).translate(-HALF - 1.5, 4.5, 0), new THREE.BoxGeometry(1.1, 9, 1.4).translate(HALF + 1.5, 4.5, 0), new THREE.BoxGeometry(HALF * 2 + 4.1, 1, 1.4).translate(0, 8.95, 0),
  ])
  const portals = new THREE.InstancedMesh(frame, concrete, frames.length)
  frames.forEach((f, i) => portals.setMatrixAt(i, f))
  add(portals)
  const coachMap = canvas(256, 64, (c) => {
    c.fillStyle = '#20262a'
    c.fillRect(0, 0, 256, 64)
    c.fillStyle = '#ffe2a8'
    for (let i = 0; i < 7; i++) c.fillRect(10 + i * 35, 14, 26, 22)
    c.fillStyle = '#0c8a5a'
    c.fillRect(0, 46, 256, 7)
  })
  const coaches = Array.from({ length: 5 }, () => {
    const c = new THREE.Mesh(new THREE.BoxGeometry(13.4, 3, 2.9), new THREE.MeshBasicMaterial({ map: coachMap }))
    scene.add(c)
    return c
  })

  only.traverse((o) => o.layers.set(1))
  scene.add(world, only)

  const span = (rail[1] - rail[0]) * T.step - 90
  return {
    showcase,
    road,
    lamps,
    update(time) {
      const head = (time * 17) % (span * 1.6)
      coaches.forEach((c, i) => {
        const d = head - i * 14
        c.visible = d > 8 && d < span + 60
        const p = at(T, rail[0] * T.step + d)
        c.position.set(p.x, 11.6, p.z)
        c.rotation.y = Math.atan2(p.tx, p.tz) + Math.PI / 2
      })
    },
  }
}
type RGB3 = [number, number, number]

/** Lights for the paint to reflect. */
export function buildEnvironment(renderer: THREE.WebGLRenderer) {
  const s = new THREE.Scene()
  s.background = new THREE.Color(0x05090c)
  const strip = (x: number, y: number, z: number, w: number, h: number, d: number, c: number[], k: number) => {
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ color: new THREE.Color(c[0] * k, c[1] * k, c[2] * k) }))
    b.position.set(x, y, z)
    s.add(b)
  }
  for (const z of [-9, -3, 3, 9]) {
    strip(-5, 7, z, 1.4, 0.2, 2.6, [1, 0.55, 0.2], 16)
    strip(5, 7, z, 1.4, 0.2, 2.6, [1, 0.6, 0.28], 12)
  }
  strip(-12, 2, 0, 0.3, 2.5, 22, [1, 0.5, 0.22], 1.1)
  strip(12, 2, 0, 0.3, 2.5, 22, [0.35, 0.75, 1], 1)
  strip(0, -3, 0, 40, 0.2, 40, [0.1, 0.09, 0.08], 0.4)
  const gen = new THREE.PMREMGenerator(renderer)
  const map = gen.fromScene(s, 0.02).texture
  gen.dispose()
  return map
}
