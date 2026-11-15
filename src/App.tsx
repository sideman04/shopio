import { useEffect } from 'react'
import { BrowserRouter } from 'react-router-dom'
import { AppRoutes } from '@/app/router'
import { bootstrap } from '@/app/bootstrap'
import { InstallPrompt } from '@/components/pwa/InstallPrompt'
import { NetworkStatus } from '@/components/pwa/NetworkStatus'
import { CookieConsentManager } from '@/components/privacy/CookieConsentManager'
import { CookieConsentProvider } from '@/context/CookieConsentContext'

/**
 * Application root. Routes render immediately; session restoration and
 * background data hydration run independently.
 */
export default function App() {
  useEffect(() => {
    void bootstrap()
  }, [])

  return (
    <BrowserRouter>
      <CookieConsentProvider>
        <NetworkStatus />
        <AppRoutes />
        <InstallPrompt />
        <CookieConsentManager />
      </CookieConsentProvider>
    </BrowserRouter>
  )
}
