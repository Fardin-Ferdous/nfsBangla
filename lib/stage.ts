import * as THREE from 'three'
import { DRINKS, type PieceKind } from './drinks'
import { clamp, damp, lerp, rig, smooth } from './rig'
import { makePiece } from './pieces'

const BOTTOM = -2.42, TOP = 2.42
const CAN_H = TOP - BOTTOM
const LABEL_Y0 = -2.16, LABEL_Y1 = 2.2

const v2 = (x: number, y: number) => new THREE.Vector2(x, y)

function labelGeometry() {
  const pts: THREE.Vector2[] = [v2(0.95, LABEL_Y0), v2(0.985, -2.09), v2(1, -2.0)]
  for (let i = 1; i <= 10; i++) pts.push(v2(1, lerp(-2.0, 1.72, i / 10)))
  // shoulder: an easy S from the wall into the neck
  for (let i = 1; i <= 14; i++) { const t = i / 14; pts.push(v2(lerp(1, 0.835, t * t * (3 - 2 * t)), lerp(1.72, LABEL_Y1, t))) }
  const g = new THREE.LatheGeometry(pts, 96, -Math.PI, Math.PI * 2)
  const p = g.attributes.position, uv = g.attributes.uv
  for (let i = 0; i < p.count; i++) uv.setY(i, (p.getY(i) - LABEL_Y0) / (LABEL_Y1 - LABEL_Y0))
  return g
}

function metalGeometry() {
  const lid = new THREE.LatheGeometry(
    [v2(0.835, LABEL_Y1), v2(0.83, 2.29), v2(0.865, 2.33), v2(0.875, 2.38), v2(0.86, TOP), v2(0.83, TOP), v2(0.81, 2.37), v2(0.79, 2.24), v2(0.74, 2.23), v2(0.71, 2.3), v2(0, 2.3)], 72)
  const base = new THREE.LatheGeometry(
    [v2(0, -2.2), v2(0.5, -2.26), v2(0.7, -2.38), v2(0.76, BOTTOM), v2(0.81, -2.4), v2(0.9, -2.26), v2(0.95, LABEL_Y0)], 72)
  return { lid, base }
}

function tabGeometry() {
  const s = new THREE.Shape()
  s.absellipse(0, 0, 0.2, 0.34, 0, Math.PI * 2, false, 0)
  const hole = new THREE.Path()
  hole.absellipse(0, -0.13, 0.105, 0.12, 0, Math.PI * 2, true, 0)
  s.holes.push(hole)
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.035, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.015, bevelSegments: 2, curveSegments: 24 })
  g.rotateX(-Math.PI / 2)
  g.translate(0, 2.33, 0.14)
  return g
}

/** Softbox strips. The photos already carry their own shading, so this only adds moving reflections. */
function studio(renderer: THREE.WebGLRenderer) {
  const s = new THREE.Scene()
  s.background = new THREE.Color(0.16, 0.17, 0.18)
  const box = (x: number, y: number, z: number, w: number, h: number, i: number) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(i, i, i), side: THREE.DoubleSide }))
    m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m)
  }
  box(-6, 1, 2.5, 1.6, 9, 7); box(6, 0, 1.5, 1, 9, 9); box(0, 7, 1, 8, 4, 4); box(2.5, 1, 7, 0.5, 6, 2.2); box(-5, 0, -5, 3, 9, 5); box(5, 0, -5, 3, 9, 5)
  const pm = new THREE.PMREMGenerator(renderer)
  const t = pm.fromScene(s, 0.02).texture
  pm.dispose()
  return t
}

