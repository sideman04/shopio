import { create } from 'zustand'
import type { Product } from '@/types'

interface CompareState {
  products: Product[]
  add: (product: Product) => boolean
  remove: (productId: number) => void
  clear: () => void
}

export const useCompareStore = create<CompareState>((set, get) => ({
  products: [],
  add: (product) => {
    const current = get().products
    if (current.some((item) => item.id === product.id)) return false
    if (current.length >= 4) return false
    set({ products: [...current, product] })
    return true
  },
  remove: (productId) => set({ products: get().products.filter((product) => product.id !== productId) }),
  clear: () => set({ products: [] }),
}))
