'use client'
import { forwardRef } from 'react'
import { byId, fullName } from '@/lib/drinks'
import { MAX_CANS, cartCount, useStore } from '@/lib/store'

const Cart = forwardRef<HTMLDialogElement>(function Cart(_, ref) {
  const cart = useStore((s) => s.cart)
  const before = useStore((s) => s.before)
  const { add, setQty, clear, undo } = useStore.getState()
  const rows = Object.entries(cart)
  const n = cartCount(cart)
  return (
    <dialog className="cart" ref={ref} aria-labelledby="cart-title" data-lenis-prevent onClick={(e) => e.target === e.currentTarget && e.currentTarget.close()}>
      <div className="cart-in">
        <header>
          <h2 id="cart-title">{n ? `${n} ${n === 1 ? 'can' : 'cans'}` : 'Cart'}</h2>
          <form method="dialog"><button className="btn-text">Close</button></form>
        </header>
        {rows.length === 0 && <p>Your cart is empty. Add a flavour from the top of the page, or raid the cooler.</p>}
        <ul>
          {rows.map(([id, q]) => {
            const name = fullName(byId(id))
            return (
              <li key={id}>
                <img src={`/cans/${id}.webp`} width={250} height={625} alt="" />
                <div>
                  <span>{name}</span>
                  <div className="qty">
                    <button onClick={() => add(id, -1)} aria-label={`Take out one ${name}`}>−</button>
                    <input key={q} type="number" inputMode="numeric" min={0} max={MAX_CANS} defaultValue={q} aria-label={`How many ${name}`}
                      onFocus={(e) => e.target.select()} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur() } }}
                      onBlur={(e) => { const v = e.target.value.trim(); e.target.value = String(v === '' ? q : setQty(id, Number(v))) }} />
                    <button onClick={() => add(id, 1)} disabled={n >= MAX_CANS} aria-label={`Add one ${name}`}>+</button>
                  </div>
                </div>
                <button className="remove" onClick={() => setQty(id, 0)} aria-label={`Remove all ${name}`}>Remove</button>
              </li>
            )
          })}
        </ul>
        <div className="cart-foot">
          {before && <button className="btn-text" onClick={undo}>Undo</button>}
          {n > 0 && <button className="btn-text" onClick={clear}>Empty the cart</button>}
        </div>
        <p className="fine">{n >= MAX_CANS ? `The cart holds up to ${MAX_CANS} cans. ` : ''}This is a fan concept, so nothing here is for sale and there is no checkout.</p>
      </div>
    </dialog>
  )
})
export default Cart
