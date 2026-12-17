import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'
import { useOnboardingStore } from '@/context/onboardingStore'

export function OnboardingCoordinator() {
  const location = useLocation()
  const recordPageView = useOnboardingStore((state) => state.recordPageView)
  const tickActiveSecond = useOnboardingStore((state) => state.tickActiveSecond)
  const initialize = useOnboardingStore((state) => state.initialize)

  useEffect(() => {
    initialize()
  }, [initialize])

  useEffect(() => {
    recordPageView(location.pathname)
  }, [location.pathname, recordPageView])

  useEffect(() => {
    const interval = window.setInterval(tickActiveSecond, 1000)
    return () => window.clearInterval(interval)
  }, [tickActiveSecond])

  return null
}
