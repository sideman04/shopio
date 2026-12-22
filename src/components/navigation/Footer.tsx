import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { Download, Mail, MapPin, Phone, Send } from 'lucide-react'
import { useAuthStore, useInstallStore, useOnboardingStore } from '@/context'
import { CookieSettingsButton } from '@/components/privacy/CookieSettingsButton'
import { Logo } from './Logo'
import { usePlatformSettingsStore } from '@/context/platformSettingsStore'

interface FooterLink {
  label: string
  to: string
}

export function Footer() {
  const { t } = useTranslation()
  const user = useAuthStore((s) => s.session?.user ?? null)
  const isSeller = Boolean(user?.roles.includes('seller'))
  const isCustomer = Boolean(user?.roles.includes('customer'))
  const openPwa = useOnboardingStore((s) => s.openPwa)
  const isStandalone = useInstallStore((s) => s.isStandalone)
  const supportEmail = usePlatformSettingsStore((s) => s.settings.general.supportEmail)
  const supportPhone = usePlatformSettingsStore((s) => s.settings.general.supportPhone)
  const country = usePlatformSettingsStore((s) => s.settings.general.country)
  const siteName = usePlatformSettingsStore((s) => s.settings.general.siteName)
  const countryName = new Intl.DisplayNames(['en'], { type: 'region' }).of(country) ?? country

  const supportLinks: FooterLink[] = [
    { label: t('footer.contactUs'), to: '/contact' },
    { label: t('footer.helpFaq'), to: '/faq' },
    { label: t('footer.shippingReturns'), to: '/shipping-returns' },
    isCustomer
      ? { label: t('footer.yourOrders'), to: '/account/orders' }
      : { label: t('footer.signIn'), to: '/login' },
    { label: t('footer.wishlist'), to: '/wishlist' },
  ]

  const companyLinks: FooterLink[] = [
    { label: t('footer.aboutUs'), to: '/about' },
    { label: t('footer.shopAll'), to: '/shop' },
    { label: t('footer.categories'), to: '/categories' },
    { label: t('footer.privacyPolicy'), to: '/privacy-policy' },
    { label: t('footer.cookiePolicy'), to: '/cookie-policy' },
    { label: t('footer.terms'), to: '/terms' },
  ]

  const sellerLinks: FooterLink[] = [
    { label: t('footer.startSelling'), to: '/become-a-seller' },
    isSeller
      ? { label: t('footer.sellerDashboard'), to: '/seller/dashboard' }
      : { label: t('footer.becomeSeller'), to: '/seller/register' },
    { label: t('footer.payoutsFees'), to: '/become-a-seller#payouts' },
  ]

  const columns: Array<{ title: string; links: FooterLink[]; company?: boolean }> = [
    { title: t('footer.customerSupport'), links: supportLinks },
    { title: t('footer.company'), links: companyLinks, company: true },
    { title: t('footer.sellOn'), links: sellerLinks },
  ]

  return (
    <footer className="mt-auto border-t border-ink-200 bg-white">
      <div className="container-page py-12 lg:py-16">
        <div className="grid gap-10 lg:grid-cols-[1.4fr_repeat(3,1fr)]">
          <div>
            <Logo />
            <p className="mt-4 max-w-xs text-sm leading-relaxed text-ink-500">
              {t('footer.description')}
            </p>

            <ul className="mt-5 space-y-2.5 text-sm text-ink-600">
              <li className="flex items-center gap-2.5">
                <Mail className="h-4 w-4 shrink-0 text-ink-400" aria-hidden="true" />
                <a
                  href={`mailto:${supportEmail}`}
                  className="rounded transition-colors hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink/70"
                >
                  {supportEmail}
                </a>
              </li>
              <li className="flex items-center gap-2.5">
                <Phone className="h-4 w-4 shrink-0 text-ink-400" aria-hidden="true" />
                <a href={`tel:${supportPhone.replace(/[^\d+]/g, '')}`} className="rounded transition-colors hover:text-ink">
                  {supportPhone}
                </a>
              </li>
              <li className="flex items-start gap-2.5">
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-ink-400" aria-hidden="true" />
                <span>{countryName}</span>
              </li>
            </ul>

            {!isStandalone && (
              <button
                type="button"
                onClick={openPwa}
                className="mt-5 inline-flex items-center gap-2 rounded-lg border border-ink-200 px-3 py-2 text-xs font-medium text-ink-600 transition hover:border-ink-400 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink/70"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                {t('footer.installApp')}
              </button>
            )}
          </div>

          {columns.map((column) => (
            <nav key={column.title} aria-label={column.title}>
              <h2 className="text-sm font-semibold text-ink">{column.title}</h2>
              <ul className="mt-4 space-y-2.5">
                {column.links.map((link) => (
                  <li key={link.label}>
                    <Link
                      to={link.to}
                      className="rounded text-sm text-ink-500 transition-colors hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink/70"
                    >
                      {link.label}
                    </Link>
                  </li>
                ))}
                {column.company && (
                  <li>
                    <CookieSettingsButton />
                  </li>
                )}
              </ul>
            </nav>
          ))}
        </div>

        <div className="mt-12 flex flex-col gap-4 border-t border-ink-200 pt-6 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs text-ink-500">
            {t('app.copyright', { year: new Date().getFullYear(), siteName })}
          </p>
          <p className="inline-flex items-center gap-2 text-xs text-ink-500">
            <Send className="h-3.5 w-3.5" aria-hidden="true" />
            {t('footer.pricesInTzs')}
          </p>
        </div>
      </div>
    </footer>
  )
}
