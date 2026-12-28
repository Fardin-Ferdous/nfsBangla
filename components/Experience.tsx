'use client'
import Lenis from 'lenis'
import { useCallback, useEffect, useRef, useState } from 'react'
import { DRINKS, fullName } from '@/lib/drinks'
import { flyToCart } from '@/lib/fly'
import { clamp, damp, lerp, mixPose, rig, smooth, type Pose } from '@/lib/rig'
import { ROAR, createMonster, roar } from '@/lib/monster'
import { claws } from '@/lib/rip'
import { createStage, type Stage } from '@/lib/stage'
import { useStore } from '@/lib/store'
import Cart from './Cart'
import { ClawMeter, setMark } from './Claw'
import Cooler from './Cooler'
import Footer from './Footer'
import Nav from './Nav'
import { HeroName, Rise, TasteWords, Torn } from './Type'

const ICE = '#bfe4f4', ICE_INK = '#0c3a55', DARK = '#0b0f09', DARK_INK = '#eef6e4'
const PI2 = Math.PI * 2
const MAX = { mg: Math.max(...DRINKS.map((d) => d.caffeine)), kcal: Math.max(...DRINKS.map((d) => d.calories)), oz: Math.max(...DRINKS.map((d) => d.oz)) }
/** Seconds each flavour stays in the hero before the next one takes over. */
const AUTO = 4
const ease = (t: number) => t * t * (3 - 2 * t)

const NEVER: [string, string][] = [['NEVER', 'SHAKE'], ['THE', 'CAN']]

type Box = { top: number; h: number }

