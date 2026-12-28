import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { DRINKS } from './drinks'

/** Room in the tank. High enough to go wild, low enough for a phone to simulate. */
export const MAX_CANS = 120

export type CartMap = Record<string, number>
export const cartCount = (c: CartMap) => Object.values(c).reduce((a, b) => a + b, 0)

type State = {
  active: number
  dir: 1 | -1
  cart: CartMap
  /** The cart as it was before the last removal, for Undo. */
  before: CartMap | null
  setActive: (i: number, dir?: 1 | -1) => void
  step: (d: 1 | -1) => void
  /** Sets how many of one flavour are in the cart. Returns how many it could fit. */
  setQty: (id: string, n: number) => number
  add: (id: string, n?: number) => number
  clear: () => void
  undo: () => void
}

export const useStore = create<State>()(
  persist(
    (set, get) => ({
      active: 0,
      dir: 1,
      cart: {},
      before: null,
      setActive: (i, dir) => {
        const { active } = get()
        if (i !== active) set({ active: i, dir: dir ?? (i > active ? 1 : -1) })
      },
      step: (d) => get().setActive((get().active + d + DRINKS.length) % DRINKS.length, d),
      setQty: (id, want) => {
        const { cart } = get(), had = cart[id] ?? 0
        const n = Math.max(0, Math.min(Math.floor(want) || 0, had + MAX_CANS - cartCount(cart)))
        if (n === had) return n
        const next = { ...cart }
        if (n) next[id] = n
        else delete next[id]
        set({ cart: next, before: n < had ? cart : null })
        return n
      },
      add: (id, n = 1) => get().setQty(id, (get().cart[id] ?? 0) + n),
      clear: () => { const { cart } = get(); if (cartCount(cart)) set({ cart: {}, before: cart }) },
      undo: () => { const { before } = get(); if (before) set({ cart: before, before: null }) },
    }),
    { name: 'unleash-cart', partialize: (s) => ({ cart: s.cart }), skipHydration: true },
  ),
)