/** Condensation as a wrapping normal map: beads of mixed sizes plus a few that ran down. */
function dropletNormals(w: number, h: number) {
  const height = new Float32Array(w * h)
  let seed = 7
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 }
  const bead = (cx: number, cy: number, r: number, sag: number) => {
    const R = Math.ceil(r * (1 + sag))
    for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x++) {
      const yy = cy + y
      if (yy < 0 || yy >= h) continue
      const d = (x * x + (y > 0 ? (y * y) / (1 + sag) ** 2 : y * y)) / (r * r)
      if (d >= 1) continue
      const i = (yy | 0) * w + ((((cx + x) | 0) % w) + w) % w
      height[i] = Math.max(height[i], Math.sqrt(1 - d) * r * 0.62)
    }
  }
  for (let i = 0; i < 5200; i++) bead(rnd() * w, rnd() * h, 0.9 + rnd() * 1.6, 0)
  for (let i = 0; i < 900; i++) bead(rnd() * w, rnd() * h, 2.4 + rnd() * 3, 0.15)
  for (let i = 0; i < 130; i++) bead(rnd() * w, rnd() * h, 5 + rnd() * 4.5, 0.4)
  for (let i = 0; i < 16; i++) { const x = rnd() * w, y0 = rnd() * h * 0.6, len = 40 + rnd() * 160; for (let y = 0; y < len; y += 5 + rnd() * 9) bead(x + Math.sin(y * 0.1) * 2, y0 + y, 1.5 + rnd() * 2, 0.3); bead(x, y0 + len, 7, 0.6) }
  const data = new Uint8Array(w * h * 4)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const at = (a: number, b: number) => height[clamp(b, 0, h - 1) * w + ((a + w) % w)]
    const dx = at(x - 1, y) - at(x + 1, y), dy = at(x, y + 1) - at(x, y - 1)
    const l = 1 / Math.hypot(dx, dy, 1.4), i = ((h - 1 - y) * w + x) * 4
    data[i] = (dx * l * 0.5 + 0.5) * 255; data[i + 1] = (dy * l * 0.5 + 0.5) * 255; data[i + 2] = (1.4 * l * 0.5 + 0.5) * 255; data[i + 3] = 255
  }
  const t = new THREE.DataTexture(data, w, h)
  t.wrapS = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true
  return t
}

type Can = { group: THREE.Group; spin: THREE.Group; label: THREE.MeshPhysicalMaterial }
type Kit = { group: THREE.Group; meshes: { mesh: THREE.InstancedMesh; seeds: number[][] }[]; vis: number }

