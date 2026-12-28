'use client'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { Drink } from '@/lib/drinks'

/** innerWidth grows on phones while something overflows, so size from the document instead. */
export const vw = () => document.documentElement.clientWidth
export const phone = () => vw() < 820

/** Sizes each [data-fit] line so its widest [data-part] fills `w` without its capitals passing `h`. */
export function useFit(key: string, room: () => { w: number; h: number }) {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    let live = true
    const fit = () => {
      if (!live || !ref.current) return
      const c = document.createElement('canvas').getContext('2d')!
      c.font = `100px ${getComputedStyle(ref.current).fontFamily}`
      const cap = c.measureText('H').actualBoundingBoxAscent / 100 || 0.8
      const { w, h } = room()
      for (const line of ref.current.querySelectorAll<HTMLElement>('[data-fit]')) {
        const whole = phone() && line.dataset.fit === 'split'
        const parts = [...line.querySelectorAll<HTMLElement>('[data-part]')].map((p) => c.measureText(p.dataset.part!).width)
        const wide = whole ? parts.reduce((a, b) => a + b, 0) : Math.max(...parts)
        line.style.fontSize = `${Math.min((w / wide) * 100, h / cap)}px`
      }
    }
    fit()
    document.fonts.load(`100px ${getComputedStyle(ref.current!).fontFamily}`).then(fit, fit)
    addEventListener('resize', fit)
    return () => { live = false; removeEventListener('resize', fit) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  return ref
}

/** Breaks a word in two so the can can stand in the gap. */
const halve = (w: string): [string, string] => { const s = w.replace(' ', ''), n = Math.floor(s.length / 2); return [s.slice(0, n), s.slice(n)] }

/** Two lines of type, each torn open around the can. --j counts letters outwards from the can. */
export function Torn({ rows, className = '', height }: { rows: [string, string][]; className?: string; height: () => number }) {
  const ref = useFit(rows.join(), () => phone() ? { w: vw() * 0.9, h: height() } : { w: vw() / 2 - innerHeight * 0.17 - Math.max(20, vw() * 0.028), h: height() })
  return (
    <div className={`torn ${className}`} ref={ref} aria-hidden>
      {rows.map((r, i) => (
        <div className="torn-row" data-fit="split" key={i} style={{ '--row': i } as React.CSSProperties}>
          {r.map((half, s) => (
            <span className={s ? 'r' : 'l'} data-part={half} key={s}>
              {[...half].map((ch, k) => <i key={k} style={{ '--j': s ? k : half.length - 1 - k } as React.CSSProperties}>{ch}</i>)}
            </span>
          ))}
        </div>
      ))}
    </div>
  )
}

const heroRow = () => innerHeight * (phone() ? 0.118 : 0.31)

/** The flavour name. The old one is thrown clear while the new one is shoved out from behind the can. */
export function HeroName({ drink }: { drink: Drink }) {
  const [out, setOut] = useState<Drink | null>(null)
  const last = useRef(drink)
  useEffect(() => {
    if (last.current === drink) return
    setOut(last.current)
    last.current = drink
    const t = setTimeout(() => setOut(null), 560)
    return () => clearTimeout(t)
  }, [drink])
  return (
    <h1 className="hero-name" aria-label={drink.name.join(' ')}>
      {out && out !== drink && <div key={`out-${out.id}`} style={{ color: out.ink }}><Torn className="leaving" rows={out.name.map(halve)} height={heroRow} /></div>}
      <div key={drink.id}><Torn className="arriving" rows={drink.name.map(halve)} height={heroRow} /></div>
    </h1>
  )
}

export function TasteWords({ words }: { words: [string, string] }) {
  const ref = useFit(words.join(), () => ({ w: vw() * 0.94, h: innerHeight * (phone() ? 0.17 : 0.31) }))
  return (
    <h2 className="taste-words" aria-label={words.join(' and ')}>
      <div ref={ref} aria-hidden>
        {words.map((w, i) => (
          <div data-fit key={i}><span data-part={w}>{[...w].map((ch, k) => <i key={k} style={{ '--i': k } as React.CSSProperties}>{ch === ' ' ? '\u00a0' : ch}</i>)}</span></div>
        ))}
      </div>
    </h2>
  )
}

/** Words that climb out of their own line as the section's --q passes `at`. */
export function Rise({ text, at = 0, step = 0.012, as: Tag = 'p', className = '' }: { text: string; at?: number; step?: number; as?: 'p' | 'h2'; className?: string }) {
  return (
    <Tag className={`rise ${className}`} aria-label={text}>
      {text.split(' ').map((w, i) => <span key={i} aria-hidden style={{ '--at': at + i * step } as React.CSSProperties}><i>{w}</i> </span>)}
    </Tag>
  )
}
