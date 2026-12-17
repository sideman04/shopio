import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { Store } from 'lucide-react'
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
 * Seller name shown on product listings. Rendered as a link to the seller's
 * public store profile whenever a profile path is known; otherwise the name
 * is shown as plain text (never a dead/broken link).
 */
export function SellerLink({ product, className }: SellerLinkProps) {
  const { t } = useTranslation()
  const name = product.sellerName?.trim()
  if (!name) return null

  const href = sellerProfileHref(product)
  const content = (
    <>
      <span aria-hidden="true" className="inline-flex shrink-0 items-center">
        {product.sellerLogoUrl ? (
          <Avatar name={name} src={product.sellerLogoUrl} size="xs" className="h-4 w-4" />
        ) : (
          <Store className="h-3.5 w-3.5 text-ink-400" />
        )}
      </span>
      <span className="truncate">{name}</span>
    </>
  )
  const classes = cn(
    'inline-flex max-w-full min-w-0 items-center gap-1.5 text-[11px] font-medium uppercase tracking-wide text-ink-500',
    href &&
      'rounded-sm transition-colors hover:text-ink hover:underline hover:underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink/70',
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
