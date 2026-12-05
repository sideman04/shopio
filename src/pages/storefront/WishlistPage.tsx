import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Heart, Share2, ShoppingCart, Trash2 } from 'lucide-react'
import { ProductGrid } from '@/components/products/ProductGrid'
import { Breadcrumbs } from '@/components/ui/Breadcrumbs'
import { Button } from '@/components/ui/Button'
import { EmptyState } from '@/components/ui/EmptyState'
import { ConfirmDialog } from '@/components/ui/Drawer'
import { useCatalogStore } from '@/context/catalogStore'
import { useWishlistStore } from '@/context/wishlistStore'
import { useIsAuthenticated } from '@/context/authStore'
import { cartService, productService } from '@/services'
import { toast } from '@/context/uiStore'
import { LoadError } from '@/components/ui/LoadError'
import { WishlistSkeleton } from '@/components/ui/Skeleton'

/** Saved products. Adding to cart keeps the item in the wishlist. */
export default function WishlistPage() {
  const { t } = useTranslation()
  const entries = useWishlistStore((s) => s.entries)
  const clear = useWishlistStore((s) => s.clear)
  const products = useCatalogStore((s) => s.products)
  const authenticated = useIsAuthenticated()
  const hydration = useWishlistStore((s) => s.hydration)
  const hydrationError = useWishlistStore((s) => s.hydrationError)
  const setHydration = useWishlistStore((s) => s.setHydration)
  const [confirmClear, setConfirmClear] = useState(false)

  const saved = useMemo(
    () =>
      entries
        .map((entry) => products.find((p) => p.id === entry.productId))
        .filter((p): p is NonNullable<typeof p> => Boolean(p)),
    [entries, products],
  )

  const retryWishlist = () => {
    setHydration('pending')
    void cartService.fetchWishlist().then(
      () => setHydration('ready'),
      (error: unknown) =>
        setHydration('error', error instanceof Error ? error.message : t('wishlist.loadError')),
    )
  }

  if (authenticated && hydration === 'pending' && saved.length === 0) {
    return <WishlistSkeleton />
  }

  const addAllToCart = async () => {
    let added = 0
    for (const product of saved) {
      const full =
        product.variants.length > 0
          ? product
          : await productService.getProductBySlug(product.slug)
      if (!full) continue
      const variant = full.variants.find((v) => v.isDefault) ?? full.variants[0]
      if (!variant || variant.stock <= 0) continue
      try {
        await cartService.addToCart(full, variant, 1)
        added += 1
      } catch {
        // Skip lines that became unavailable; the rest still get added.
      }
    }
    if (added === 0) {
      toast.warning(t('wishlist.nothingToAdd'), t('wishlist.nothingToAddDescription'))
    } else {
      toast.success(t('wishlist.addedToCart'), t('wishlist.movedToCart', { count: added }), {
        label: t('wishlist.viewCart'),
        href: '/cart',
      })
    }
  }

  const handleClear = async () => {
    try {
      for (const entry of entries) {
        await cartService.removeFromWishlist(entry.productId)
      }
      if (!authenticated) clear()
      setConfirmClear(false)
      toast.success(t('wishlist.cleared'), t('wishlist.clearedDescription'))
    } catch (error) {
      toast.error(t('wishlist.couldNotClear'), error instanceof Error ? error.message : t('errors.networkRetry'))
    }
  }

  return (
    <div>
      <div className="border-b border-ink-200 bg-sand-50">
        <div className="container-page py-8 sm:py-10">
          <Breadcrumbs items={[{ label: t('wishlist.breadcrumb') }]} />
          <div className="mt-4 flex flex-wrap items-end justify-between gap-4">
            <div>
              <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{t('wishlist.title')}</h1>
              <p className="mt-2 text-sm text-ink-600">
                {t('wishlist.savedProducts', { count: saved.length })} ·{' '}
                {authenticated ? t('wishlist.synced') : t('wishlist.device')}
              </p>
            </div>
            {saved.length > 0 && (
              <div className="flex flex-wrap gap-2">
                <Button onClick={addAllToCart}>
                  <ShoppingCart className="h-4 w-4" />
                  {t('wishlist.addAll')}
                </Button>
                <Button variant="outline" onClick={async () => {
                  const url = new URL('/wishlist', window.location.origin)
                  entries.forEach((entry) => url.searchParams.append('product', String(entry.productId)))
                  if (navigator.share) await navigator.share({ title: 'My RAGIZE wishlist', url: url.toString() })
                  else await navigator.clipboard.writeText(url.toString())
                  toast.success('Wishlist link ready', 'The share link is available for this wishlist.')
                }}>
                  <Share2 className="h-4 w-4" /> Share
                </Button>
                <Button variant="outline" onClick={() => setConfirmClear(true)}>
                  <Trash2 className="h-4 w-4" />
                  {t('wishlist.clear')}
                </Button>
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="container-page py-8">
        {authenticated && hydration === 'error' && saved.length > 0 && (
          <LoadError
            className="mb-6"
            title={t('wishlist.refreshError')}
            message={hydrationError ?? t('wishlist.staleMessage')}
            onRetry={retryWishlist}
          />
        )}
        {authenticated && hydration === 'error' && saved.length === 0 ? (
          <LoadError
            title={t('wishlist.loadError')}
            message={hydrationError ?? t('errors.networkRetry')}
            onRetry={retryWishlist}
          />
        ) : saved.length === 0 && entries.length > 0 ? (
          <EmptyState
            icon={<Heart className="h-5 w-5" />}
            title={t('wishlist.savedUnavailable')}
            description={t('wishlist.savedUnavailableDescription')}
            action={{ label: t('wishlist.browseProducts'), to: '/shop' }}
          />
        ) : saved.length === 0 ? (
          <EmptyState
            icon={<Heart className="h-5 w-5" />}
            title={t('wishlist.emptyTitle')}
            description={t('wishlist.emptyDescription')}
            action={{ label: t('wishlist.browseProducts'), to: '/shop' }}
            secondaryAction={{ label: t('wishlist.viewCategories'), to: '/categories' }}
          />
        ) : (
          <>
            <ProductGrid products={saved} columns={4} />
            <div className="mt-10 flex flex-wrap items-center justify-between gap-4 rounded-card border border-ink-200 bg-white p-5 shadow-card">
              <p className="text-sm text-ink-500">
                {t('wishlist.priceNotice')}
              </p>
              <Button variant="outline" to="/shop">
                {t('wishlist.continueShopping')}
              </Button>
            </div>
          </>
        )}
      </div>

      <ConfirmDialog
        open={confirmClear}
        onClose={() => setConfirmClear(false)}
        onConfirm={handleClear}
        title={t('wishlist.confirmTitle')}
        description={
          authenticated
            ? t('wishlist.confirmAccount')
            : t('wishlist.confirmDevice')
        }
        confirmLabel={t('wishlist.clear')}
        tone="danger"
      />
    </div>
  )
}
