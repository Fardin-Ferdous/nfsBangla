import { HALF, at, buildTrack, clamp, gap, project, speedAt, wrapAngle, type Track } from './track'

/** All the rules of the race. No rendering, no DOM: the view, the sound and the HUD only read this. */

export const LAPS = 3
export const EDGE = HALF - 1 // how far from centre a car's middle may go

export interface CarSpec {
  top: number // m/s
  accel: number
  turn: number
  grip: number
  nitro: number // seconds of boost in a full tank
}

/** The player's car: the Lamborghini Terzo Millennio. */
export const CAR: CarSpec = { top: 81, accel: 20.5, turn: 1.5, grip: 6.4, nitro: 3.2 }

export interface Input { throttle: number; brake: number; steer: number; drift: boolean; nitro: boolean; reset: boolean }
export const IDLE: Input = { throttle: 0, brake: 0, steer: 0, drift: false, nitro: false, reset: false }

export type Kind = 'rival' | 'police' | 'traffic' | 'block'
export type Phase = 'countdown' | 'racing' | 'finished' | 'busted'
export type GameEvent =
  | { type: 'count'; n: number } | { type: 'go' } | { type: 'lap'; lap: number; time: number }
  | { type: 'hit'; power: number; x: number; z: number } | { type: 'wall'; power: number; x: number; z: number }
  | { type: 'nearmiss' } | { type: 'police' } | { type: 'heat'; heat: number } | { type: 'wrecked' }
  | { type: 'ped'; x: number; z: number; power: number } | { type: 'shout'; ped: number; hurt: boolean } | { type: 'escaped' } | { type: 'roadblock' } | { type: 'finished' } | { type: 'busted' }

interface Body { x: number; z: number; heading: number; mass: number }

export interface Player extends Body {
  vx: number; vz: number
  speed: number // along the car, m/s
  slip: number // sideways, m/s, + is right
  steer: number
  total: number // metres raced; crossing the line backwards subtracts
  lat: number
  nitro: number // 0..1
  boosting: boolean
  drifting: boolean
  braking: boolean
  wrongWay: boolean
  resetWait: number
}

export interface Npc extends Body {
  id: number
  kind: Kind
  model: number
  name: string
  total: number
  lat: number
  v: number
  latV: number
  want: number // target offset across the road
  skill: number
  spin: number
  spinV: number
  hurt: number
  wreck: number // seconds since wrecked, 0 = driving
  passed: boolean
  finish: number // race time, 0 = still racing
  slot: number
  gone: boolean
}

/** Someone on foot. Pavement people are scenery; people in the road can be hit. */
export interface Ped {
  total: number; lat: number; home: number
  v: number; latV: number
  state: 'walk' | 'fly' | 'down'
  x: number; y: number; z: number; heading: number
  vx: number; vy: number; vz: number
  tumble: number; tumbleV: number
  look: number // picks clothes and height
  nerve: number // under 0.5 jumps clear, otherwise freezes
  gait: number
}

export interface Row { name: string; you: boolean; time: number; total: number }

const RIVALS = [
  { name: 'Rafi', skill: 0.985 }, { name: 'Tuli', skill: 0.95 }, { name: 'Nayan', skill: 0.91 },
]
const COPS = [0, 2, 3, 4]
const COP_TOP = [0, 62, 67, 72]

export class Sim {
  track: Track
  spec: CarSpec
  phase: Phase = 'countdown'
  countdown = 3.6
  time = 0
  lap = 1
  lapStart = 0
  bestLap = 0
  player: Player
  npcs: Npc[] = []
  peds: Ped[] = []
  knocked = 0 // people the player has hit
  private pursuitKnocked = 0
  private shoutWait = 3
  events: GameEvent[] = []
  pursuit = false
  heat = 0
  pursuitTime = 0
  wrecks = 0 // this pursuit
  wrecksTotal = 0
  bust = 0 // 0..1
  evade = 0 // 0..1
  policeWait = 16
  blockWait = 10
  blockGap: { total: number; lat: number } | null = null
  private reinforce = 0
  private ids = 1
  private rand: () => number

