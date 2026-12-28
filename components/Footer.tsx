'use client'
import { DRINKS, fullName } from '@/lib/drinks'
import { useStore } from '@/lib/store'

/** The whole range, lined up. Each can sits on its own spring, driven by the frame loop in Experience. */
export default function Footer({ toTop }: { toTop: () => void }) {
  const pick = (i: number) => useStore.getState().setActive(i)
  return (
    <footer className="foot" data-section="footer">
      <div className="crowd">
        {DRINKS.map((d, i) => (
          <button key={d.id} data-peek={i} aria-label={`Back to the top with ${fullName(d)}`}
            onPointerEnter={(e) => e.pointerType === 'mouse' && pick(i)} onFocus={(e) => e.target.matches(':focus-visible') && pick(i)} onClick={() => { pick(i); toTop() }}>
            <img src={`/cans/${d.id}.webp`} width={250} height={625} alt="" draggable={false} />
          </button>
        ))}
      </div>
      <div className="foot-base">
        <p>An unofficial fan concept, made for practice. Not affiliated with or endorsed by Monster Energy Company. The logo, can designs and product names belong to their owner.</p>
        <p>High caffeine content. Not recommended for children, or for anyone pregnant or sensitive to caffeine.</p>
      </div>
    </footer>
  )
}
