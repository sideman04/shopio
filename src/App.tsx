import { useEffect, useLayoutEffect } from 'react'
import { BrowserRouter } from 'react-router-dom'
import { MotionConfig } from 'motion/react'
import { AppRoutes } from '@/app/router'
import { bootstrap } from '@/app/bootstrap'
import { InstallPrompt } from '@/components/pwa/InstallPrompt'
import { NetworkStatus } from '@/components/pwa/NetworkStatus'
import { CookieConsentManager } from '@/components/privacy/CookieConsentManager'
import { CookieConsentProvider } from '@/context/CookieConsentContext'
import { LanguageGate } from '@/components/i18n/LanguageGate'
import { LanguageAnnouncer } from '@/components/i18n/LanguageAnnouncer'
import { RouteSeo } from '@/components/seo/RouteSeo'
import { OnboardingCoordinator } from '@/components/onboarding/OnboardingCoordinator'
import { platformSettingsService } from '@/services'
import { usePlatformSettingsStore } from '@/context/platformSettingsStore'
import { ThemeProvider } from '@/context/ThemeContext'

/**
 * Application root. Routes render immediately; session restoration and
 * background data hydration run independently.
 */
export default function App() {
  useLayoutEffect(() => {
    document.getElementById('app-boot')?.remove()
  }, [])

  useEffect(() => {
    void bootstrap()
    void platformSettingsService.fetchPlatformSettings().catch((error) => {
      const message = error instanceof Error ? error.message : 'Unknown error'
      usePlatformSettingsStore.getState().setLoadError(message)
      console.error('[RAGIZE] Could not load public platform settings:', error)
    })
  }, [])

  return (
    <ThemeProvider>
      <BrowserRouter>
        <MotionConfig reducedMotion="user">
          <CookieConsentProvider>
            <OnboardingCoordinator />
            <RouteSeo />
            <NetworkStatus />
            <AppRoutes />
            <InstallPrompt />
            <CookieConsentManager />
            <LanguageGate />
            <LanguageAnnouncer />
          </CookieConsentProvider>
        </MotionConfig>
      </BrowserRouter>
    </ThemeProvider>
  )
}
