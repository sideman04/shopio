import { useEffect, useState } from 'react'
import type { Banner } from '@/types'

const ROTATION_INTERVAL_MS = 8000

export function useBannerRotation(banners: Banner[]) {
  const [index, setIndex] = useState(0)
  const [paused, setPaused] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  )

  useEffect(() => {
    setIndex(0)
  }, [banners])

  useEffect(() => {
    if (banners.length < 2 || paused) return
    const timer = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return
      setIndex((current) => (current + 1) % banners.length)
    }, ROTATION_INTERVAL_MS)
    return () => window.clearInterval(timer)
  }, [banners.length, paused])

  const select = (nextIndex: number) => {
    setIndex(Math.max(0, Math.min(nextIndex, banners.length - 1)))
  }

  return {
    banner: banners[index] ?? null,
    index,
    count: banners.length,
    select,
    paused,
    togglePaused: () => setPaused((current) => !current),
    previous: () => select(index === 0 ? banners.length - 1 : index - 1),
    next: () => select((index + 1) % banners.length),
  }
}
