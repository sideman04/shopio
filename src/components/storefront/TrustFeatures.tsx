import { useTranslation } from 'react-i18next'
import { Heart, PackageCheck, Store } from 'lucide-react'
import { cn } from '@/lib/utils'

const FEATURES = [
  { icon: Store, title: 'independentSellers', description: 'independentSellersDescription' },
  { icon: Heart, title: 'saveFavourites', description: 'saveFavouritesDescription' },
  { icon: PackageCheck, title: 'orderUpdates', description: 'orderUpdatesDescription' },
]

/**
 * Storefront feature strip. Three compact features laid out horizontally on
 * desktop and stacked on mobile.
 */
export function TrustFeatures({ className }: { className?: string }) {
  const { t } = useTranslation()

  return (
    <section className={cn('container-page', className)} aria-label={t('home.trust.label')}>
      <ul className="grid gap-x-6 gap-y-5 sm:grid-cols-2 lg:grid-cols-3">
        {FEATURES.map(({ icon: Icon, title, description }) => (
          <li key={title} className="flex items-start gap-3.5">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-ink-50 text-ink">
              <Icon className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h3 className="text-sm font-semibold text-ink">{t(`home.trust.${title}`)}</h3>
              <p className="mt-1 text-sm leading-relaxed text-ink-500">{t(`home.trust.${description}`)}</p>
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
}
