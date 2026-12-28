'use client'
import paths from '@/public/logo/paths.json'

const [X, Y, W, H] = paths.viewBox
/** The three marks of the logo, as x-ranges, so each one can fill on its own. */
export const MARKS = [[X, X + 388], [X + 388, X + 688], [X + 688, X + W]] as const

export function Claw({ className, title }: { className?: string; title?: string }) {
  return (
    <svg className={className} viewBox={paths.viewBox.join(' ')} role={title ? 'img' : undefined} aria-label={title} aria-hidden={title ? undefined : true}>
      <path fill="#0a0d08" fillRule="evenodd" d={paths.outline} />
      <path fill="#86df10" fillRule="evenodd" d={paths.claw} />
    </svg>
  )
}

/** The logo as a gauge. Set each mark's level from outside: rect[data-mark] y/height. */
export function ClawMeter({ id, className }: { id: string; className?: string }) {
  return (
    <svg className={className} viewBox={paths.viewBox.join(' ')} aria-hidden>
      <defs>
        <clipPath id={id}>
          {MARKS.map(([a, b], i) => <rect key={i} data-mark={i} x={a} width={b - a} y={Y + H} height={0} />)}
        </clipPath>
      </defs>
      <path className="meter-empty" fillRule="evenodd" d={paths.claw} />
      <path className="meter-full" fillRule="evenodd" d={paths.claw} clipPath={`url(#${id})`} />
    </svg>
  )
}

export function setMark(rect: SVGRectElement | null, level: number) {
  if (!rect) return
  rect.setAttribute('y', String(Y + H * (1 - level)))
  rect.setAttribute('height', String(H * level))
}
