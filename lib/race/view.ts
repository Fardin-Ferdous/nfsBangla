import * as THREE from 'three'
import { buildCity, buildEnvironment, glowTexture, type City } from './city'
import { blueMat, makeCar, redMat, type Car, type Model } from './models'
import { LiveReflection } from './finish'
import { makeRain, Particles } from './particles'
import { People } from './people'
import { Post } from './post'
import type { Npc, Sim } from './sim'
import { Sky } from './sky'
import { at, buildTrack, clamp, gap, wrapAngle } from './track'

export type Quality = 'low' | 'medium' | 'high'
/** scale is the starting share of full resolution; it then follows the frame rate between min and scale */
const LEVELS = {
  low: { scale: 0.62, min: 0.42, samples: 0, reflect: 0.4, fogSteps: 0, beam: 0, lamps: 4, taps: 4, sky: 512, rain: 350, live: 0, beads: 150 },
  medium: { scale: 0.75, min: 0.45, samples: 0, reflect: 0.4, fogSteps: 3, beam: 4, lamps: 5, taps: 5, sky: 768, rain: 600, live: 64, beads: 260 },
  high: { scale: 1, min: 0.6, samples: 2, reflect: 0.6, fogSteps: 7, beam: 8, lamps: 7, taps: 8, sky: 1024, rain: 1000, live: 128, beads: 900 },
}

export const PAINTS = [
  { name: 'Marigold', color: '#e08a00', glow: '#ff9d2e' }, { name: 'Brick', color: '#a3140c', glow: '#ff3a22' },
  { name: 'Pond', color: '#046a5c', glow: '#1ff0c0' }, { name: 'Kingfisher', color: '#0a3f9c', glow: '#3f8cff' },
  { name: 'Bone', color: '#cfc8b4', glow: '#fff0c8' }, { name: 'Ink', color: '#0b0d10', glow: '#ff5a2a' },
]
const RIVAL_PAINT: [Model, string, string][] = [['baaz', '#7a0d1c', '#ff3448'], ['shalik', '#c9c2ae', '#fff0c8'], ['shalik', '#0c5a3a', '#25f08a']]
const TRAFFIC: [Model, string[]][] = [['sedan', ['#6e7276', '#1d2a3a', '#8b8574', '#4a1512']], ['cng', ['#0d6b32', '#0d6b32', '#11703a', '#0d6b32']], ['van', ['#9a9a92', '#5d6f78', '#a08a4a', '#7c7f80']]]

const texture = (w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) => {
  const el = document.createElement('canvas')
  el.width = w
  el.height = h
  draw(el.getContext('2d')!)
  return new THREE.CanvasTexture(el)
}

interface Actor extends Car { extras: THREE.Object3D[]; flash?: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>; key: string }

export type Shot = 'garage' | 'race'