  constructor(spec: CarSpec = CAR, seed = Math.floor(Math.random() * 1e9), track = buildTrack()) {
    this.track = track
    this.spec = spec
    let a = seed | 0
    this.rand = () => {
      a = (a + 0x6d2b79f5) | 0
      let t = Math.imul(a ^ (a >>> 15), 1 | a)
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
    const p = at(track, -40, 3)
    this.player = {
      x: p.x, z: p.z, heading: Math.atan2(p.tx, p.tz), mass: 1.4, vx: 0, vz: 0, speed: 0, slip: 0, steer: 0,
      total: -40, lat: 3, nitro: 0.4, boosting: false, drifting: false, braking: false, wrongWay: false, resetWait: 0,
    }
    RIVALS.forEach((r, i) => this.spawn('rival', -13 - i * 9, i % 2 ? 3 : -3, 0, i, r.name, r.skill))
    for (let i = 0; i < 8; i++) this.spawn('traffic', 170 + i * 130, this.lane(), 14, i % 3)
    for (let i = 0; i < 30; i++) this.peds.push(this.walkOn({} as Ped, 60 + i * 21, i % 2 === 0))
  }

  get position() {
    if (this.phase === 'finished') return this.standings().findIndex((r) => r.you) + 1
    return 1 + this.npcs.filter((n) => n.kind === 'rival' && n.total > this.player.total).length
  }

  finishTime = 0
  standings(): Row[] {
    const rows: Row[] = this.npcs.filter((n) => n.kind === 'rival').map((n) => ({ name: n.name, you: false, time: n.finish, total: n.total }))
    rows.push({ name: 'You', you: true, time: this.finishTime, total: this.player.total })
    return rows.sort((a, b) => (a.time || Infinity) - (b.time || Infinity) || b.total - a.total)
  }

  /** Distance to the closest working police car. */
  policeDistance() {
    let d = Infinity
    for (const n of this.npcs) {
      if (n.kind === 'police' && !n.wreck) d = Math.min(d, Math.hypot(n.x - this.player.x, n.z - this.player.z))
    }
    return d
  }

  /** Advance by a frame, in steps small enough that a slow frame cannot tunnel through a car. */
  advance(dt: number, input: Input) {
    const time = Math.min(dt, 0.1)
    const steps = Math.max(1, Math.ceil(time * 120))
    for (let i = 0; i < steps; i++) this.step(time / steps, input)
  }

  private lane = () => [-6.6, -2.2, 2.2, 6.6][Math.floor(this.rand() * 4)]

  private spawn(kind: Kind, total: number, lat: number, v: number, model = 0, name = '', skill = 1): Npc {
    const n: Npc = {
      id: this.ids++, kind, model, name, total, lat, v, latV: 0, want: lat, skill, spin: 0, spinV: 0, hurt: 0, wreck: 0,
      passed: false, finish: 0, slot: 0, gone: false, x: 0, z: 0, heading: 0,
      mass: kind === 'traffic' ? [1, 0.45, 1.5][model] : 1.4,
    }
    this.place(n)
    this.npcs.push(n)
    return n
  }

  private place(n: Npc) {
    const p = at(this.track, n.total, n.lat)
    n.x = p.x
    n.z = p.z
    n.heading = Math.atan2(p.tx, p.tz) - (n.wreck || n.kind === 'block' ? 0 : Math.atan2(n.latV, Math.max(8, n.v))) + n.spin
  }

  private step(dt: number, input: Input) {
    if (this.phase === 'countdown') {
      const before = Math.ceil(this.countdown)
      this.countdown -= dt
      const now = Math.ceil(this.countdown)
      if (now < before && now > 0) this.events.push({ type: 'count', n: now })
      if (this.countdown > 0) return
      this.phase = 'racing'
      this.events.push({ type: 'go' })
    }
    this.time += dt
    this.drive(dt, this.phase === 'racing' ? input : this.phase === 'finished' ? this.autopilot() : { ...IDLE, brake: this.player.speed > 0.5 ? 1 : 0 })
    if (this.phase === 'racing') this.police(dt)
    for (const n of this.npcs) this.think(n, dt)
    this.collide()
    this.traffic()
    for (const w of this.peds) this.walk(w, dt)
    if (this.phase === 'racing') this.shout(dt)
    this.npcs = this.npcs.filter((n) => !n.gone)
    this.score()
  }

  // ---- player -------------------------------------------------------------

  private drive(dt: number, input: Input) {
    const p = this.player, c = this.spec
    p.resetWait = Math.max(0, p.resetWait - dt)
    if (input.reset && !p.resetWait) this.resetPlayer()

    p.steer += (clamp(input.steer, -1, 1) - p.steer) * Math.min(1, dt * (input.steer ? 7 : 11))
    let fx = Math.sin(p.heading), fz = Math.cos(p.heading)
    let vf = p.vx * fx + p.vz * fz
    let vr = -p.vx * fz + p.vz * fx

    if (input.drift && vf > 14 && Math.abs(p.steer) > 0.2) p.drifting = true
    else if (p.drifting && (vf < 9 || (!input.drift && Math.abs(vr) < vf * 0.14))) p.drifting = false

    p.boosting = input.nitro && p.nitro > 0.001 && vf > 4 && input.brake < 0.5
    if (p.boosting) p.nitro = Math.max(0, p.nitro - dt / c.nitro)
    else if (p.drifting && Math.abs(vr) > 3) p.nitro = Math.min(1, p.nitro + dt * 0.2)
    else p.nitro = Math.min(1, p.nitro + dt * 0.012)

    const yaw = (p.steer * c.turn * Math.min(1, Math.abs(vf) / 9) * Math.sign(vf || 1)) / (1 + Math.abs(vf) / 42)
    p.heading -= yaw * (p.drifting ? 1.5 : 1) * dt
    fx = Math.sin(p.heading)
    fz = Math.cos(p.heading)
    vf = p.vx * fx + p.vz * fz
    vr = -p.vx * fz + p.vz * fx

    // tyres turn sideways motion into forward motion; a drift lets more of it live
    const before = Math.hypot(vf, vr)
    vr *= Math.exp(-(p.drifting ? 2.1 : c.grip) * dt)
    const after = Math.hypot(vf, vr)
    if (after > 1 && vf > 0) {
      const keep = (after + (before - after) * 0.75) / after
      vf *= keep
      vr *= keep
    }

    const top = c.top * (p.boosting ? 1.26 : 1)
    p.braking = input.brake > 0.1 && vf > 0.5
    if (input.brake > 0.1) vf = vf > 0.5 ? Math.max(0, vf - 32 * input.brake * dt) : Math.max(-11, vf - 9 * dt)
    else if (input.throttle > 0 || p.boosting) {
      const push = (c.accel * Math.max(input.throttle, p.boosting ? 1 : 0) + (p.boosting ? 15 : 0)) * (p.drifting ? 0.85 : 1)
      vf += push * (1 - Math.max(0, vf / top) ** 1.7) * dt
    } else vf -= clamp(vf, -1, 1) * 3 * dt
    if (vf > top) vf += (top - vf) * Math.min(1, dt * 1.2)

    p.speed = vf
    p.slip = vr
    p.vx = fx * vf - fz * vr
    p.vz = fz * vf + fx * vr
    p.x += p.vx * dt
    p.z += p.vz * dt
    this.locate()
  }

  /** Keep the player on the road and keep count of the distance raced. */
  private locate() {
    const p = this.player, T = this.track
    const q = project(T, p.x, p.z, p.total)
    p.total += gap(T, q.s, p.total)
    p.lat = q.lat
    const r = at(T, p.total)
    if (Math.abs(q.lat) > EDGE) {
      const side = Math.sign(q.lat)
      const wall = at(T, p.total, side * EDGE)
      p.x = wall.x
      p.z = wall.z
      p.lat = side * EDGE
      const out = (-p.vx * r.tz + p.vz * r.tx) * side
      let along = p.vx * r.tx + p.vz * r.tz
      if (out > 0) {
        if (out > 2.5) this.events.push({ type: 'wall', power: out, x: p.x, z: p.z })
        along *= 1 - Math.min(0.45, out * 0.022)
        const back = -side * Math.min(4, out * 0.25)
        p.vx = r.tx * along - r.tz * back
        p.vz = r.tz * along + r.tx * back
        // turn the nose along the wall, so scraping it does not trap the car
        const road = Math.atan2(r.tx, r.tz) + (along < -1 ? Math.PI : 0)
        const err = wrapAngle(road - p.heading)
        if (Math.abs(err) < 1.4) p.heading += err * 0.12
      }
    }
    p.wrongWay = p.vx * r.tx + p.vz * r.tz < -6
  }

  private resetPlayer() {
    const p = this.player, r = at(this.track, p.total)
    Object.assign(p, { x: r.x, z: r.z, lat: 0, heading: Math.atan2(r.tx, r.tz), vx: r.tx * 10, vz: r.tz * 10, steer: 0, drifting: false, resetWait: 3 })
  }

  /** Drives the player's car: used behind the results screen and by the tests. */
  autopilot(): Input {
    const p = this.player, T = this.track
    const near = this.dodge(p.total, p.lat, Math.max(0, p.speed), this.line(p.total + 20), null)
    const r = at(T, p.total + 9 + Math.max(0, p.speed) * 0.42, near.want)
    const err = wrapAngle(Math.atan2(r.x - p.x, r.z - p.z) - p.heading)
    const limit = Math.min(speedAt(T, p.total + p.speed * 0.15) * 0.98, near.limit)
    return { ...IDLE, throttle: p.speed < limit ? 1 : 0, brake: p.speed > limit + 3 ? 1 : 0, steer: clamp(-err * 3.2, -1, 1) }
  }

  // ---- other cars ---------------------------------------------------------

  /** Racing line: drift towards the inside of the bend. */
  private line(s: number) {
    return clamp(-at(this.track, s).k * 420, -5.5, 5.5)
  }

  /** Steer around slower things ahead, and slow down when there is no way past. */
  private dodge(total: number, lat: number, v: number, want: number, self: Npc | null) {
    let limit = Infinity
    if (this.blockGap) {
      const d = gap(this.track, this.blockGap.total, total)
      if (d > -4 && d < 110) return { want: this.blockGap.lat, limit: d < 45 && Math.abs(lat - this.blockGap.lat) > 1.6 ? 24 : 48 }
    }
    let nearest = 12 + v * 1.1
    const check = (o: { lat: number }, d: number, ov: number) => {
      if (d < 0.5 || d > nearest || ov > v + 1 || Math.abs(o.lat - want) > 2.9) return
      nearest = d
      const side = o.lat > 0 ? -1 : 1
      // pass on the side we are already on when there is room there
      const mine = Math.sign(lat - o.lat) || side
      const go = Math.abs(o.lat + mine * 3.3) < EDGE - 0.3 ? mine : -mine
      want = o.lat + go * 3.3
      if (d < 14 && Math.abs(o.lat - lat) < 2.1) limit = Math.max(6, ov)
    }
    for (const o of this.npcs) if (o !== self) check(o, gap(this.track, o.total, total), o.v)
    if (self?.kind === 'rival') check(this.player, gap(this.track, this.player.total, total), this.player.speed)
    return { want: clamp(want, -EDGE + 0.5, EDGE - 0.5), limit }
  }

  private think(n: Npc, dt: number) {
    const T = this.track, p = this.player
    n.spinV *= Math.exp(-2.2 * dt)
    n.spin += n.spinV * dt
    if (n.wreck || n.kind === 'block') {
      if (n.wreck) n.wreck += dt
      n.v -= clamp(n.v, -1, 1) * Math.min(Math.abs(n.v), 15 * dt)
      n.latV *= Math.exp(-3 * dt)
    } else {
      n.spin = wrapAngle(n.spin) * Math.exp(-3.5 * dt)
      const d = gap(T, p.total, n.total) // + when the player is ahead
      let speed = 14, want = n.want, accel = 10
      if (n.kind === 'rival') {
        const lead = n.total - p.total
        const pace = n.skill * clamp(1 - lead / 2600, 0.9, 1.07)
        const way = this.dodge(n.total, n.lat, n.v, this.line(n.total + 25), n)
        want = way.want
        speed = Math.min(68 * pace, speedAt(T, n.total + n.v * 0.12) * pace, way.limit)
        if (n.finish) speed = Math.min(speed, 40)
        accel = 15.5
      } else if (n.kind === 'police') {
        // slots: ram from the side, sit behind, box in from the front, ram from the other side
        const [ahead, side] = [[0.5, 1], [-8, 0], [8.5, 0], [-1, -1]][n.slot]
        const near = Math.abs(d) < 16
        const ram = Math.sin(this.time * 1.7 + n.id * 2) > 0.35 ? 0.6 : 3.4
        const way = this.dodge(n.total, n.lat, n.v, this.line(n.total + 20), n)
        want = near ? p.lat + side * ram : way.want
        speed = Math.max(0, p.speed + clamp((d + ahead) * 0.75, -14, 26))
        const top = COP_TOP[this.heat] ?? 62
        speed = Math.min(speed, top, speedAt(T, n.total + n.v * 0.12) * 1.03, near ? Infinity : way.limit)
        if (!this.pursuit) speed = 24
        accel = 19
      } else {
        const way = this.dodge(n.total, n.lat, n.v, n.want, n)
        speed = Math.min(n.model === 1 ? 10 : 15, way.limit)
      }
      n.v += clamp(speed - n.v, -30 * dt, accel * dt)
      const across = clamp((clamp(want, -EDGE, EDGE) - n.lat) * 2.2, -1, 1) * Math.min(8, Math.abs(n.v) * 0.28)
      n.latV += (across - n.latV) * Math.min(1, 6 * dt)
    }
    n.total += (n.v * dt) / (1 + at(T, n.total).k * n.lat)
    n.lat += n.latV * dt
    if (Math.abs(n.lat) > EDGE) {
      n.lat = Math.sign(n.lat) * EDGE
      n.latV *= -0.3
    }
    this.place(n)
  }

  /** Recycle traffic that is far behind to somewhere out of sight ahead. */
  private traffic() {
    const p = this.player
    for (const n of this.npcs) {
      if (n.kind !== 'traffic') continue
      const d = gap(this.track, n.total, p.total)
      if (!n.passed && d < 0) {
        n.passed = true
        if (d > -3 && !n.wreck && p.speed > 38 && Math.abs(n.lat - p.lat) < 3.3 && this.phase === 'racing') {
          p.nitro = Math.min(1, p.nitro + 0.1)
          this.events.push({ type: 'nearmiss' })
        }
      }
      if (d > -90) continue
      const total = p.total + 420 + this.rand() * 260
      if (this.npcs.some((o) => o !== n && Math.abs(gap(this.track, o.total, total)) < 22)) continue
      const lat = this.lane()
      Object.assign(n, { total, lat, want: lat, v: 14, latV: 0, spin: 0, spinV: 0, wreck: 0, hurt: 0, passed: false })
      this.place(n)
    }
  }

  private collide() {
    const p = this.player, list = this.npcs
    for (let i = 0; i < list.length; i++) {
      this.touch(p, list[i])
      for (let j = i + 1; j < list.length; j++) this.touch(list[i], list[j])
    }
  }

  /** Each car is two circles, nose and tail. */
  private touch(a: Player | Npc, b: Npc) {
    const cx = b.x - a.x, cz = b.z - a.z
    if (cx * cx + cz * cz > 30) return
    const R = 2.1, O = 1.25
    let deep = 0, nx = 0, nz = 0, arm = 0
    for (const i of [-O, O]) for (const j of [-O, O]) {
      const dx = cx + Math.sin(b.heading) * j - Math.sin(a.heading) * i
      const dz = cz + Math.cos(b.heading) * j - Math.cos(a.heading) * i
      const d = Math.hypot(dx, dz)
      if (R - d > deep) { deep = R - d; nx = dx / (d || 1); nz = dz / (d || 1); arm = j }
    }
    if (!deep) return
    const player = !('kind' in a)
    const rb = at(this.track, b.total), ra = at(this.track, a.total)
    const avx = player ? a.vx : ra.tx * a.v - ra.tz * a.latV, avz = player ? a.vz : ra.tz * a.v + ra.tx * a.latV
    const bvx = rb.tx * b.v - rb.tz * b.latV, bvz = rb.tz * b.v + rb.tx * b.latV
    const share = b.mass / (a.mass + b.mass)
    this.shift(a, -nx * deep * share, -nz * deep * share)
    this.shift(b, nx * deep * (1 - share), nz * deep * (1 - share))
    const vn = (bvx - avx) * nx + (bvz - avz) * nz
    if (vn >= 0) return
    const j = (-1.25 * vn) / (1 / a.mass + 1 / b.mass)
    this.push(a, (-nx * j) / a.mass, (-nz * j) / a.mass)
    this.push(b, (nx * j) / b.mass, (nz * j) / b.mass)
    const power = -vn
    const twist = (nx * Math.cos(b.heading) - nz * Math.sin(b.heading)) * Math.sign(arm)
    b.spinV += clamp(twist * power * 0.3, -6, 6)
    if (power > 2 && player) this.events.push({ type: 'hit', power, x: a.x + cx / 2, z: a.z + cz / 2 })
    if (b.wreck) return
    if (b.kind === 'traffic' && power > 11) b.wreck = 0.01
    if (b.kind === 'police' && power > 6) {
      b.hurt += power
      if (b.hurt > 60) {
        b.wreck = 0.01
        this.wrecks++
        this.wrecksTotal++
        this.events.push({ type: 'wrecked' })
      }
    }
  }

  private shift(o: Player | Npc, dx: number, dz: number) {
    if ('kind' in o) {
      const r = at(this.track, o.total)
      o.total += dx * r.tx + dz * r.tz
      o.lat = clamp(o.lat - dx * r.tz + dz * r.tx, -EDGE, EDGE)
      this.place(o)
    } else {
      o.x += dx
      o.z += dz
      this.locate()
    }
  }

  private push(o: Player | Npc, dx: number, dz: number) {
    if ('kind' in o) {
      const r = at(this.track, o.total)
      o.v += dx * r.tx + dz * r.tz
      o.latV += -dx * r.tz + dz * r.tx
    } else {
      o.vx += dx
      o.vz += dz
    }
  }

  // ---- people -------------------------------------------------------------

  private walkOn(w: Ped, total: number, road: boolean): Ped {
    const side = this.rand() < 0.5 ? -1 : 1
    const crossing = road && this.rand() < 0.65
    const lat = side * (road ? (crossing ? this.rand() * 8 : 6.6 + this.rand() * 1.6) : HALF + 2 + this.rand() * 4.5)
    return Object.assign(w, {
      total, lat, home: lat, v: crossing ? 0 : (this.rand() < 0.5 ? -1 : 1) * (0.9 + this.rand() * 0.7), latV: crossing ? -side * (1 + this.rand() * 0.7) : 0,
      state: 'walk', x: 0, y: 0, z: 0, heading: 0, vx: 0, vy: 0, vz: 0, tumble: 0, tumbleV: 0,
      look: this.rand(), nerve: this.rand(), gait: this.rand() * 6,
    } satisfies Ped)
  }

  private walk(w: Ped, dt: number) {
    const T = this.track, p = this.player
    const d = gap(T, w.total, p.total)
    if (d < -70 || d > 900) {
      this.walkOn(w, p.total + 260 + this.rand() * 400, Math.abs(w.home) < HALF)
      return
    }
    if (w.state === 'fly') {
      w.vy -= 15 * dt
      w.x += w.vx * dt
      w.y += w.vy * dt
      w.z += w.vz * dt
      w.tumble += w.tumbleV * dt
      if (w.y > 0) return
      w.y = 0
      w.vx *= 0.55
      w.vz *= 0.55
      w.tumbleV *= 0.5
      w.vy *= -0.35
      if (w.vy < 1) {
        w.state = 'down'
        w.vx = w.vy = w.vz = 0
        // come to rest flat
        w.tumble = Math.PI / 2 + Math.PI * Math.round(w.tumble / Math.PI - 0.5)
      }
      return
    }
    if (w.state === 'down') return

    const road = Math.abs(w.home) < HALF
    let latV = w.latV, v = w.v
    if (road) {
      if (Math.abs(w.lat) > EDGE + 0.3 && w.lat * w.latV > 0) w.latV = latV = -w.latV
      if (d > 0 && d < 6 + p.speed * 0.8 && p.speed > 8 && Math.abs(w.lat - p.lat) < 2.4) {
        v = 0
        latV = w.nerve < 0.5 ? (Math.sign(w.lat - p.lat) || 1) * 5 : 0
      }
    }
    w.total += v * dt
    w.lat = road ? clamp(w.lat + latV * dt, -HALF + 0.4, HALF - 0.4) : w.lat
    w.gait += Math.hypot(v, latV) * dt * 4.2
    const r = at(T, w.total, w.lat)
    w.x = r.x
    w.z = r.z
    if (v || latV) w.heading = Math.atan2(r.tx * v - r.tz * latV, r.tz * v + r.tx * latV)
    if (!road || !this.time) return

    if (this.struck(w, p, p.vx, p.vz) && this.phase === 'racing') {
      this.knocked++
      this.pursuitKnocked++
      if (!this.pursuit) this.policeWait = Math.min(this.policeWait, 1.5)
      this.events.push({ type: 'ped', x: w.x, z: w.z, power: Math.abs(p.speed) })
      p.vx *= 0.97
      p.vz *= 0.97
    }
    for (const n of this.npcs) {
      if (Math.abs(n.total - w.total) < 5 || Math.abs(gap(T, n.total, w.total)) < 5) this.struck(w, n, r.tx * n.v, r.tz * n.v)
    }
  }

  /** Every few seconds someone the player is about to rush past, or has just hit, shouts at them. */
  private shout(dt: number) {
    this.shoutWait -= dt
    if (this.shoutWait > 0) return
    const p = this.player
    const hurt = this.peds.findIndex((w) => w.state === 'fly' && Math.abs(gap(this.track, w.total, p.total)) < 40)
    const ped = hurt >= 0 ? hurt : this.peds.findIndex((w) => {
      const d = gap(this.track, w.total, p.total)
      return w.state === 'walk' && p.speed > 10 && d > 8 && d < 12 + p.speed * 0.8 && Math.abs(w.lat - p.lat) < 9
    })
    if (ped < 0) return
    this.shoutWait = 4 + this.rand() * 4
    this.events.push({ type: 'shout', ped, hurt: hurt >= 0 })
  }

  /** Throw a person if this car is on top of them at speed. */
  private struck(w: Ped, car: Body, vx: number, vz: number) {
    if (w.state !== 'walk') return false
    const dx = w.x - car.x, dz = w.z - car.z
    const s = Math.sin(car.heading), c = Math.cos(car.heading)
    const along = dx * s + dz * c, side = -dx * c + dz * s
    const speed = Math.hypot(vx, vz)
    if (Math.abs(along) > 2.5 || Math.abs(side) > 1.25 || speed < 5) return false
    w.state = 'fly'
    w.vx = vx * 0.95 - c * side * 3
    w.vz = vz * 0.95 + s * side * 3
    w.vy = 3 + Math.min(8, speed * 0.13)
    w.y = 0.3
    w.heading = car.heading
    w.tumbleV = 5 + speed * 0.12
    return true
  }

  // ---- police -------------------------------------------------------------

  private police(dt: number) {
    const p = this.player
    if (!this.pursuit) {
      for (const n of this.npcs) if (n.kind === 'police' && Math.abs(gap(this.track, n.total, p.total)) > 160) n.gone = true
      this.policeWait -= dt
      if (this.policeWait <= 0) this.startPursuit()
      return
    }
    this.pursuitTime += dt
    const heat = 1 + +(this.pursuitTime > 32 || this.wrecks >= 2 || this.pursuitKnocked >= 4) + +(this.pursuitTime > 75 || this.wrecks >= 5 || this.pursuitKnocked >= 10)
    if (heat > this.heat) {
      this.heat = heat
      this.events.push({ type: 'heat', heat })
    }

    const active = this.npcs.filter((n) => n.kind === 'police' && !n.wreck)
    for (const n of this.npcs) {
      if ((n.kind === 'police' && n.wreck > 1) || n.kind === 'block') {
        if (gap(this.track, n.total, p.total) < -70) n.gone = true
      }
    }
    const distance = this.policeDistance()
    const far = distance > 110
    this.reinforce -= dt
    if (!far && active.length < COPS[this.heat] && this.reinforce <= 0) {
      const used = new Set(active.map((n) => n.slot))
      const cop = this.spawn('police', p.total - 95, this.lane(), Math.max(25, p.speed))
      cop.slot = [0, 1, 2, 3].find((s) => !used.has(s)) ?? 1
      this.reinforce = 7
    }

    this.evade = clamp(this.evade + (far ? dt / 7 : -dt / 3), 0, 1)
    if (this.evade >= 1) return this.endPursuit()

    const caught = Math.abs(p.speed) < 5 && distance < 13
    this.bust = clamp(this.bust + (caught ? dt / 3 : -dt / 1.5), 0, 1)
    if (this.bust >= 1) {
      this.phase = 'busted'
      this.events.push({ type: 'busted' })
      return
    }

    this.blockWait -= dt
    if (this.blockGap && gap(this.track, this.blockGap.total, p.total) < -20) this.blockGap = null
    if (this.heat >= 2 && this.blockWait <= 0 && !this.blockGap && !far) this.roadblock()
  }

  startPursuit() {
    this.pursuit = true
    this.heat = 1
    this.pursuitTime = this.pursuitKnocked = this.wrecks = this.bust = this.evade = 0
    this.blockWait = 6
    this.reinforce = 2.5
    this.spawn('police', this.player.total - 60, this.lane(), Math.max(25, this.player.speed + 6))
    this.events.push({ type: 'police' })
  }

  private endPursuit() {
    this.pursuit = false
    this.heat = 0
    this.bust = this.evade = 0
    this.policeWait = 22
    this.events.push({ type: 'escaped' })
  }

  /** Two cars parked across the road, with one gap to drive through. */
  private roadblock() {
    const p = this.player
    const total = p.total + 330
    // only where the player gets to see it coming, and never over the finish
    if (total > LAPS * this.track.length - 60) return
    for (let d = -90; d <= 0; d += 15) if (Math.abs(at(this.track, total + d).k) > 0.006) return
    if (this.npcs.some((n) => Math.abs(gap(this.track, n.total, total)) < 25)) return
    const [free, cars] = [[-6, [0.4, 6.2]], [0, [-6.3, 6.3]], [6, [-6.2, -0.4]]][Math.floor(this.rand() * 3)] as [number, number[]]
    for (const lat of cars) {
      const n = this.spawn('block', total, lat, 0)
      n.spin = Math.PI / 2 + (this.rand() - 0.5) * 0.3
      this.place(n)
    }
    this.blockGap = { total, lat: free }
    this.blockWait = 24
    this.events.push({ type: 'roadblock' })
  }

  // ---- laps ---------------------------------------------------------------

  private score() {
    const p = this.player, L = this.track.length
    for (const n of this.npcs) if (n.kind === 'rival' && !n.finish && n.total >= LAPS * L) n.finish = this.time
    if (this.phase !== 'racing' || p.total < this.lap * L) return
    const time = this.time - this.lapStart
    this.bestLap = this.bestLap ? Math.min(this.bestLap, time) : time
    this.lapStart = this.time
    this.events.push({ type: 'lap', lap: this.lap, time })
    if (this.lap < LAPS) { this.lap++; return }
    this.phase = 'finished'
    this.finishTime = this.time
    this.pursuit = false
    this.heat = 0
    this.bust = this.evade = 0
    this.blockGap = null
    for (const n of this.npcs) if (n.kind === 'police' || n.kind === 'block') n.gone = true
    this.events.push({ type: 'finished' })
  }
}
