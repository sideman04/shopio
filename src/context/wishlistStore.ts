import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { Product } from '@/types'

/**
 * Wishlist store — mirrors the `wishlists` join table (user_id + product_id).
 * Persisted locally so the wishlist behaves consistently across refreshes.
 */

interface WishlistState {
  entries: Array<{ productId: number; addedAt: string }>
  hydration: 'pending' | 'ready' | 'error'
  hydrationError: string | null
  setEntries: (entries: Array<{ productId: number; addedAt: string }>) => void
  setHydration: (state: 'pending' | 'ready' | 'error', error?: string | null) => void
  toggle: (product: Product | number) => void
  add: (productId: number) => void
  remove: (productId: number) => void
  clear: () => void
  has: (productId: number) => boolean
  ids: () => number[]
}

export const useWishlistStore = create<WishlistState>()(
  persist(
    (set, get) => ({
      entries: [],
      hydration: 'pending',
      hydrationError: null,

      setEntries(entries) {
        set({ entries, hydration: 'ready', hydrationError: null })
      },

      setHydration(hydration, hydrationError = null) {
        set({ hydration, hydrationError })
      },

      toggle(product) {
        const productId = typeof product === 'number' ? product : product.id
        const exists = get().entries.some((e) => e.productId === productId)
        if (exists) {
          set({ entries: get().entries.filter((e) => e.productId !== productId) })
        } else {
          set({ entries: [{ productId, addedAt: new Date().toISOString() }, ...get().entries] })
        }
      },

      add(productId) {
        if (get().entries.some((e) => e.productId === productId)) return
        set({ entries: [{ productId, addedAt: new Date().toISOString() }, ...get().entries] })
      },

      remove(productId) {
        set({ entries: get().entries.filter((e) => e.productId !== productId) })
      },

      clear() {
        set({ entries: [], hydration: 'ready', hydrationError: null })
      },

      has(productId) {
        return get().entries.some((e) => e.productId === productId)
      },

      ids() {
        return get().entries.map((e) => e.productId)
      },
    }),
    {
      name: 'shopio.wishlist',
      partialize: (state) => ({ entries: state.entries }),
    },
  ),
)

export function useWishlistCount() {
  return useWishlistStore((s) => s.entries.length)
}

export function useIsWishlisted(productId: number) {
  return useWishlistStore((s) => s.entries.some((e) => e.productId === productId))
}
