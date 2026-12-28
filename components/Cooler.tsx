'use client'
import { useEffect, useRef, useState } from 'react'
import { DRINKS, byId, fullName } from '@/lib/drinks'
import { MAX_CANS, cartCount, useStore } from '@/lib/store'
import { createTank, type Tank } from '@/lib/tank'

const DAILY = 400 // mg of caffeine a day, the FDA's reference point for most adults

export default function Cooler({ openCart }: { openCart: () => void }) {
  const cart = useStore((s) => s.cart)
  const before = useStore((s) => s.before)
  const active = useStore((s) => s.active)
  const { add, clear, undo } = useStore.getState()
  const raid = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const glass = useRef<HTMLDivElement>(null)
  const tank = useRef<Tank | null>(null)
  const [say, setSay] = useState('')
  const n = cartCount(cart)
  const mg = DRINKS.reduce((t, d) => t + d.caffeine * (cart[d.id] ?? 0), 0)
  const days = Math.ceil(mg / DAILY)

  /* the tank mirrors the cart, whoever changed it */
  useEffect(() => {
    const at = () => raid.current!.getBoundingClientRect()
    const t = createTank({
      canvas: canvas.current!,
      measure: () => { const o = at(), g = glass.current!.getBoundingClientRect(); return { w: o.width, h: o.height, tank: { x: g.left - o.left, y: g.top - o.top, w: g.width, h: g.height } } },
      slot: (id) => { const o = at(), r = raid.current!.querySelector(`[data-slot="${id}"] img`)!.getBoundingClientRect(); return { x: r.left - o.left + r.width / 2, y: r.top - o.top + r.height / 2, h: r.height } },
      onToss: (id) => { add(id, -1); setSay(`${fullName(byId(id))} is out.`) },
    })
    tank.current = t
    // wait until the section is on screen, so the cans are seen falling in
    let seen = false
    const io = new IntersectionObserver(([e]) => {
      t.run(e.isIntersecting)
      if (e.isIntersecting && !seen) { seen = true; t.sync(useStore.getState().cart) }
    }, { rootMargin: '0px 0px -12% 0px' })
    io.observe(glass.current!)
    const ro = new ResizeObserver(() => t.resize())
    ro.observe(raid.current!)
    const un = useStore.subscribe((s, p) => { if (seen && s.cart !== p.cart) t.sync(s.cart) })
    return () => { io.disconnect(); ro.disconnect(); un(); t.destroy() }
  }, [add])

  const take = (id: string, k = 1) => {
    if (cartCount(useStore.getState().cart) >= MAX_CANS) { setSay(`That’s all ${MAX_CANS} cans the tank can hold.`); return false }
    add(id, k)
    setSay(`${useStore.getState().cart[id]} ${fullName(byId(id))} in the tank.`)
    return true
  }

  /* hold a can (or + / −) and it repeats, faster and faster */
  const timer = useRef(0), repeated = useRef(false)
  const stop = () => { clearTimeout(timer.current); timer.current = 0 }
  const press = (fn: () => boolean) => ({
    onPointerDown: (e: React.PointerEvent) => {
      if (e.button) return
      repeated.current = false
      stop()
      let gap = 170
      const again = () => { repeated.current = true; if (fn()) { gap = Math.max(55, gap * 0.9); timer.current = window.setTimeout(again, gap) } }
      timer.current = window.setTimeout(again, 380)
    },
    onPointerUp: stop, onPointerLeave: stop, onPointerCancel: stop,
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
    onClick: () => { stop(); if (!repeated.current) fn(); repeated.current = false },
  })
  useEffect(() => stop, [])

  const oneOfEach = () => { DRINKS.forEach((d) => add(d.id)); setSay('One of each, coming down.') }
  const grab = (k: number) => { for (let i = 0; i < k; i++) add(DRINKS[Math.floor(Math.random() * DRINKS.length)].id); setSay(`${k} at random. No regrets.`) }

  /* throwing cans out by hand */
  const start = useRef<{ x: number; y: number; touch: boolean } | null>(null)
  const local = (e: React.PointerEvent) => { const o = raid.current!.getBoundingClientRect(); return [e.clientX - o.left, e.clientY - o.top] as const }
  const far = (e: React.PointerEvent) => Math.hypot(e.clientX - start.current!.x, e.clientY - start.current!.y) > 8

  return (
    <section className="cooler" id="cooler" data-section="cooler">
      <header className="cooler-head">
        <h2>Raid the cooler</h2>
        <p>Tap a can to drop it in the ice. Hold it down and they keep coming.</p>
      </header>

      <div className="raid" ref={raid}>
        <ul className="bays">
          {DRINKS.map((d, i) => {
            const q = cart[d.id] ?? 0
            return (
              <li key={d.id} style={{ '--c': d.field, '--i': d.ink } as React.CSSProperties}>
                <button className="bay" data-slot={d.id} data-active={i === active || undefined} aria-label={`Add ${fullName(d)}`} {...press(() => take(d.id))}>
                  <img src={`/cans/${d.id}.webp`} width={250} height={625} alt="" draggable={false} />
                  <span className="bay-name">{fullName(d)}<small>{d.caffeine} mg caffeine</small></span>
                </button>
                <div className="stepper">
                  <button disabled={!q} aria-label={`Take out one ${fullName(d)}`} {...press(() => { const left = add(d.id, -1); setSay(`${left} ${fullName(d)} left.`); return left > 0 })}>−</button>
                  <b key={q}>{q}</b>
                  <button aria-label={`Add one ${fullName(d)}`} {...press(() => take(d.id))}>+</button>
                </div>
              </li>
            )
          })}
        </ul>

        <div className="tank" ref={glass}>
          {n === 0 && <p className="tank-empty">Nothing but ice. Go on, take some.</p>}
          <div className="tank-hit"
            onPointerDown={(e) => {
              if (e.button) return
              start.current = { x: e.clientX, y: e.clientY, touch: e.pointerType !== 'mouse' }
              if (!start.current.touch && tank.current?.grab(...local(e))) { e.currentTarget.setPointerCapture(e.pointerId); e.currentTarget.style.cursor = 'grabbing' }
            }}
            onPointerMove={(e) => {
              tank.current?.move(...local(e))
              if (!start.current && e.pointerType === 'mouse') e.currentTarget.style.cursor = tank.current?.over(...local(e)) ? 'grab' : ''
            }}
            onPointerUp={(e) => {
              if (!start.current) return
              const tap = !far(e)
              // on a touch screen a drag scrolls the page, so only a tap throws a can out
              if (start.current.touch && tap) tank.current?.grab(...local(e))
              tank.current?.release(tap)
              start.current = null; e.currentTarget.style.cursor = ''
            }}
            onPointerCancel={() => { start.current = null; tank.current?.release(false) }} />
        </div>
        <canvas ref={canvas} aria-hidden />
      </div>

      <div className="tally">
        <div className="tally-sum">
          <strong>{n} {n === 1 ? 'can' : 'cans'}</strong>
          <p>{n ? `${mg.toLocaleString('en-US')} mg of caffeine. At ${DAILY} mg a day, the most advised for adults, that lasts one person ${days} ${days === 1 ? 'day' : 'days'}.` : 'Whatever lands in the ice goes straight in your cart.'}</p>
        </div>
        <div className="tally-actions">
          <button className="btn-line" disabled={n >= MAX_CANS} onClick={oneOfEach}>One of each</button>
          <button className="btn-line" disabled={n >= MAX_CANS} onClick={() => grab(12)}>Grab 12</button>
          {before && <button className="btn-line" onClick={() => { undo(); setSay('Back in the ice.') }}>Undo</button>}
          <button className="btn-line" disabled={!n} onClick={() => { clear(); setSay('Tank emptied.') }}>Empty the tank</button>
          <button className="btn" disabled={!n} onClick={openCart}>See the cart</button>
        </div>
        <p className="say" aria-live="polite">{say || (n ? 'Click a can in the ice to throw it out.' : '')}</p>
      </div>
    </section>
  )
}
