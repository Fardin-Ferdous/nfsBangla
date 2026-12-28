import Matter from 'matter-js'
import { DRINKS } from './drinks'
import { clamp, rig } from './rig'
import type { CartMap } from './store'

const { Engine, Bodies, Body, Composite, Sleeping, Vertices } = Matter
const RATIO = 0.385 // can width / height
const ICE = 26

type Thing = { body: Matter.Body; id: string | null; size: number; out: number }
type Slot = { x: number; y: number; h: number }
type Opts = {
  canvas: HTMLCanvasElement
  /** The tank's glass, and where each flavour stands on the shelf, both relative to the canvas. */
  measure: () => { w: number; h: number; tank: { x: number; y: number; w: number; h: number } }
  slot: (id: string) => Slot
  /** A can was thrown out by hand. */
  onToss: (id: string) => void
}

export function createTank({ canvas, measure, slot, onToss }: Opts) {
  const c = canvas.getContext('2d')!
  const engine = Engine.create({ enableSleeping: true, gravity: { x: 0, y: 1, scale: 0.0017 } })
  const sprites = Object.fromEntries(DRINKS.map((d) => { const i = new Image(); i.src = `/cans/${d.id}.webp`; return [d.id, i] }))
  let things: Thing[] = [], walls: Matter.Body[] = [], queue: string[] = []
  let box = measure(), wet = 0, acc = 0, last = 0, raf = 0, nextDrop = 0
  let held: Thing | null = null
  const hand = { x: 0, y: 0 }

  const live = (id?: string) => things.filter((t) => t.id && !t.out && (!id || t.id === id))
  const canSize = () => {
    const n = Math.max(1, live().length + queue.length), top = Math.min(box.tank.h * 0.74, 210)
    return clamp(Math.sqrt((box.tank.w * box.tank.h * 0.62) / (RATIO * n)), Math.min(30, top), top)
  }
  const wake = () => things.forEach((t) => Sleeping.set(t.body, false))

  const build = () => {
    box = measure()
    const dpr = Math.min(2, devicePixelRatio)
    canvas.width = box.w * dpr; canvas.height = box.h * dpr
    c.setTransform(dpr, 0, 0, dpr, 0, 0)
    c.imageSmoothingQuality = 'high'
    Composite.remove(engine.world, walls)
    const { x, y, w, h } = box.tank, T = 200, o = { isStatic: true, friction: 0.4 }
    walls = [
      Bodies.rectangle(x + w / 2, y + h + T / 2 - 6, w + T * 2, T, o),
      Bodies.rectangle(x - T / 2 + 4, y - 600, T, h * 2 + 2400, o),
      Bodies.rectangle(x + w + T / 2 - 4, y - 600, T, h * 2 + 2400, o),
    ]
    Composite.add(engine.world, walls)
    for (const t of things) {
      const p = t.body.position
      Body.setPosition(t.body, { x: clamp(p.x, x + 20, x + w - 20), y: Math.min(p.y, y + h - 30) })
    }
    wake()
  }

  const put = (body: Matter.Body, id: string | null, size: number) => { const t = { body, id, size, out: 0 }; things.push(t); Composite.add(engine.world, body); return t }
  const addIce = () => {
    const { x, y, w, h } = box.tank
    for (let i = 0; i < (rig.mobile ? ICE / 2 : ICE); i++) {
      const s = 26 + Math.random() * 22
      put(Bodies.rectangle(x + 30 + Math.random() * (w - 60), y + h * (0.2 + Math.random() * 0.7), s, s, { chamfer: { radius: s * 0.2 }, angle: Math.random() * 3, density: 0.0005, friction: 0.05, restitution: 0.1 }), null, s)
    }
  }
  const drop = (id: string) => {
    const s = slot(id), h = Math.min(s.h, 230)
    const b = Bodies.rectangle(
      clamp(s.x + (Math.random() - 0.5) * 22, box.tank.x + 45, box.tank.x + box.tank.w - 45), s.y, h * RATIO, h * 0.97,
      { chamfer: { radius: h * 0.05 }, angle: (Math.random() - 0.5) * 0.3, friction: 0.04, frictionAir: 0.006, restitution: 0.16, density: 0.0012 })
    // the fuller the tank, the more a can is steered towards its emptier side
    const mid = box.tank.x + box.tank.w / 2, lean = clamp((mid - s.x) / (box.tank.w / 2), -1, 1) * Math.random()
    Body.setVelocity(b, { x: (Math.random() - 0.5) * 3 + lean * Math.min(9, live().length * 0.3), y: 3 })
    Body.setAngularVelocity(b, (Math.random() - 0.5) * 0.09)
    put(b, id, h)
  }
  const letGo = (t: Thing, vx: number, vy: number) => {
    t.out = 0.001
    Sleeping.set(t.body, false)
    t.body.collisionFilter.mask = 0
    Body.setVelocity(t.body, { x: vx, y: vy })
    Body.setAngularVelocity(t.body, (Math.random() - 0.5) * 0.4)
    wake()
  }

  /** Makes the tank match the cart: drops in what's missing, throws out what's extra. */
  const sync = (cart: CartMap) => {
    for (const { id } of DRINKS) {
      const want = cart[id] ?? 0
      const inTank = live(id), waiting = queue.filter((q) => q === id).length
      let diff = want - inTank.length - waiting
      while (diff > 0) { queue.push(id); diff-- }
      while (diff < 0) {
        const q = queue.lastIndexOf(id)
        if (q >= 0) queue.splice(q, 1)
        else letGo(inTank.pop()!, (Math.random() - 0.5) * 9, -15 - Math.random() * 5)
        diff++
      }
    }
    if (rig.still) { while (queue.length) drop(queue.shift()!); for (let i = 0; i < 260; i++) tick(1000 / 60); things = things.filter((t) => { if (t.out) Composite.remove(engine.world, t.body); return !t.out }) }
  }

  const tick = (ms: number) => {
    const target = canSize()
    for (const t of things) {
      const to = t.id ? target : clamp(target * 0.36, 14, 44)
      if (!t.out && Math.abs(t.size / to - 1) > 0.012) {
        const r = clamp(to / t.size, 0.955, 1.03)
        Sleeping.set(t.body, false)
        Body.scale(t.body, r, r)
        t.size *= r
      }
      if (t === held) {
        Sleeping.set(t.body, false)
        Body.setVelocity(t.body, { x: (hand.x - t.body.position.x) * 0.3, y: (hand.y - t.body.position.y) * 0.3 })
        Body.setAngularVelocity(t.body, t.body.angularVelocity * 0.8 - Math.sin(t.body.angle) * 0.03)
      }
      if (t.out) t.out += ms / 1000
      // a heap that climbs over the rim slides off towards the middle
      else if (t.id && t !== held && t.body.position.y < box.tank.y + t.size * 0.3 && Math.abs(t.body.velocity.y) < 2) {
        Sleeping.set(t.body, false)
        const way = Math.sign(box.tank.x + box.tank.w / 2 - t.body.position.x) || 1
        Body.setVelocity(t.body, { x: t.body.velocity.x + way * 0.7, y: t.body.velocity.y })
      }
    }
    Engine.update(engine, ms)
    const keep: Thing[] = []
    for (const t of things) {
      if (t.out > 1.1) Composite.remove(engine.world, t.body)
      else keep.push(t)
    }
    things = keep
  }

  const rounded = (s: number) => { c.beginPath(); c.roundRect(-s / 2, -s / 2, s, s, s * 0.22) }
  const draw = (t: number) => {
    const { x, y, w, h } = box.tank
    c.clearRect(0, 0, box.w, box.h)
    wet += ((0.42 + 0.4 * clamp(live().length / 45)) - wet) * 0.04
    const top = y + h * (1 - wet)
    const wave = (px: number, k: number) => top + Math.sin(px * 0.018 + t * 1.3 * k) * 3 + Math.sin(px * 0.041 - t * 1.9 * k) * 2
    const water = (k: number, fill: string) => {
      c.beginPath(); c.moveTo(x + 4, y + h - 6)
      for (let px = x + 4; px <= x + w - 4; px += 14) c.lineTo(px, wave(px, k))
      c.lineTo(x + w - 4, wave(x + w - 4, k)); c.lineTo(x + w - 4, y + h - 6); c.closePath()
      c.fillStyle = fill; c.fill()
    }
    water(1, 'rgba(38,128,164,.42)')
    for (const o of things) {
      if (!o.id) continue
      const p = o.body.position
      c.save(); c.translate(p.x, p.y); c.rotate(o.body.angle)
      c.globalAlpha = o.out ? clamp(1.6 - o.out * 1.6) : 1
      const im = sprites[o.id]
      if (o === held) { c.shadowColor = 'rgba(0,0,0,.45)'; c.shadowBlur = 26; c.shadowOffsetY = 12 }
      if (im.complete) c.drawImage(im, -o.size * 0.2, -o.size / 2, o.size * 0.4, o.size)
      c.restore()
    }
    for (const o of things) {
      if (o.id) continue
      const p = o.body.position, s = o.size
      c.save(); c.translate(p.x, p.y); c.rotate(o.body.angle)
      const g = c.createLinearGradient(-s / 2, -s / 2, s / 2, s / 2)
      g.addColorStop(0, 'rgba(255,255,255,.85)'); g.addColorStop(0.45, 'rgba(214,241,252,.4)'); g.addColorStop(1, 'rgba(255,255,255,.62)')
      rounded(s); c.fillStyle = g; c.fill()
      c.strokeStyle = 'rgba(255,255,255,.8)'; c.lineWidth = 1.5; c.stroke()
      c.restore()
    }
    water(-0.8, 'rgba(120,205,235,.2)')
  }

  const loop = (now: number) => {
    raf = requestAnimationFrame(loop)
    const dt = Math.min(50, now - last)
    last = now
    if (queue.length && now > nextDrop) {
      // a big order pours faster than a small one
      for (let i = Math.ceil(queue.length / 14); i > 0 && queue.length; i--) drop(queue.shift()!)
      nextDrop = now + 60
    }
    acc = Math.min(acc + dt, 50)
    while (acc >= 1000 / 60) { tick(1000 / 60); acc -= 1000 / 60 }
    draw(now / 1000)
  }

  const canAt = (x: number, y: number) => {
    for (let i = things.length - 1; i >= 0; i--) { const t = things[i]; if (t.id && !t.out && Vertices.contains(t.body.vertices, { x, y })) return t }
    return null
  }

  build()
  addIce()

  return {
    sync,
    resize: build,
    run(on: boolean) {
      cancelAnimationFrame(raf)
      if (on) { last = performance.now(); raf = requestAnimationFrame(loop) }
    },
    over: (x: number, y: number) => canAt(x, y)?.id ?? null,
    grab(x: number, y: number) {
      held = canAt(x, y)
      if (held) { hand.x = x; hand.y = y; held.body.collisionFilter.mask = 0; wake() }
      return !!held
    },
    move(x: number, y: number) { hand.x = x; hand.y = y },
    /** Lets go of a held can: outside the glass it's gone, inside it falls back. */
    release(tap: boolean) {
      const t = held
      held = null
      if (!t) return
      const { x, y, w, h } = box.tank, p = hand
      const inside = p.x > x && p.x < x + w && p.y > y - 24 && p.y < y + h
      if (!tap && inside) { t.body.collisionFilter.mask = 0xffffffff; Body.setPosition(t.body, { x: clamp(t.body.position.x, x + 40, x + w - 40), y: Math.min(t.body.position.y, y + h - t.size / 2) }); wake(); return }
      const v = t.body.velocity
      letGo(t, tap ? (Math.random() - 0.5) * 9 : clamp(v.x, -16, 16), tap ? -17 : clamp(v.y, -16, 8))
      onToss(t.id!)
    },
    destroy() { cancelAnimationFrame(raf); Engine.clear(engine); Composite.clear(engine.world, false) },
  }
}
export type Tank = ReturnType<typeof createTank>