export async function createStage(canvas: HTMLCanvasElement, onProgress: (p: number) => void) {
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance' })
  renderer.toneMapping = THREE.NeutralToneMapping
  const scene = new THREE.Scene()
  scene.environment = studio(renderer)
  const FOV = 24, DIST = 16
  const camera = new THREE.PerspectiveCamera(FOV, 1, 1, 60)
  camera.position.z = DIST
  const viewH = 2 * DIST * Math.tan((FOV * Math.PI) / 360)

  scene.add(new THREE.AmbientLight(0xffffff, 1.75))
  const key = new THREE.DirectionalLight(0xfff6e8, 1.7); key.position.set(-3, 4, 7); scene.add(key)
  const rim = new THREE.DirectionalLight(0xffffff, 1.6); rim.position.set(6, 2, -5); scene.add(rim)
  const rim2 = rim.clone(); rim2.position.set(-6, 1, -5); scene.add(rim2)

  const drops = dropletNormals(1024, 704)
  const gLabel = labelGeometry(), gMetal = metalGeometry(), gTab = tabGeometry()
  const loader = new THREE.TextureLoader()
  let loaded = 0
  const cans: Can[] = await Promise.all(DRINKS.map(async (d) => {
    const map = await loader.loadAsync(`/cans/${d.id}-label.webp`)
    onProgress(++loaded / (DRINKS.length + 1))
    map.colorSpace = THREE.SRGBColorSpace
    map.wrapS = THREE.RepeatWrapping
    map.anisotropy = 8
    const label = new THREE.MeshPhysicalMaterial({ map, metalness: 0, roughness: 0.5, specularIntensity: 0.4, clearcoat: 0.55, clearcoatRoughness: 0.14, envMapIntensity: 0.2, normalMap: drops, normalScale: new THREE.Vector2(0, 0), clearcoatNormalMap: drops, clearcoatNormalScale: new THREE.Vector2(0, 0) })
    const metal = new THREE.MeshStandardMaterial({ color: d.metal, metalness: 1, roughness: 0.3, envMapIntensity: 0.42, side: THREE.DoubleSide })
    const tab = new THREE.MeshStandardMaterial({ color: d.tab, metalness: 0.7, roughness: 0.32 })
    const spin = new THREE.Group()
    spin.add(new THREE.Mesh(gLabel, label), new THREE.Mesh(gMetal.lid, metal), new THREE.Mesh(gMetal.base, metal), new THREE.Mesh(gTab, tab))
    const group = new THREE.Group()
    group.add(spin)
    scene.add(group)
    return { group, spin, label }
  }))

  /* flavour pieces */
  const kits = new Map<number, Kit>()
  const cache = new Map<PieceKind, ReturnType<typeof makePiece>>()
  const piece = (k: PieceKind) => { if (!cache.has(k)) cache.set(k, makePiece(k)); return cache.get(k)! }
  const build = (kinds: PieceKind[], total: number, salt: number): Kit => {
    const group = new THREE.Group()
    const meshes = kinds.map((k, j) => {
      const { geometry, material } = piece(k)
      const n = Math.ceil(total / kinds.length)
      const mesh = new THREE.InstancedMesh(geometry, material, n)
      mesh.frustumCulled = false
      group.add(mesh)
      const seeds = Array.from({ length: n }, (_, i) => Array.from({ length: 7 }, (_, q) => { const r = Math.sin((i * 7 + q + 1) * 91.17 + (j + 1) * 47.3 + salt * 13.7) * 43758.5; return r - Math.floor(r) }))
      return { mesh, seeds }
    })
    scene.add(group)
    return { group, meshes, vis: 0 }
  }
  const total = () => (rig.mobile ? 14 : 26)
  const kit = (i: number) => { if (!kits.has(i)) kits.set(i, build(DRINKS[i].pieces, total(), i)); return kits.get(i)! }
  const ice = build(['ice'], 16, 99)

  /* spray */
  const SPRAY = 520
  const sprayPos = new Float32Array(SPRAY * 3), sprayVel = new Float32Array(SPRAY * 3)
  const sprayGeo = new THREE.BufferGeometry()
  sprayGeo.setAttribute('position', new THREE.BufferAttribute(sprayPos, 3))
  const dot = document.createElement('canvas'); dot.width = dot.height = 64
  { const c = dot.getContext('2d')!; const g = c.createRadialGradient(26, 24, 2, 32, 32, 30); g.addColorStop(0, '#fff'); g.addColorStop(0.35, 'rgba(255,255,255,.75)'); g.addColorStop(0.9, 'rgba(255,255,255,.55)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.beginPath(); c.arc(32, 32, 30, 0, 7); c.fill() }
  const sprayMat = new THREE.PointsMaterial({ map: new THREE.CanvasTexture(dot), size: 0.27, transparent: true, depthWrite: false })
  const spray = new THREE.Points(sprayGeo, sprayMat)
  spray.frustumCulled = false; spray.visible = false
  scene.add(spray)
  let lastBurst = rig.burstAt

  /* switching */
  let active = 0, prev = -1, side = 1, swapT = 1
  const setDrink = (i: number, dir: number, instant = false) => {
    if (i === active && !instant) return
    prev = instant ? -1 : active; active = i; side = dir; swapT = instant || rig.still ? 1 : 0
    kit(i)
  }

  const cur = { ...rig.pose }
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), pos = new THREE.Vector3(), scl = new THREE.Vector3()
  let wind = 0, sized = ''

  const resize = () => {
    const key = `${rig.vw}x${rig.vh}`
    if (key === sized) return
    sized = key
    renderer.setPixelRatio(Math.min(devicePixelRatio, rig.mobile ? 1.6 : 2))
    renderer.setSize(rig.vw, rig.vh, false)
    camera.aspect = rig.vw / rig.vh
    camera.updateProjectionMatrix()
  }

  const layKit = (k: Kit, want: number, t: number, dt: number, cx: number, cy: number, unit: number) => {
    k.vis = damp(k.vis, want, want > k.vis ? 5 : 11, dt)
    k.group.visible = k.vis > 0.01
    if (!k.group.visible) return
    const halfW = (viewH * rig.vw) / rig.vh / 2
    k.meshes.forEach(({ mesh, seeds }) => {
      seeds.forEach((s, i) => {
        // resting: a loose ring round the can. storm: an orbit pushed along by scroll speed.
        const a0 = s[0] * Math.PI * 2
        const ring = (1.35 + s[1] * 1.7) * unit
        const sx = Math.cos(a0), hx = cx + (Math.abs(sx) < 0.05 ? 1 : Math.sign(sx)) * Math.max(Math.abs(sx) * ring * (rig.mobile ? 0.95 : 1.3), 1.45 * unit), hy = cy + (s[2] - 0.5) * 4.6 * unit + Math.sin(t * (0.5 + s[3]) + a0) * 0.09
        const hz = Math.sin(a0) * 1.6 * unit
        const a = a0 + wind * (0.35 + s[3] * 0.5)
        const rad = lerp(1.7 * unit, Math.max(halfW * 0.95, 2.4 * unit), s[1])
        const oy = ((((s[2] + wind * 0.05 * (0.5 + s[4])) % 1) + 1) % 1 - 0.5) * viewH * 1.15
        pos.set(lerp(hx, cx + Math.cos(a) * rad, rig.taste), lerp(hy, oy, rig.taste), lerp(hz, Math.sin(a) * 2.6, rig.taste))
        const hidden = i % 2 && rig.taste < 0.02 ? 0 : i % 2 ? rig.taste : 1
        const size = (0.2 + s[5] * 0.2) * unit * k.vis * hidden * (rig.mobile ? 0.85 : 1)
        e.set(t * (0.2 + s[4] * 0.5) + s[6] * 6 + wind * 0.4, t * (0.15 + s[3] * 0.4) + s[5] * 6, s[2] * 6)
        m.compose(pos, q.setFromEuler(e), scl.setScalar(Math.max(size, 1e-4)))
        mesh.setMatrixAt(i, m)
      })
      mesh.instanceMatrix.needsUpdate = true
    })
  }

  const frame = (t: number, dt: number) => {
    resize()
    const on = rig.land < 0.999
    canvas.style.visibility = on ? 'visible' : 'hidden'
    if (!on) return
    const P = rig.pose, k = rig.land > 0 ? 18 : 8
    for (const p of ['x', 'y', 's', 'rx', 'ry', 'rz'] as const) cur[p] = rig.still ? P[p] : damp(cur[p], P[p], k, dt)
    swapT = Math.min(1, swapT + dt / 0.95)
    const W = (viewH * rig.vw) / rig.vh
    const free = (1 - rig.land)
    const shake = rig.charge * rig.charge
    const since = t - rig.burstAt
    const kick = since < 1.6 ? Math.sin(clamp(since / 1.6) * Math.PI) : 0
    const unit = (cur.s * viewH) / CAN_H
    const cx = cur.x * W, cy = cur.y * viewH

    cans.forEach((c, i) => {
      const isNew = i === active, isOld = i === prev && swapT < 1
      c.group.visible = isNew || isOld
      if (!c.group.visible) return
      // the old can is flicked down and away, the new one swings up from the other side
      const off = isNew ? 1 - (1 - (1 - clamp((swapT - 0.16) / 0.84)) ** 4) : clamp(swapT / 0.55) ** 2.4
      const s = isNew ? side : -side
      const bob = rig.still ? 0 : Math.sin(t * 1.1) * 0.05 * free
      c.group.position.set(cx + s * off * W * 0.2 + Math.sin(t * 61) * 0.05 * shake, cy - off * viewH * 1.05 + bob + Math.cos(t * 53) * 0.12 * shake + kick * 0.5, off * 1.5)
      c.group.scale.setScalar(unit)
      c.group.rotation.set(cur.rx + rig.py * 0.07 * free + off * 0.4, 0, cur.rz - s * off * 0.95 + Math.sin(t * 47) * 0.13 * shake)
      c.spin.rotation.y = cur.ry + rig.px * 0.24 * free * (1 - rig.back * 0.7) + (rig.still ? 0 : Math.sin(t * 0.55) * 0.16 * free) + s * off * 3 + clamp(rig.vel * 0.00022, -0.5, 0.5) * free + smooth(0, 1.5, since) * (since < 1.6 ? Math.PI * 2 : 0)
      const n = rig.cold * 1.15
      c.label.normalScale.set(n * 0.8, n * 0.8)
      c.label.clearcoatNormalScale.set(n, n)
      c.label.roughness = lerp(0.5, 0.3, rig.cold)
      c.label.envMapIntensity = lerp(0.2, 0.5, rig.cold)
    })

    const gust = 1 + Math.min(7, Math.abs(rig.vel) / 380)
    wind += dt * gust * 0.55 * (rig.still ? 0 : 1)
    const show = Math.max(rig.hero, rig.taste)
    if (prev >= 0 && kits.has(prev)) layKit(kits.get(prev)!, 0, t, dt, cx, cy, unit)
    layKit(kit(active), swapT > 0.45 ? show : 0, t, dt, cx, cy, unit)
    kits.forEach((kk, i) => { if (i !== active && i !== prev) { kk.vis = 0; kk.group.visible = false } })

    // ice falls past the can in the cold room
    ice.group.visible = rig.cold > 0.01
    if (ice.group.visible) {
      const { mesh, seeds } = ice.meshes[0]
      seeds.forEach((s, i) => {
        const y = ((((s[1] - t * (0.03 + s[2] * 0.04) - rig.coldP * (0.5 + s[2])) % 1) + 1) % 1 - 0.5) * viewH * 1.3
        const x = (s[0] - 0.5) * W * 1.05
        pos.set(x, y, Math.abs(x) < unit * 1.6 ? -2.4 : lerp(-3, 1.5, s[3]))
        e.set(t * s[4] + s[5] * 6, t * 0.4 * s[5], s[6] * 6)
        m.compose(pos, q.setFromEuler(e), scl.setScalar((0.28 + s[4] * 0.42) * rig.cold * (rig.mobile ? 0.7 : 1)))
        mesh.setMatrixAt(i, m)
      })
      mesh.instanceMatrix.needsUpdate = true
    }

    if (rig.burstAt !== lastBurst) {
      lastBurst = rig.burstAt
      sprayMat.color.set(DRINKS[active].liquid).lerp(new THREE.Color('#fff'), 0.35)
      for (let i = 0; i < SPRAY; i++) {
        sprayPos.set([cx + (Math.random() - 0.5) * 0.3, cy + 2.4 * unit, 0.2], i * 3)
        const a = Math.random() * Math.PI * 2, r = Math.random() ** 0.6
        sprayVel.set([Math.cos(a) * r * 3.4, 4.5 + Math.random() * 6.5, Math.sin(a) * r * 2.6 + 1], i * 3)
      }
    }
    spray.visible = since < 2.4
    if (spray.visible) {
      for (let i = 0; i < SPRAY; i++) {
        sprayVel[i * 3 + 1] -= 11 * dt
        for (let a = 0; a < 3; a++) sprayPos[i * 3 + a] += sprayVel[i * 3 + a] * dt
      }
      sprayGeo.attributes.position.needsUpdate = true
      sprayMat.opacity = 1 - smooth(1.5, 2.4, since)
    }
    renderer.render(scene, camera)
  }

  // Upload everything while the loader is still up, so the first flavour change doesn't hitch.
  cans.forEach((c) => { renderer.initTexture(c.label.map!); c.group.visible = true })
  DRINKS.forEach((_, i) => { kit(i).group.visible = true })
  resize()
  await renderer.compileAsync(scene, camera)
  onProgress(1)

  return { setDrink, frame, dispose: () => { renderer.dispose() } }
}
export type Stage = Awaited<ReturnType<typeof createStage>>
