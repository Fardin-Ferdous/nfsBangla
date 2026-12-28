import { rig } from './rig'

type Box = { left: number; top: number; width: number; height: number }

/** Throws a can photo along an arc from one box to another. Resolves when it lands. */
export async function fly(id: string, from: Box, to: Box, ms = 620, spin = 200) {
  if (rig.still) return
  const img = new Image()
  img.src = `/cans/${id}.webp`
  img.alt = ''
  img.className = 'flying'
  const h = from.height, w = h * 0.4
  Object.assign(img.style, { width: `${w}px`, height: `${h}px` })
  document.body.append(img)
  const x0 = from.left + from.width / 2 - w / 2, y0 = from.top
  const x1 = to.left + to.width / 2 - w / 2, y1 = to.top + to.height / 2 - h / 2
  const lift = Math.min(y0, y1) - Math.max(70, Math.abs(x1 - x0) * 0.22)
  const cy = 2 * lift - (y0 + y1) / 2
  const end = Math.max(0.12, to.height / h)
  const frames = Array.from({ length: 17 }, (_, i) => {
    const t = i / 16, u = 1 - t
    const x = x0 + (x1 - x0) * t, y = u * u * y0 + 2 * u * t * cy + t * t * y1
    return { transform: `translate(${x}px, ${y}px) rotate(${spin * t * u * 0.9}deg) scale(${1 + (end - 1) * t})` }
  })
  await img.animate(frames, { duration: ms, easing: 'cubic-bezier(.45,.05,.6,.95)', fill: 'forwards' }).finished.catch(() => {})
  img.remove()
}

export function flyToCart(id: string, from: Box) {
  const b = document.querySelector('[data-cart]')?.getBoundingClientRect()
  return b ? fly(id, from, b, 700) : Promise.resolve()
}