export class View {
  camera = new THREE.PerspectiveCamera(60, 1, 0.3, 1600)
  shot: Shot = 'garage'
  cam = 0 // 0 chase, 1 far, 2 bonnet
  calm = false
  fps = 60
  scale = 1
  private track = buildTrack()
  private renderer: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private city: City
  private sky: Sky
  private post: Post
  private level: (typeof LEVELS)[Quality]
  private particles: Particles
  private rain: ReturnType<typeof makeRain>
  private people = new People(30)
  private player: Actor
  private live: LiveReflection | null = null
  private liveFresh = true
  private frame = 0
  private hot = 0
  private actors = new Map<number, Actor>()
  private pool: Actor[] = []
  private flames: THREE.Mesh[] = []
  private head = new THREE.SpotLight(0xffedcc, 420, 90, 0.5, 0.7, 1.7)
  private glow = glowTexture()
  private shadowTex: THREE.Texture
  private beamTex: THREE.Texture
  private flat = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2)
  private time = 0
  private orbit = 0.6
  private yaw = 0
  private shake = 0
  private throwRed = 0
  private throwBlue = 0
  private boost = 0
  private lean = 0
  private pitch = 0
  private lastSpeed = 0
  private fresh = true
  private slow = 0
  private settle = 0
  private width = 1
  private height = 1
  private eye = new THREE.Vector3()
  private lastEye = new THREE.Vector3()
  private flash = new THREE.Color()
  private flashPos = new THREE.Vector3()

  constructor(private canvas: HTMLCanvasElement, quality: Quality) {
    this.level = LEVELS[quality]
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false, depth: false })
    this.renderer.toneMapping = THREE.NoToneMapping
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace // the last pass encodes for the screen
    this.renderer.info.autoReset = false
    this.scene.environment = buildEnvironment(this.renderer)
    this.scene.environmentIntensity = 1.15
    this.scene.add(new THREE.HemisphereLight(0x46617a, 0x2a1a0c, 1.2))
    this.scene.add(this.head, this.head.target)

    this.city = buildCity(this.scene, this.track)
    this.sky = new Sky(this.renderer, this.level.sky)
    this.scene.add(this.sky.dome)
    this.particles = new Particles(700, this.glow)
    this.rain = makeRain(this.level.rain)
    this.scene.add(this.particles.points, this.rain.lines, this.people.group)
    this.camera.layers.enable(1)
    this.post = new Post(this.level)
    this.scale = this.level.scale

    this.shadowTex = texture(64, 128, (c) => {
      c.filter = 'blur(9px)'
      c.fillStyle = '#000'
      c.fillRect(14, 16, 36, 96)
    })
    this.beamTex = texture(128, 256, (c) => {
      const img = c.createImageData(128, 256)
      for (let y = 0; y < 256; y++) for (let x = 0; x < 128; x++) {
        const d = 1 - y / 255, w = 0.16 + d * 0.8, u = Math.abs(x / 63.5 - 1) / w
        const v = Math.max(0, 1 - u * u) ** 2 * Math.min(1, d * 7) * (1 - d) ** 1.6
        const i = (y * 128 + x) * 4
        img.data[i] = img.data[i + 1] = img.data[i + 2] = v * 255
        img.data[i + 3] = 255
      }
      c.putImageData(img, 0, 0)
    })
    if (this.level.live) this.live = new LiveReflection(this.level.live)
    this.player = this.dress('terzo', PAINTS[0].color, PAINTS[0].glow, true)
    this.resize()
  }

  /** A car plus what it casts on the road: shadow, headlight beam, glow. */
  private dress(model: Model, paint: string, glow?: string, own = false): Actor {
    const car = makeCar(model, paint, own, own ? { live: this.live?.target.texture ?? null, glow: glow!, beads: this.level.beads } : undefined)
    const extras: THREE.Object3D[] = []
    const decal = (map: THREE.Texture, color: THREE.ColorRepresentation, w: number, d: number, z: number, y: number, add: boolean) => {
      const m = new THREE.Mesh(this.flat, new THREE.MeshBasicMaterial({ map, color, transparent: true, depthWrite: false, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending }))
      m.scale.set(w, 1, d)
      m.position.set(0, y, z)
      m.layers.set(1)
      m.renderOrder = add ? 4 : 3
      car.group.add(m)
      extras.push(m)
      return m
    }
    decal(this.shadowTex, 0xffffff, 3.3, 6.2, 0, 0.05, false)
    if (glow) decal(this.glow, new THREE.Color(glow).multiplyScalar(own ? 0.85 : 0.5), 4.6, 8, 0, 0.06, true)
    if (!own && model !== 'police') decal(this.beamTex, new THREE.Color(0.5, 0.45, 0.36), 9, 20, 11.5, 0.07, true)
    const flash = model === 'police' ? decal(this.glow, 0xffffff, 16, 16, 0, 0.08, true) : undefined
    this.scene.add(car.group)
    return { ...car, extras, flash, key: '' }
  }

  setPlayer(paint: number) {
    this.scene.remove(this.player.group)
    this.player.paint.dispose()
    this.player = this.dress('terzo', PAINTS[paint].color, PAINTS[paint].glow, true)
    const flame = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.5, 1.3, 4), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })
    const cone = new THREE.ConeGeometry(0.1, 1, 10, 1, true).translate(0, 0.5, 0).rotateX(-Math.PI / 2)
    this.flames = [-0.5, 0.5].map((x) => {
      const m = new THREE.Mesh(cone, flame)
      m.position.set(x * 0.36, 0.5, -2.3)
      m.visible = false
      this.player.body.add(m)
      return m
    })
  }

  start() {
    for (const a of this.actors.values()) this.retire(a)
    this.actors.clear()
    this.shot = 'race'
    this.fresh = this.liveFresh = true
    this.boost = this.shake = this.lean = this.pitch = this.lastSpeed = 0
  }

  resize() {
    const w = Math.max(1, this.canvas.clientWidth), h = Math.max(1, this.canvas.clientHeight)
    // full resolution means the screen's own pixels, but never more than 1080p worth of them
    const dpr = Math.min(window.devicePixelRatio || 1, 2), cap = Math.min(1, Math.sqrt((1920 * 1080) / (w * h * dpr * dpr)))
    const s = dpr * cap * this.scale
    this.width = Math.max(2, Math.round((w * s) / 2) * 2)
    this.height = Math.max(2, Math.round((h * s) / 2) * 2)
    this.renderer.setPixelRatio(1)
    this.renderer.setSize(this.width, this.height, false)
    this.post.setSize(this.width, this.height)
    this.city.road.getRenderTarget().setSize(Math.round(this.width * this.level.reflect), Math.round(this.height * this.level.reflect))
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
  }

  /** Trade resolution for frame rate, slowly enough not to be noticed. */
  private pace(dt: number) {
    if (dt > 0.2) return
    this.fps += (1 / Math.max(dt, 0.001) - this.fps) * 0.04
    this.settle += dt
    if (this.settle < 1.5) return
    const next = this.fps < 54 ? this.scale - 0.08 : this.fps > 58 && this.slow < 3 ? this.scale + 0.05 : this.scale
    const s = clamp(next, this.level.min, this.level.scale)
    if (Math.abs(s - this.scale) < 0.01) return
    if (s < this.scale) this.slow++ // stop climbing back after a few failed tries
    this.scale = s
    this.settle = 0
    this.resize()
  }

  private actor(n: Npc): Actor {
    let a = this.actors.get(n.id)
    if (a) return a
    const [model, paint, glow] = n.kind === 'rival' ? RIVAL_PAINT[n.model] : n.kind === 'traffic' ? [TRAFFIC[n.model][0], TRAFFIC[n.model][1][n.id % 4], undefined] : (['police', '#07090c', undefined] as const)
    const key = model + paint
    const i = this.pool.findIndex((p) => p.key === key)
    a = i >= 0 ? this.pool.splice(i, 1)[0] : this.dress(model, paint, glow)
    a.key = key
    a.group.visible = true
    this.actors.set(n.id, a)
    return a
  }

  private retire(a: Actor) {
    a.group.visible = false
    this.pool.push(a)
  }

  render(dt: number, sim: Sim | null, paused = false) {
    if (!paused) {
      this.pace(dt)
      this.time += dt
    }
    const step = paused ? 0 : dt
    const t = this.time
    this.city.update(t)
    this.sky.update(t)

    const blink = (t * 3.2) % 1
    const red = blink < 0.12 || (blink > 0.2 && blink < 0.32), blue = (blink > 0.5 && blink < 0.62) || (blink > 0.7 && blink < 0.82)
    redMat.color.setScalar(red ? 1 : 0.04)
    blueMat.color.setScalar(blue ? 1 : 0.04)
    // the beacons blink, but the light they throw on the street swells and fades: no full-screen strobe
    const sweep = Math.sin(t * 5)
    this.throwRed = Math.max(0, sweep) ** 2
    this.throwBlue = Math.max(0, -sweep) ** 2
    this.flash.setRGB(0, 0, 0)

    if (sim && this.shot === 'race') this.race(step, sim)
    else this.garage(step)

    const p = this.player.group.position, h = this.player.group.rotation.y
    this.head.position.set(p.x + Math.sin(h) * 2.7, 0.7, p.z + Math.cos(h) * 2.7)
    this.head.target.position.set(p.x + Math.sin(h) * 30, 0.4, p.z + Math.cos(h) * 30)
    const road = (this.city.road.material as THREE.ShaderMaterial).uniforms
    road.time.value = t
    road.headPos.value.copy(this.head.position)
    road.headDir.value.set(Math.sin(h), 0, Math.cos(h))

    this.camera.position.copy(this.eye)
    this.camera.updateMatrixWorld()
    const u = this.rain.uniforms
    u.time.value = t
    u.eye.value.copy(this.eye)
    if (step > 0) u.move.value.subVectors(this.eye, this.lastEye).divideScalar(step).clampLength(0, 90)
    this.lastEye.copy(this.eye)
    this.particles.update(t, this.height, this.camera.fov)

    const look = this.camera.getWorldDirection(new THREE.Vector3())
    const fx = this.eye.x + look.x * 28, fz = this.eye.z + look.z * 28
    const near = this.city.lamps.map((l) => ({ l, d: (l.x - fx) ** 2 + (l.z - fz) ** 2 })).sort((a, b) => a.d - b.d)
    this.post.setLamps(near.slice(0, this.level.lamps).map((n) => n.l))
    this.renderer.info.reset()
    this.frame++
    // every third frame is plenty for a reflection in moving paint
    if (this.live && !paused && (this.liveFresh || this.frame % 3 === 0)) {
      this.live.update(this.renderer, this.scene, this.player.group, this.liveFresh)
      this.liveFresh = false
    }
    this.post.render(this.renderer, this.scene, this.camera, {
      time: t, dt, blur: this.calm || paused || this.shot === 'garage' ? 0 : 0.75, boost: this.calm ? 0 : this.boost, dim: sim?.phase === 'busted' ? 0.75 : 0,
      car: p, heading: h, flash: this.flash, flashPos: this.flashPos, beam: this.head.position,
    })
  }

  private garage(dt: number) {
    const s = this.city.showcase, p = at(this.track, s, 1.2), a = this.player
    a.group.position.set(p.x, 0, p.z)
    a.group.rotation.y = Math.atan2(p.tx, p.tz)
    a.body.rotation.set(0, 0, 0)
    a.wheels.forEach((w, i) => w.rotation.set(0, i < 2 ? -0.42 : 0, 0))
    a.tail.color.setScalar(1)
    a.spin!.opacity = 0
    a.discs!.color.setScalar(0)
    this.people.group.visible = false
    for (const o of this.actors.values()) o.group.visible = false
    if (!this.calm) this.orbit += dt * 0.09
    const tall = this.camera.aspect < 1
    const ang = a.group.rotation.y + 0.55 + Math.sin(this.orbit) * 0.5, r = tall ? 8.6 : 6.4
    this.eye.set(p.x + Math.sin(ang) * r, 1.15, p.z + Math.cos(ang) * r)
    this.camera.fov = tall ? 58 : 44
    this.camera.updateProjectionMatrix()
    // keep the car clear of the panel: right of centre on wide screens, high on tall ones
    const shift = tall ? 0 : 1.35
    this.camera.position.copy(this.eye)
    this.camera.lookAt(p.x - Math.cos(ang) * shift, tall ? -0.9 : 0.75, p.z + Math.sin(ang) * shift)
    this.fresh = true
  }

  private race(dt: number, sim: Sim) {
    const p = sim.player, a = this.player, T = this.track
    this.people.group.visible = true
    this.people.update(sim.peds)

    // other cars
    const seen = new Set<number>()
    let nearest = Infinity
    for (const n of sim.npcs) {
      const o = this.actor(n)
      seen.add(n.id)
      o.group.visible = Math.abs(gap(T, n.total, p.total)) < 520
      o.group.position.set(n.x, 0, n.z)
      o.group.rotation.y = n.heading
      o.body.rotation.z += (clamp(n.latV * 0.012, -0.08, 0.08) - o.body.rotation.z) * Math.min(1, dt * 8)
      for (const w of o.wheels) w.rotation.x += (n.v / o.radius) * dt
      if (o.flash) {
        o.flash.material.color.setRGB(this.throwRed * 0.2, 0.004, this.throwBlue * 0.3)
        const d = (n.x - this.eye.x) ** 2 + (n.z - this.eye.z) ** 2
        if (d < nearest) {
          nearest = d
          this.flashPos.set(n.x, 1.8, n.z)
          this.flash.setRGB(this.throwRed, 0.02, this.throwBlue * 1.3)
        }
      }
      if (n.wreck && Math.random() < dt * 22 && nearest < 9000) this.particles.emit(n.x, 0.9, n.z, Math.random() - 0.5, 2.4, Math.random() - 0.5, 0, 1.8, 0.5, 1.8, 0.05, 0.05, 0.055)
    }
    for (const [id, o] of this.actors) if (!seen.has(id)) { this.retire(o); this.actors.delete(id) }

    // the player's car
    const accel = dt ? (p.speed - this.lastSpeed) / dt : 0
    this.lastSpeed = p.speed
    const ease = (k: number) => 1 - Math.exp(-k * dt)
    this.lean += (clamp(p.steer * p.speed * 0.0016 + p.slip * 0.004, -0.11, 0.11) - this.lean) * ease(7)
    this.pitch += (clamp(-accel * 0.0016, -0.035, 0.045) - this.pitch) * ease(6)
    a.group.position.set(p.x, 0, p.z)
    a.group.rotation.y = p.heading
    a.body.rotation.set(this.pitch, 0, this.lean)
    a.wheels.forEach((w, i) => {
      w.rotation.x += (p.speed / a.radius) * dt * (p.drifting && i > 1 ? 1.5 : 1)
      if (i < 2) w.rotation.y = -p.steer * 0.45 + (p.drifting ? clamp(p.slip * 0.03, -0.4, 0.4) : 0)
    })
    a.tail.color.setScalar(p.braking ? 3.4 : 1)
    // brake discs heat up under braking and cool slowly
    this.hot = clamp(this.hot + (p.braking && p.speed > 8 ? dt * 1.6 : -dt * 0.5), 0, 1)
    a.discs!.color.setRGB(this.hot * 3.2, this.hot ** 2 * 0.9, this.hot ** 4 * 0.25)
    a.spin!.opacity = clamp((Math.abs(p.speed) - 9) / 16, 0, 0.85)
    this.boost += (+p.boosting - this.boost) * ease(5)
    for (const f of this.flames) {
      f.visible = p.boosting
      f.scale.set(1, 1, 0.7 + Math.random() * 0.8)
    }
    this.trail(dt, sim)

    for (const e of sim.events) {
      if (e.type === 'hit' || e.type === 'wall') {
        this.shake = Math.min(1, this.shake + e.power * 0.035)
        this.sparks(e.x, e.z, Math.min(26, e.power * 1.6))
      } else if (e.type === 'ped') this.shake = Math.min(1, this.shake + 0.25)
      else if (e.type === 'wrecked') this.shake = Math.min(1, this.shake + 0.3)
    }

    // camera follows where the car is going more than where it points, so slides show its side
    const v = Math.hypot(p.vx, p.vz)
    const course = p.speed > 5 ? p.heading + clamp(wrapAngle(Math.atan2(p.vx, p.vz) - p.heading), -0.7, 0.7) * 0.75 : p.heading
    if (this.fresh) this.yaw = p.heading
    this.yaw += wrapAngle(course - this.yaw) * ease(this.cam === 2 ? 30 : 6.5)
    const fast = clamp(v / 80, 0, 1.2)
    const tall = this.camera.aspect < 1
    const fov = (this.cam === 2 ? 74 : 60) + fast * 15 + this.boost * 9 + (tall ? 10 : 0)
    this.camera.fov += (fov - this.camera.fov) * (this.fresh ? 1 : ease(5))
    this.camera.updateProjectionMatrix()
    if (this.cam === 2) {
      this.eye.set(p.x + Math.sin(p.heading) * 0.7, 1.12, p.z + Math.cos(p.heading) * 0.7)
      this.yaw = p.heading
    } else {
      const back = (this.cam ? 8.2 : 5.7) + fast * 0.5 + this.boost * 0.9, up = this.cam ? 3 : 1.95
      this.eye.set(p.x - Math.sin(this.yaw) * back, up, p.z - Math.cos(this.yaw) * back)
    }
    this.fresh = false
    this.shake *= Math.exp(-5 * dt)
    const jolt = this.calm ? 0 : this.shake * 0.35 + fast * fast * 0.012 + this.boost * 0.02
    this.eye.x += (Math.random() - 0.5) * jolt
    this.eye.y += (Math.random() - 0.5) * jolt
    this.camera.position.copy(this.eye)
    this.camera.lookAt(this.eye.x + Math.sin(this.yaw) * 12, this.cam === 2 ? 1 : 0.75, this.eye.z + Math.cos(this.yaw) * 12)
    if (!this.calm) this.camera.rotateZ(p.steer * fast * 0.022)
  }

  /** Spray, tyre smoke and boost flame behind the player. */
  private trail(dt: number, sim: Sim) {
    const p = sim.player, r = Math.random
    const s = Math.sin(p.heading), c = Math.cos(p.heading)
    const many = (rate: number) => Math.floor(rate * dt + r())
    // rain bursting on the roof and bonnet, and warm breath from the exhaust
    for (let i = many(46); i > 0; i--) {
      const along = r() * 3.4 - 1.6, side = (r() - 0.5) * 1.5
      this.particles.emit(p.x + s * along - c * side, along > 1 ? 0.92 : 1.3, p.z + c * along + s * side, p.vx * 0.9 + (r() - 0.5) * 1.6, 0.9 + r(), p.vz * 0.9 + (r() - 0.5) * 1.6, 9, 0.16, 0.05, 0.25, 0.16, 0.18, 0.2)
    }
    if (p.speed < 22 && !p.boosting) for (let i = many(16); i > 0; i--) {
      this.particles.emit(p.x - s * 2.3 - c * 0.5, 0.32, p.z - c * 2.3 + s * 0.5, p.vx * 0.5 - s * 1.4, 0.3, p.vz * 0.5 - c * 1.4, -0.5, 0.9, 0.16, 0.9, 0.07, 0.07, 0.075)
    }
    for (const side of [-0.85, 0.85]) {
      const x = p.x - s * 1.4 - c * side, z = p.z - c * 1.4 + s * side
      if (p.speed > 18) for (let i = many(p.speed * 0.35); i > 0; i--) {
        this.particles.emit(x, 0.15, z, p.vx * 0.35 + (r() - 0.5) * 3, 1.5 + r() * 2.2, p.vz * 0.35 + (r() - 0.5) * 3, 5, 0.55, 0.25, 1.8, 0.05, 0.055, 0.06)
      }
      if (p.drifting) for (let i = many(38); i > 0; i--) {
        this.particles.emit(x, 0.2, z, p.vx * 0.2 + (r() - 0.5) * 2, 0.7 + r(), p.vz * 0.2 + (r() - 0.5) * 2, -0.4, 1.1, 0.6, 2.6, 0.13, 0.12, 0.115)
      }
      if (p.boosting) for (let i = many(26); i > 0; i--) {
        this.particles.emit(p.x - s * 2.4 - c * side * 0.21, 0.5, p.z - c * 2.4 + s * side * 0.21, p.vx * 0.8, 0.3, p.vz * 0.8, 0, 0.22, 0.4, -0.6, 0.35, 0.6, 1.8)
      }
    }
  }

  private sparks(x: number, z: number, n: number) {
    const r = Math.random
    for (let i = 0; i < n; i++) this.particles.emit(x, 0.5 + r() * 0.4, z, (r() - 0.5) * 20, 2 + r() * 7, (r() - 0.5) * 20, 14, 0.35 + r() * 0.4, 0.1, -0.08, 5, 2.6, 0.8)
  }

  /** Screen position (0..1) of a point in the world; `behind` when it is off the back of the camera. */
  place(x: number, y: number, z: number) {
    const v = new THREE.Vector3(x, y, z).applyMatrix4(this.camera.matrixWorldInverse), behind = v.z > -0.5
    v.applyMatrix4(this.camera.projectionMatrix)
    return { x: v.x / 2 + 0.5, y: 0.5 - v.y / 2, behind }
  }

  /** Frame cost, for tuning. */
  stats() {
    return { fps: Math.round(this.fps), scale: +this.scale.toFixed(2), size: [this.width, this.height], calls: this.renderer.info.render.calls, triangles: this.renderer.info.render.triangles }
  }

  dispose() {
    this.post.dispose()
    this.live?.target.dispose()
    this.sky.dispose()
    this.city.road.dispose()
    this.scene.traverse((o) => {
      if (!(o instanceof THREE.Mesh || o instanceof THREE.Points || o instanceof THREE.LineSegments)) return
      for (const m of [o.material].flat()) if (![redMat, blueMat].includes(m)) m.dispose()
      o.geometry.dispose()
    })
    this.renderer.dispose()
  }
}
