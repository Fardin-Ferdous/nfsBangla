'use client'
import { forwardRef, useEffect, useRef, useState } from 'react'
import { DRINKS, fullName } from '@/lib/drinks'
import { rig } from '@/lib/rig'
import { claws } from '@/lib/rip'
import { cartCount, useStore } from '@/lib/store'
import { Claw } from './Claw'

/** [id to scroll to, data-section it belongs to, label] */
const LINKS = [['inside', 'back', 'Inside'], ['taste', 'taste', 'Taste'], ['cold', 'cold', 'Cold'], ['shake', 'shake', 'Shake'], ['cooler', 'cooler', 'Cooler']] as const

type Props = { go: (id: string) => void; openCart: () => void; hold: (on: boolean) => void }

/** Two torn tags, one in each corner, so the middle stays clear for the can. */
const Nav = forwardRef<HTMLElement, Props>(function Nav({ go, openCart, hold }, ref) {
  const active = useStore((s) => s.active)
  const n = cartCount(useStore((s) => s.cart))
  const [open, setOpen] = useState(false)
  const d = DRINKS[active], next = DRINKS[(active + 1) % DRINKS.length]
  const link = (id: string) => (e: React.MouseEvent) => { e.preventDefault(); go(id) }
  return (
    <>
      <nav ref={ref} aria-label="Main">
        <div className="tag-l">
          <a href="#top" className="brand" onClick={link('top')} aria-label="Back to top"><Claw /></a>
          <div className="links">
            {LINKS.map(([id, sec, label]) => (
              <a key={id} href={`#${id}`} data-for={sec} onClick={link(id)}><span><i data-t={label}>{label}</i></span></a>
            ))}
          </div>
          <button className="menu-btn" aria-haspopup="dialog" onClick={() => setOpen(true)}>Menu</button>
        </div>
        <div className="tag-r">
          <button className="flavour" onClick={() => useStore.getState().step(1)} aria-label={`Now showing ${fullName(d)}. Switch to ${fullName(next)}`} title={`Next: ${fullName(next)}`}>
            <span className="flavour-can"><img key={d.id} src={`/cans/${d.id}.webp`} width={250} height={625} alt="" /></span>
            <span className="flavour-name"><i key={d.id}>{fullName(d)}</i></span>
          </button>
          <button data-cart className="cart-btn" onClick={openCart}>Cart <b key={n}>{n}</b></button>
        </div>
      </nav>
      {open && <Menu close={() => setOpen(false)} go={go} hold={hold} />}
    </>
  )
})
export default Nav

/** Full-screen menu for small screens. The claws tear it open and tear it away again. */
function Menu({ close, go, hold }: { close: () => void; go: (id: string) => void; hold: (on: boolean) => void }) {
  const active = useStore((s) => s.active)
  const d = DRINKS[active]
  const box = useRef<HTMLDialogElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const colour = useRef({ from: '', to: d.ink })
  const leave = useRef<() => void>(() => {})
  const [closing, setClosing] = useState(false)

  useEffect(() => {
    const el = box.current!, cv = canvas.current!, c = cv.getContext('2d')!
    el.showModal()
    hold(true)
    const size = () => { const r = Math.min(1.5, devicePixelRatio); cv.width = innerWidth * r; cv.height = innerHeight * r }
    size()
    addEventListener('resize', size)
    let raf = 0, last = performance.now(), p = 0, out = 0, seen = colour.current.to
    leave.current = () => { if (!out) { out = 0.0001; setClosing(true) } }
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop)
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      const { from, to } = colour.current
      if (to !== seen) { seen = to; p = 0 }
      p = rig.still ? 1 : Math.min(1, p + dt / 0.7)
      c.globalCompositeOperation = 'source-over'
      c.clearRect(0, 0, cv.width, cv.height)
      if (from) { c.fillStyle = from; c.fillRect(0, 0, cv.width, cv.height) }
      claws(c, cv.width, cv.height, p, to, null)
      if (out) {
        out = rig.still ? 1 : Math.min(1, out + dt / 0.55)
        c.globalCompositeOperation = 'destination-out'
        claws(c, cv.width, cv.height, out, '#000', null)
        if (out >= 1) { cancelAnimationFrame(raf); el.close() }
      }
    }
    raf = requestAnimationFrame(loop)
    return () => { cancelAnimationFrame(raf); removeEventListener('resize', size); hold(false) }
  }, [hold])

  const pick = (i: number) => {
    if (i === active) return
    colour.current = { from: d.ink, to: DRINKS[i].ink }
    useStore.getState().setActive(i)
  }
  const choose = (id: string) => (e: React.MouseEvent) => { e.preventDefault(); hold(false); go(id); leave.current() }

  return (
    <dialog ref={box} className={`menu ${closing ? 'closing' : ''}`} aria-label="Menu" style={{ '--m': d.ink, '--mt': d.field } as React.CSSProperties} onCancel={(e) => { e.preventDefault(); leave.current() }} onClose={close}>
      <canvas ref={canvas} aria-hidden />
      <div className="menu-in">
        <button className="menu-close" onClick={() => leave.current()}>Close</button>
        <ul>
          {LINKS.map(([id, , label], i) => <li key={id} style={{ '--i': i } as React.CSSProperties}><a href={`#${id}`} onClick={choose(id)}>{label}</a></li>)}
        </ul>
        <div className="menu-cans" role="group" aria-label="Choose a flavour">
          {DRINKS.map((x, i) => <button key={x.id} aria-pressed={i === active} aria-label={fullName(x)} onClick={() => pick(i)}><img src={`/cans/${x.id}.webp`} width={250} height={625} alt="" /></button>)}
        </div>
      </div>
    </dialog>
  )
}