export default function Experience() {
  const active = useStore((s) => s.active)
  const d = DRINKS[active]
  const gl = useRef<HTMLCanvasElement>(null)
  const bg = useRef<HTMLCanvasElement>(null)
  const gate = useRef<HTMLDivElement>(null)
  const root = useRef<HTMLDivElement>(null)
  const nav = useRef<HTMLElement>(null)
  const dialog = useRef<HTMLDialogElement>(null)
  const lenis = useRef<Lenis | null>(null)
  const shakeBtn = useRef<HTMLButtonElement>(null)
  const [entered, setEntered] = useState(false)
  const [failed, setFailed] = useState(false)
  const [cracked, setCracked] = useState(false)
  const [added, setAdded] = useState(false)
  const [auto, setAuto] = useState(true)
  const autoOn = useRef(true)

  /* ---------- the frame loop ---------- */
  useEffect(() => {
    const $ = <T extends Element>(q: string) => root.current!.querySelector<T>(q)
    const mq = matchMedia('(prefers-reduced-motion: reduce)')
    rig.still = mq.matches
    history.scrollRestoration = 'manual'
    scrollTo(0, 0)
    useStore.persist.rehydrate()

    const L = new Lenis({ lerp: rig.still ? 1 : 0.1, anchors: false })
    lenis.current = L
    L.stop()

    let stage: Stage | null = null, dead = false, raf = 0, last = performance.now()
    let box: Record<string, Box> = {}, slots: Record<string, { x: number; y: number; h: number }> = {}
    let bgKey = '', lastY = 0
    let heroFrom = DRINKS[useStore.getState().active].field, heroT = 1
    let load = 0, shown = 0, open = 0, wait = 0, awake = 0, q = 0
    const monster = createMonster()
    const front = $<HTMLElement>('.hero-front')!, rack = $<HTMLElement>('.rack')!

    const sections = [...root.current!.querySelectorAll<HTMLElement>('[data-section]')]
    const peeks = [...root.current!.querySelectorAll<HTMLElement>('[data-peek]')].map((el) => ({ el, img: el.querySelector('img')!, y: 0, v: 0, x: 0 }))
    const measure = () => {
      rig.vw = document.documentElement.clientWidth
      rig.vh = innerHeight
      rig.mobile = rig.vw < 820
      const y = scrollY
      for (const s of sections) { const r = s.getBoundingClientRect(); box[s.dataset.section!] = { top: r.top + y, h: r.height } }
      for (const s of root.current!.querySelectorAll<HTMLElement>('[data-slot]')) { const r = s.querySelector('img')!.getBoundingClientRect(); slots[s.dataset.slot!] = { x: r.left + r.width / 2, y: r.top + y + r.height / 2, h: r.height } }
      for (const k of peeks) { const b = k.el.getBoundingClientRect(); k.x = b.left + b.width / 2 }
      // setting a canvas size wipes it, so only do it when the size really changed
      const dpr = Math.min(1.5, devicePixelRatio), W = Math.round(rig.vw * dpr), H = Math.round(rig.vh * dpr)
      for (const c of [bg.current, gate.current?.querySelector('canvas')]) if (c && (c.width !== W || c.height !== H)) { c.width = W; c.height = H; bgKey = '' }
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(root.current!)
    addEventListener('resize', measure)

    const marks = [...root.current!.querySelectorAll<SVGRectElement>('.inside [data-mark]')]
    const nums = [...root.current!.querySelectorAll<HTMLElement>('[data-num]')]
    const rows = [...root.current!.querySelectorAll<HTMLElement>('.fact')]
    const letters = [...root.current!.querySelectorAll<HTMLElement>('.shake .torn i')].map((el, i) => ({ el, side: el.parentElement!.className === 'l' ? -1 : 1, a: Math.sin(i * 91.7) }))
    const links = [...nav.current!.querySelectorAll<HTMLAnchorElement>('.links a')]
    let rattled = false, tight = false
    const temp = $<HTMLElement>('[data-temp]')!
    const fillEl = $<HTMLElement>('[data-charge]')!

    const poseAt = (y: number): Pose => {
      const m = rig.mobile, b = box, vh = rig.vh
      const K: [number, Pose][] = m
        ? [
            [0, { x: 0, y: -0.035, s: 0.45, rx: 0.1, ry: 0, rz: -0.1 }],
            [b.back.top, { x: 0.02, y: 0.19, s: 0.52, rx: 0.06, ry: Math.PI - 0.15, rz: 0.08 }],
            [b.back.top + b.back.h - vh, { x: 0, y: 0.19, s: 0.55, rx: 0.04, ry: Math.PI + 0.35, rz: -0.04 }],
            [b.taste.top, { x: 0, y: -0.02, s: 0.4, rx: 0.12, ry: PI2, rz: 0.12 }],
            [b.taste.top + b.taste.h - vh, { x: 0, y: -0.02, s: 0.41, rx: 0.16, ry: PI2 + 0.2, rz: -0.12 }],
            [b.cold.top, { x: 0, y: -0.03, s: 0.48, rx: 0.02, ry: PI2, rz: 0 }],
            [b.cold.top + b.cold.h - vh, { x: 0, y: -0.03, s: 0.5, rx: 0.02, ry: PI2 + 0.3, rz: 0 }],
            [b.shake.top, { x: 0, y: 0, s: 0.46, rx: 0.08, ry: PI2, rz: 0.05 }],
          ]
        : [
            [0, { x: 0, y: 0.035, s: 0.71, rx: 0.1, ry: 0, rz: -0.13 }],
            [b.back.top, { x: 0.2, y: 0, s: 0.9, rx: 0.06, ry: Math.PI - 0.2, rz: 0.09 }],
            [b.back.top + b.back.h - vh, { x: 0.21, y: 0, s: 0.98, rx: 0.02, ry: Math.PI + 0.3, rz: 0.02 }],
            [b.taste.top, { x: 0, y: 0, s: 0.66, rx: 0.12, ry: PI2, rz: 0.14 }],
            [b.taste.top + b.taste.h - vh, { x: 0, y: 0, s: 0.7, rx: 0.2, ry: PI2 + 0.25, rz: -0.14 }],
            [b.cold.top, { x: 0, y: -0.01, s: 0.88, rx: 0.02, ry: PI2 - 0.1, rz: 0 }],
            [b.cold.top + b.cold.h - vh, { x: 0, y: -0.01, s: 0.94, rx: 0.02, ry: PI2 + 0.3, rz: 0 }],
            [b.shake.top, { x: 0, y: -0.03, s: 0.5, rx: 0.08, ry: PI2, rz: 0.05 }],
          ]
      let i = 0
      while (i < K.length - 1 && y >= K[i + 1][0]) i++
      if (i === K.length - 1) return { ...K[i][1] }
      return mixPose(K[i][1], K[i + 1][1], ease(clamp((y - K[i][0]) / (K[i + 1][0] - K[i][0]))))
    }

    const paint = (cur: number) => {
      const c = bg.current!.getContext('2d')!, D = DRINKS[cur], W = bg.current!.width, H = bg.current!.height, vh = rig.vh
      const p = (name: string) => clamp((rig.y - (box[name].top - vh * 0.85)) / (vh * 0.8))
      const layers: [number, string, string][] = [
        [p('back'), D.deep, D.deepInk], [p('taste'), D.alt, D.altInk], [p('cold'), ICE, ICE_INK], [p('shake'), D.field, D.ink], [p('cooler'), DARK, DARK_INK],
        [clamp((rig.y - (box.footer.top - vh * 0.6)) / (vh * 0.55)), D.field, D.ink],
      ]
      const top = layers.findLast((l) => l[0] > 0.55)
      nav.current!.style.setProperty('--nav-ink', top ? top[2] : D.ink)
      nav.current!.style.setProperty('--nav-bg', top ? top[1] : D.field)
      const key = heroT.toFixed(3) + cur + heroFrom + layers.map((l) => l[0].toFixed(4)).join()
      if (key === bgKey) return
      bgKey = key
      let start = layers.length - 1
      while (start >= 0 && layers[start][0] < 1) start--
      if (start < 0 || start === layers.length - 1) {
        c.fillStyle = heroFrom; c.fillRect(0, 0, W, H)
        claws(c, W, H, heroT, D.field, D.ink)
      } else { c.fillStyle = layers[start][1]; c.fillRect(0, 0, W, H) }
      for (const [t, col, ink] of layers.slice(start + 1)) claws(c, W, H, t, col, ink)
      const light = c.createRadialGradient(W / 2, H * 0.45, 0, W / 2, H * 0.45, Math.hypot(W, H) * 0.56)
      light.addColorStop(0, 'rgba(255,255,255,.75)'); light.addColorStop(0.45, 'rgba(255,255,255,0)'); light.addColorStop(1, 'rgba(0,0,0,.6)')
      c.globalAlpha = 1 - 0.75 * p('cooler') * (1 - layers[5][0]); c.globalCompositeOperation = 'soft-light'; c.fillStyle = light; c.fillRect(0, 0, W, H); c.globalAlpha = 1; c.globalCompositeOperation = 'source-over'
    }

    const loop = (now: number) => {
      raf = requestAnimationFrame(loop)
      const dt = Math.min(0.05, (now - last) / 1000), t = now / 1000
      const clock = Math.min(0.15, (now - last) / 1000) // the intro keeps real time, even while the page is still busy loading
      last = now
      L.raf(now)
      const y = (rig.y = scrollY), vh = rig.vh
      rig.vel = damp(rig.vel, dt > 0 ? (y - lastY) / dt : 0, 9, dt)
      lastY = y
      const cur = useStore.getState().active

      const enter = (n: string) => (y - (box[n].top - vh)) / vh
      const pin = (n: string) => clamp((y - box[n].top) / Math.max(1, box[n].h - vh))
      const span = (n: string) => smooth(0.45, 0.95, enter(n)) * (1 - smooth(0, 0.55, (y - (box[n].top + box[n].h - vh)) / vh))
      rig.hero = 1 - smooth(0.02, 0.4, y / vh)
      rig.back = span('back'); rig.taste = span('taste'); rig.cold = span('cold')
      rig.tasteP = pin('taste'); rig.coldP = pin('cold')
      for (const s of sections) {
        const n = s.dataset.section!
        const on = (n === 'hero' ? rig.hero : n === 'cooler' || n === 'footer' ? 1 : span(n)).toFixed(3)
        if (s.dataset.on !== on) { s.dataset.on = on; s.style.setProperty('--on', on); s.toggleAttribute('inert', Number(on) < 0.05) }
        // --q runs 0 to 1 from just before a scene pins until it lets go. The type is choreographed on it in CSS.
        const b = box[n], q = (n === 'hero' ? clamp(y / vh) : rig.still ? 0.5 : clamp((y - b.top + vh * 0.35) / Math.max(1, b.h - vh * 0.65))).toFixed(4)
        if (s.dataset.q !== q) { s.dataset.q = q; s.style.setProperty('--q', q) }
      }

      // pose, then hand the can over to its place in the cooler
      const pose = poseAt(y), slot = slots[DRINKS[cur].id]
      rig.land = clamp((y - (box.cooler.top - vh * 0.92)) / (vh * 0.72))
      if (rig.land > 0 && slot) {
        const to: Pose = { x: (slot.x - rig.vw / 2) / rig.vw, y: (vh / 2 - (slot.y - y)) / vh, s: slot.h / vh * 0.985, rx: 0.1, ry: PI2, rz: 0 }
        Object.assign(rig.pose, mixPose(pose, to, ease(rig.land)))
      } else Object.assign(rig.pose, pose)
      // the menu folds down to "you are here" while reading on, and opens again on the way back up
      if (y < vh * 0.3 || rig.vel < -120) tight = false
      else if (rig.vel > 60) tight = true
      nav.current!.toggleAttribute('data-tight', (tight && y >= vh * 0.3) || rig.vw < 1180)
      root.current!.toggleAttribute('data-landed', rig.land >= 0.999)

      // read-outs
      const D = DRINKS[cur], beat = rig.still ? 3 : clamp((y - (box.back.top - vh * 0.3)) / (box.back.h - vh * 0.8)) * 3
      const vals = [D.caffeine, D.calories, D.oz], lv = [D.caffeine / MAX.mg, D.calories / MAX.kcal, D.oz / MAX.oz]
      if (rig.back > 0) rows.forEach((el, i) => {
        // one fact at a time swells while its claw fills, then hands over to the next
        const g = ease(clamp((beat - i) / 0.7)), k = rig.still ? 0.4 : smooth(i - 0.15, i + 0.25, beat + (i ? 0 : 1)) * (i === 2 ? 1 : 1 - smooth(i + 0.85, i + 1.25, beat))
        setMark(marks[i], g * lv[i])
        el.style.setProperty('--k', k.toFixed(3))
        const v = vals[i] * g, t = Number.isInteger(vals[i]) ? String(Math.round(v)) : v.toFixed(1)
        if (nums[i].textContent !== t) nums[i].textContent = t
      })

      const deg = String(Math.round(lerp(24, 3, smooth(0, 0.7, clamp((enter('cold') - 0.5) / 1.1)))))
      if (temp.textContent !== deg) temp.textContent = deg

      // hold to shake
      if (rig.holding && t - rig.burstAt > 2.2) {
        rig.charge = Math.min(1, rig.charge + dt / 1.5)
        if (rig.charge >= 1) {
          rig.charge = 0; rig.holding = false; rig.burstAt = t
          setCracked(true); setTimeout(() => setCracked(false), 2600)
          navigator.vibrate?.(120)
        }
      } else rig.charge = Math.max(0, rig.charge - dt * 1.4)
      fillEl.style.transform = `scaleX(${rig.charge.toFixed(3)})`

      // the hero moves on by itself, unless it's off screen or someone is about to click
      if (stage && open >= 1 && autoOn.current && !rig.still && rig.hero > 0.6) {
        const busy = front.querySelector('.hero-copy:hover, .rack:hover, :focus-visible') || document.querySelector('dialog[open]')
        if (!busy) wait += dt
        if (wait >= AUTO) useStore.getState().step(1)
      }
      rack.style.setProperty('--auto', autoOn.current && !rig.still ? (wait / AUTO).toFixed(3) : '1')

      const since = t - rig.burstAt
      if (!rig.still && (rig.charge > 0.01 || since < 1.9)) {
        rattled = true
        const boom = since < 0.16 ? since / 0.16 : since < 1.9 ? Math.exp(-(since - 0.16) * 3.4) * Math.cos((since - 0.16) * 9) : 0
        letters.forEach((l, i) => {
          const amp = rig.charge ** 2 * 13
          l.el.style.transform = `translate(${Math.sin(t * 71 + i * 2.1) * amp + l.side * boom * rig.vw * (0.1 + Math.abs(l.a) * 0.12)}px, ${Math.cos(t * 63 + i * 1.7) * amp + l.a * boom * vh * 0.24}px) rotate(${Math.sin(t * 57 + i) * amp * 0.5 + l.a * boom * 65}deg)`
        })
      } else if (rattled) { rattled = false; letters.forEach((l) => { l.el.style.transform = '' }) }

      // footer: every can is on its own spring
      const foot = clamp((y - (box.footer.top - vh * 0.55)) / (vh * 0.55))
      if (foot > 0) sections.at(-1)!.style.setProperty('--f', foot.toFixed(3))
      if (foot > 0) peeks.forEach((k, i) => {
        const up = smooth(i * 0.07, i * 0.07 + 0.4, foot)
        const near = up * Math.exp(-(((rig.px + 1) / 2 * rig.vw - k.x) ** 2) / (rig.vw * 0.055) ** 2) * (rig.py > -0.55 && !rig.mobile ? 1 : 0)
        const wave = Math.max(0, Math.sin(t * 1.7 - i * 0.62)) ** 6
        const to = up * ((rig.still ? 0 : wave * 0.07) + (cur === i ? 0.09 : 0) + near * 0.09) - (1 - up) * 1.05
        if (rig.still) k.y = to
        else { k.v += (to - k.y) * 190 * dt; k.v *= Math.exp(-9 * dt); k.y += k.v * dt }
        k.img.style.transform = `translate(-50%, ${(-k.y * 100).toFixed(2)}%) rotate(${clamp(k.v * 9, -8, 8).toFixed(2)}deg)`
      })

      // mark where we are in the nav
      const here = y > box.footer.top - vh / 2 ? '' : (['cooler', 'shake', 'cold', 'taste', 'back'].find((n) => y > box[n].top - vh / 2) ?? '')
      for (const a of links) { const on = a.dataset.for === here; if (a.hasAttribute('aria-current') !== on) { if (on) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current') } }

      heroT = rig.still ? 1 : Math.min(1, heroT + dt / 0.85)
      paint(cur)

      // the gate: something wakes up in the dark while the page loads, then opens its jaws
      shown = damp(shown, load, 7, dt)
      if (gate.current && open < 1) {
        const c = gate.current.querySelector('canvas')!.getContext('2d')!
        awake += clock
        if (stage && shown > 0.99 && (awake > 1.7 || rig.still)) q += rig.still ? ROAR : clock
        const mood = roar(q), blink = q > 0 ? 1 : 1 - Math.max(0, 1 - Math.abs(((awake + 0.55) % 1.7) - 0.85) / 0.09)
        monster(c, {
          ...mood, t, fill: clamp(shown * 1.02),
          lids: rig.still ? 1 : smooth(0.1, 0.65, awake) * blink * (q > 0 ? 1.08 : 0.82),
          lookX: q > 0 ? 0 : clamp(Math.sin(awake * 2.3) * 0.9 + rig.px * 0.6, -1, 1), lookY: q > 0 ? 0.1 : rig.py * 0.5,
        })
        gate.current.style.background = 'none'
        if (q > 0.84 && open === 0) { open = 0.5; setEntered(true); L.start() }
        if (q >= ROAR) { open = 1; gate.current.style.display = 'none' }
      }
      stage?.frame(t, dt)
    }

    const un = useStore.subscribe((s, p) => {
      if (s.active === p.active) return
      wait = 0
      heroFrom = DRINKS[p.active].field; heroT = rig.still ? 1 : 0; bgKey = ''
      stage?.setDrink(s.active, s.dir)
    })
    const move = (e: PointerEvent) => { if (e.pointerType === 'mouse') { rig.px = (e.clientX / rig.vw) * 2 - 1; rig.py = (e.clientY / rig.vh) * 2 - 1 } }
    const up = () => { rig.holding = false }
    const keys = (e: KeyboardEvent) => {
      if (rig.hero < 0.5 || document.querySelector('dialog[open]')) return
      if (e.key === 'ArrowRight') useStore.getState().step(1)
      if (e.key === 'ArrowLeft') useStore.getState().step(-1)
    }
    addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up); addEventListener('blur', up); addEventListener('keydown', keys)

    raf = requestAnimationFrame(loop)
    Promise.all([createStage(gl.current!, (p) => { load = p * 0.98 }), document.fonts.ready])
      .then(([s]) => { if (dead) return s.dispose(); stage = s; s.setDrink(useStore.getState().active, 1, true); measure(); load = 1 })
      .catch((err) => { console.error(err); if (!dead) { setFailed(true); if (gate.current) gate.current.style.display = 'none'; L.start() } })

    return () => {
      dead = true
      cancelAnimationFrame(raf); un(); ro.disconnect(); L.destroy(); stage?.dispose()
      removeEventListener('resize', measure); removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); removeEventListener('blur', up); removeEventListener('keydown', keys)
    }
  }, [])

  useEffect(() => {
    const s = document.documentElement.style
    s.setProperty('--field', d.field); s.setProperty('--ink', d.ink)
    s.setProperty('--deep', d.deep); s.setProperty('--deep-ink', d.deepInk)
    s.setProperty('--alt', d.alt); s.setProperty('--alt-ink', d.altInk)
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', d.field)
  }, [d])

  const go = useCallback((id: string) => {
    // land where each scene's type has already arrived, not on its first empty frame
    const el = document.getElementById(id)!, into = { inside: 0.3, taste: 0.66, cold: 0.72, shake: 0.4 }[id] ?? 0
    lenis.current?.scrollTo(el, { duration: 1.6, offset: into * (el.offsetHeight - innerHeight), immediate: rig.still })
  }, [])
  const freeze = useCallback((on: boolean) => { if (on) lenis.current?.stop(); else lenis.current?.start() }, [])

  const addOne = async () => {
    const h = innerHeight * rig.pose.s * 0.6
    setAdded(true); setTimeout(() => setAdded(false), 1400)
    await flyToCart(d.id, { left: innerWidth / 2 - h * 0.2, top: innerHeight / 2 - h / 2, width: h * 0.4, height: h })
    useStore.getState().add(d.id)
  }

  const swipe = useRef<number | null>(null)
  const hold = (v: boolean) => { rig.holding = v }

  return (
    <div className={`site ${entered ? 'entered' : ''} ${failed ? 'no-3d' : ''}`} ref={root} id="top">
      <canvas className="bg" ref={bg} aria-hidden />
      <canvas className="gl" ref={gl} aria-hidden />

      <Nav ref={nav} go={go} openCart={() => dialog.current?.showModal()} hold={freeze} />

      <main>
        <section className="hero" data-section="hero"
          onPointerDown={(e) => { if (e.pointerType !== 'mouse') swipe.current = e.clientX }}
          onPointerUp={(e) => { if (swipe.current === null) return; const dx = e.clientX - swipe.current; swipe.current = null; if (Math.abs(dx) > 45) useStore.getState().step(dx < 0 ? 1 : -1) }}>
          <HeroName drink={d} />
          <div className="hero-front">
            <div className="hero-copy" key={d.id}>
              <p aria-label={d.line}>{d.line.split(' ').map((w, i) => <span key={i} aria-hidden style={{ '--i': i } as React.CSSProperties}><i>{w}</i> </span>)}</p>
              <button className="btn" onClick={addOne}>{added ? 'Added to cart' : 'Add to cart'}</button>
            </div>
            <div className="rack" role="group" aria-label="Choose a flavour">
              {DRINKS.map((x, i) => (
                <button key={x.id} aria-pressed={i === active} aria-label={fullName(x)} title={fullName(x)} onClick={() => useStore.getState().setActive(i)}>
                  <img src={`/cans/${x.id}.webp`} width={250} height={625} alt="" draggable={false} />
                </button>
              ))}
              <button className="auto" aria-label={auto ? 'Stop changing flavours automatically' : 'Change flavours automatically'} onClick={() => { autoOn.current = !auto; setAuto(!auto) }}>
                <svg viewBox="0 0 20 20" aria-hidden>{auto ? <path d="M4 2h4.5v16H4zM11.5 2H16v16h-4.5z" /> : <path d="M4 1.5 17.5 10 4 18.5z" />}</svg>
              </button>
            </div>
          </div>
        </section>

        <section className="scene inside" id="inside" data-section="back">
          <div className="front">
            <div className="inside-copy">
              <ClawMeter id="meter" className="meter-svg" />
              <div className="facts">
                <h2 className="sr">What’s in {fullName(d)}</h2>
                <div className="fact"><b><span data-num>0</span> mg</b><p>caffeine. The strongest cans here have {MAX.mg}.</p></div>
                <div className="fact"><b><span data-num>0</span></b><p>calories. The range runs from 10 to {MAX.kcal}.</p></div>
                <div className="fact"><b><span data-num>0</span> oz</b><p>of it, in one can.</p></div>
              </div>
            </div>
          </div>
        </section>

        <section className="scene taste" id="taste" data-section="taste">
          <div className="back"><TasteWords key={d.id} words={d.taste} /></div>
          <div className="front">
            <Rise key={d.id + 'a'} className="note a" text={d.notes[0]} at={0.2} />
            <Rise key={d.id + 'b'} className="note b" text={d.notes[1]} at={0.52} />
          </div>
        </section>

        <section className="scene cold" id="cold" data-section="cold">
          <div className="back"><div className="temp" aria-hidden><span data-temp>24</span><span>°C</span></div></div>
          <div className="front">
            <div className="cold-copy">
              <Rise as="h2" text="Drink it at three degrees" at={0.3} step={0.03} />
              <Rise text="Four hours in the fridge, or twenty minutes buried in ice. Cold keeps the fizz tight." at={0.5} />
            </div>
          </div>
        </section>

        <section className="scene shake" id="shake" data-section="shake">
          <div className="back"><h2 aria-label="Never shake the can"><Torn rows={NEVER} height={() => innerHeight * (innerWidth < 820 ? 0.1 : 0.3)} /></h2></div>
          <div className="front">
            <button className="shake-btn" ref={shakeBtn}
              onPointerDown={(e) => { e.preventDefault(); hold(true) }} onContextMenu={(e) => e.preventDefault()}
              onKeyDown={(e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); hold(true) } }} onKeyUp={() => hold(false)} onBlur={() => hold(false)}>
              <span data-charge />
              <b aria-live="polite">{cracked ? 'Told you.' : 'Hold to shake it anyway'}</b>
            </button>
          </div>
        </section>

        <Cooler openCart={() => dialog.current?.showModal()} />
      </main>

      <Footer toTop={() => lenis.current?.scrollTo(0, { duration: 2, immediate: rig.still })} />

      <Cart ref={dialog} />

      <div className="gate" ref={gate} role="status" aria-label="Loading">
        <canvas />
      </div>
    </div>
  )
}
