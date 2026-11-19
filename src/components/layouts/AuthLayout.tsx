import { Link, Outlet } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { ArrowLeft, ShieldCheck } from 'lucide-react'
import { Logo } from '@/components/navigation/Logo'
import { CookieSettingsButton } from '@/components/privacy/CookieSettingsButton'
import { Toaster } from '@/components/ui/Toaster'
import { LanguageSwitcher } from '@/components/i18n/LanguageSwitcher'
import { PageTransition } from './PageTransition'

/**
 * Shell for the authentication pages. A calm, centred card on a warm neutral
 * canvas, with a clear route back to the storefront.
 */
export function AuthLayout() {
  const { t } = useTranslation()
  return (
    <div className="flex min-h-screen flex-col bg-sand-50">
      <header className="border-b border-ink-200/70 bg-white/70 backdrop-blur">
        <div className="container-page flex h-16 items-center justify-between">
          <Logo />
          <div className="flex items-center gap-1">
            <LanguageSwitcher variant="compact" />
            <Link
              to="/"
              className="inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-ink-600 transition hover:bg-ink-100 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink/70"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              {t('auth.backToStore')}
            </Link>
          </div>
        </div>
      </header>

      <main className="flex flex-1 items-center justify-center px-4 py-8 sm:py-10">
        <div className="w-full max-w-md">
          <PageTransition>
            <Outlet />
          </PageTransition>
        </div>
      </main>

      <footer className="border-t border-ink-200/70 py-5">
        <div className="container-page flex flex-wrap items-center justify-between gap-3 text-xs text-ink-500">
          <div className="flex flex-wrap items-center gap-4">
            <p>{t('app.copyright', { year: new Date().getFullYear() })}</p>
            <CookieSettingsButton className="rounded text-xs text-ink-500 underline underline-offset-2 transition-colors hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink/70" />
          </div>
          <p className="inline-flex items-center gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            {t('auth.sessionNotice')}
          </p>
        </div>
      </footer>

      <Toaster />
    </div>
  )
}
