import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { cn } from '@/lib/utils'
import { usePlatformSettingsStore } from '@/context/platformSettingsStore'

const logoUrl = '/logo.png?v=20261215'

/**
 * Official RAGIZE logo, displayed on a transparent background.
 *
 * The source artwork is a transparent 3:2 navy/gold image. It is shown
 * contained (never distorted or replaced by a letter mark), compact on phones
 * and full-size on larger screens. The same component is used in the storefront
 * header, every dashboard sidebar/drawer, auth screens and the footer.
 */
export function Logo({
  className,
  variant = 'default',
  to = '/',
}: {
  className?: string
  variant?: 'default' | 'light'
  to?: string
}) {
  const { t } = useTranslation()
  const siteName = usePlatformSettingsStore((state) => state.settings.general.siteName)
  return (
    <Link
      to={to}
      className={cn(
        'inline-flex shrink-0 items-center rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink/70 focus-visible:ring-offset-2',
        className,
      )}
      aria-label={`${siteName} — ${t('nav.home')}`}
    >
      {/* Preserve the artwork's aspect ratio so the complete logo is shown. */}
      <span
        className="relative block aspect-[3/2] h-10 overflow-hidden sm:h-12"
        aria-hidden="true"
      >
        <img
          src={logoUrl}
          alt=""
          width={1536}
          height={1024}
          fetchPriority="high"
          className={cn('absolute inset-0 h-full w-full object-contain', variant === 'light' && 'brightness-110')}
        />
      </span>
      <span className="sr-only">{siteName}</span>
    </Link>
  )
}
