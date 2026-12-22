import { Outlet, useLocation } from 'react-router-dom'
import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { Header } from '@/components/navigation/Header'
import { Footer } from '@/components/navigation/Footer'
import { Toaster } from '@/components/ui/Toaster'
import { PageTransition } from './PageTransition'
import { categoryService, catalogService } from '@/services'
import { usePlatformSettingsStore } from '@/context/platformSettingsStore'
import { Alert } from '@/components/ui/Alert'

/**
 * Public storefront shell: announcement bar, header, page content and footer.
 * Every shopper-facing route renders inside this layout.
 */
export function StorefrontLayout() {
  const { t } = useTranslation()
  const { pathname, hash } = useLocation()
  const maintenanceMode = usePlatformSettingsStore((s) => s.settings.maintenanceMode)

  useEffect(() => {
    void categoryService.listCategories({ status: 'active' }).catch((error) => {
      console.error('[RAGIZE] Could not load storefront categories:', error)
    })
    void catalogService.fetchBanners().catch((error) => {
      console.error('[RAGIZE] Could not load storefront banners:', error)
    })
  }, [])

  // Deep-link anchors (e.g. /sell#payouts) scroll to their target; otherwise
  // each page starts at the top.
  useEffect(() => {
    if (hash) {
      const target = document.getElementById(hash.slice(1))
      if (target) {
        target.scrollIntoView({ behavior: 'auto', block: 'start' })
        return
      }
    }
    window.scrollTo({ top: 0, behavior: 'auto' })
  }, [pathname, hash])

  return (
    <div className="flex min-h-screen flex-col bg-white">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-[100] focus:rounded-lg focus:bg-ink focus:px-4 focus:py-2 focus:text-sm focus:text-white"
      >
        {t('common.aria.skipToContent')}
      </a>

      <Header />
      {maintenanceMode && (
        <div className="container-page pt-4">
          <Alert tone="warning" title="Maintenance mode">
            The storefront is temporarily read-only. Checkout and account changes are unavailable.
          </Alert>
        </div>
      )}

      <main id="main" className="flex-1 pb-[calc(4rem+env(safe-area-inset-bottom))] md:pb-0">
        <PageTransition>
          <Outlet />
        </PageTransition>
      </main>

      <Footer />
      <Toaster />
    </div>
  )
}
