import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { ChevronRight } from 'lucide-react'
import type { Product } from '@/types'
import { cn } from '@/lib/utils'
import { Avatar } from '@/components/ui/Avatar'

/**
 * Public seller-profile URL for a product (`/store/:slug`).
 *
 * Prefers the seller slug. Falls back to a same-site `storeUrl` path only —
 * an empty slug must never produce a broken `/store/` link, and an arbitrary
 * external URL from catalogue data must never be rendered as a shop link.
 */
export function sellerProfileHref(product: Pick<Product, 'sellerSlug' | 'storeUrl'>): string | undefined {
  const slug = product.sellerSlug?.trim()
  if (slug) return `/store/${encodeURIComponent(slug)}`

  const storeUrl = product.storeUrl?.trim()
  if (storeUrl && storeUrl.startsWith('/') && !storeUrl.startsWith('//')) return storeUrl

  return undefined
}

interface SellerLinkProps {
  product: Product
  className?: string
}

/**
 * Seller pill shown on product listings: store avatar (logo, or generated
 * initials), seller name and a chevron affordance. Rendered as a link to the
 * seller's public store profile whenever a profile path is known; otherwise
 * the same pill is shown without link styling (never a dead/broken link).
 */
export function SellerLink({ product, className }: SellerLinkProps) {
  const { t } = useTranslation()
  const name = product.sellerName?.trim()
  if (!name) return null

  const href = sellerProfileHref(product)
  const content = (
    <>
      <span aria-hidden="true" className="inline-flex shrink-0 items-center">
        <Avatar
          name={name}
          src={product.sellerLogoUrl}
          size="xs"
          className="h-6 w-6 shadow-sm ring-2 ring-white"
        />
      </span>
      <span className="min-w-0 flex-1 truncate text-[13px] font-semibold leading-tight text-ink-800">
        <span className="sr-only">{t('product.soldBy')}: </span>
        <span
          className={cn(
            href &&
              'group-hover/seller:underline group-hover/seller:decoration-gold-500 group-hover/seller:decoration-2 group-hover/seller:underline-offset-2',
          )}
        >
          {name}
        </span>
      </span>
      {href && (
        <ChevronRight
          aria-hidden="true"
          className="h-3.5 w-3.5 shrink-0 text-ink-300 transition duration-200 group-hover/seller:translate-x-0.5 group-hover/seller:text-ink-600"
        />
      )}
    </>
  )
  const classes = cn(
    'group/seller inline-flex max-w-full min-w-0 items-center gap-2 rounded-full border border-ink-100 bg-sand-50 py-1 pl-1 pr-2.5',
    href
      ? 'transition duration-200 hover:border-ink-200 hover:bg-white hover:shadow-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink/70 focus-visible:ring-offset-2'
      : 'bg-sand-50/60',
    className,
  )

  if (!href) {
    return (
      <span className={classes} title={name}>
        {content}
      </span>
    )
  }

  return (
    <Link
      to={href}
      className={classes}
      title={name}
      aria-label={t('product.viewSellerProfile', { name })}
      onClick={(event) => event.stopPropagation()}
    >
      {content}
    </Link>
  )
}
