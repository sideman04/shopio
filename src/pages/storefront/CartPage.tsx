import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Trans, useTranslation } from 'react-i18next'
import { ArrowRight, Tag, Trash2, Truck, X } from 'lucide-react'
import { Breadcrumbs } from '@/components/ui/Breadcrumbs'
import { Button } from '@/components/ui/Button'
import { EmptyState } from '@/components/ui/EmptyState'
import { Input } from '@/components/ui/Input'
import { QuantitySelector } from '@/components/ui/QuantitySelector'
import { SmartImage } from '@/components/ui/SmartImage'
import { formatCurrency } from '@/lib/utils'
import { cartService } from '@/services'
import { computeTotals, useCartStore } from '@/context/cartStore'
import { useIsAuthenticated } from '@/context/authStore'
import { toast } from '@/context/uiStore'
import { ShoppingCart } from 'lucide-react'
import { CartSkeleton } from '@/components/ui/Skeleton'
import { LoadError } from '@/components/ui/LoadError'
import { usePlatformSettingsStore } from '@/context/platformSettingsStore'

/** Shopping cart: line editing, coupon entry and the order summary. */
export default function CartPage() {
  const navigate = useNavigate()
  const { t } = useTranslation()
  const items = useCartStore((s) => s.items)
  const couponCode = useCartStore((s) => s.couponCode)
  const discount = useCartStore((s) => s.discount)
  const removeCoupon = useCartStore((s) => s.removeCoupon)
  const authenticated = useIsAuthenticated()
  const hydration = useCartStore((s) => s.hydration)
  const hydrationError = useCartStore((s) => s.hydrationError)
  const setHydration = useCartStore((s) => s.setHydration)
  const shippingSettings = usePlatformSettingsStore((s) => s.settings.shipping)

  const [code, setCode] = useState('')
  const [codeError, setCodeError] = useState<string | undefined>()

  const subtotal = items.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0)
  const totals = computeTotals(subtotal, discount, shippingSettings)
  const taxableSubtotal = Math.max(0, subtotal - discount)
  const remainingForFreeShipping = Math.max(0, shippingSettings.freeShippingThreshold - taxableSubtotal)
  const progress = shippingSettings.freeShippingThreshold > 0
    ? Math.min(100, (taxableSubtotal / shippingSettings.freeShippingThreshold) * 100)
    : 100

  const handleApply = async (event: React.FormEvent) => {
    event.preventDefault()
    const result = await cartService.applyCoupon(code.trim())
    if (!result.ok) {
      setCodeError(result.message)
      return
    }
    setCodeError(undefined)
    setCode('')
    toast.success(
      t('toast.couponApplied.title'),
      t('toast.couponApplied.description', {
        code: result.coupon?.code ?? code,
        amount: formatCurrency(result.discount),
      }),
    )
  }

  const handleCheckout = () => {
    if (!authenticated) {
      navigate('/login', { state: { from: '/checkout' } })
      return
    }
    navigate('/checkout')
  }

  const retryCart = () => {
    setHydration('pending')
    void cartService.fetchCart().then(
      () => setHydration('ready'),
      (error: unknown) =>
      setHydration('error', error instanceof Error ? error.message : t('cart.loadError')),
    )
  }

  if (authenticated && hydration === 'pending' && items.length === 0) {
    return <CartSkeleton />
  }

  if (items.length === 0) {
    if (authenticated && hydration === 'error') {
      return (
        <div className="container-page py-16">
          <LoadError
            title={t('cart.loadError')}
            message={hydrationError ?? t('errors.networkRetry')}
            onRetry={retryCart}
          />
        </div>
      )
    }

    return (
      <div className="container-page py-16">
        <EmptyState
          icon={<ShoppingCart className="h-5 w-5" />}
          title={t('cart.emptyTitle')}
          description={t('cart.emptyDescription')}
          action={{ label: t('cart.startShopping'), to: '/shop' }}
          secondaryAction={{ label: t('cart.viewCategories'), to: '/categories' }}
        />
      </div>
    )
  }

  return (
    <div aria-busy={authenticated && hydration === 'pending'}>
      {authenticated && hydration === 'error' && (
        <div className="container-page pt-6">
          <LoadError
            title={t('cart.refreshError')}
            message={hydrationError ?? t('cart.staleMessage')}
            onRetry={retryCart}
          />
        </div>
      )}
      <div className="border-b border-ink-200 bg-sand-50">
        <div className="container-page py-8 sm:py-10">
          <Breadcrumbs items={[{ label: t('nav.cart') }]} />
          <h1 className="mt-4 text-2xl font-bold tracking-tight sm:text-3xl">{t('cart.title')}</h1>
          <p className="mt-2 text-sm text-ink-600">
            {t('cart.lineItems', { count: items.length })}
          </p>
        </div>
      </div>

      <div className="container-page grid gap-10 py-8 lg:grid-cols-[1fr_360px]">
        {/* Line items */}
        <div>
          {/* Free-shipping progress */}
          <div className="mb-6 rounded-card border border-ink-200 bg-white p-4 shadow-card">
            <p className="flex items-center gap-2 text-sm text-ink-600">
              <Truck className="h-4 w-4 text-ink-400" aria-hidden="true" />
              {remainingForFreeShipping > 0 ? (
                <Trans
                  i18nKey="cart.freeShippingRemaining"
                  values={{ amount: formatCurrency(remainingForFreeShipping) }}
                  components={{ amount: <span className="font-semibold text-ink" /> }}
                />
              ) : (
                <span className="font-medium text-success-700">{t('cart.freeShippingUnlocked')}</span>
              )}
            </p>
            <span className="mt-3 block h-2 overflow-hidden rounded-full bg-ink-100">
              <span className="block h-full rounded-full bg-ink transition-all" style={{ width: `${progress}%` }} />
            </span>
          </div>

          <ul className="divide-y divide-ink-100 overflow-hidden rounded-card border border-ink-200 bg-white shadow-card">
            {items.map((item) => (
              <li key={item.variantId} className="flex gap-4 p-4 sm:p-5">
                <Link to={`/product/${item.slug}`} className="w-20 shrink-0 sm:w-24">
                  <SmartImage
                    src={item.imageUrl}
                    alt={item.name}
                    wrapperClassName="aspect-square rounded-lg"
                    fallbackLabel={item.name}
                  />
                </Link>

                <div className="flex min-w-0 flex-1 flex-col">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h2 className="line-clamp-2 text-sm font-medium text-ink sm:text-base">
                        <Link to={`/product/${item.slug}`} className="hover:underline">
                          {item.name}
                        </Link>
                      </h2>
                      <p className="mt-0.5 text-xs text-ink-500">
                        {item.variantName}
                        {item.sellerName && <> · {item.sellerName}</>}
                      </p>
                      <p className="mt-0.5 text-xs text-ink-400">
                        {t('common.labels.sku')} {item.sku}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        void cartService
                          .removeCartItem(item.variantId)
                          .then(() => toast.success(t('toast.removedFromCart'), item.name))
                          .catch((error) =>
                            toast.error(
                              t('toast.couldNotRemove'),
                              error instanceof Error ? error.message : t('common.actions.tryAgain'),
                            ),
                          )
                      }}
                      aria-label={t('cart.removeNamed', { name: item.name })}
                      className="shrink-0 rounded-lg p-2 text-ink-400 transition hover:bg-danger-50 hover:text-danger-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink/70"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>

                  <div className="mt-auto flex flex-wrap items-center justify-between gap-3 pt-3">
                    <QuantitySelector
                      size="sm"
                      value={item.quantity}
                      max={Math.max(1, item.stock)}
                      onChange={(value) => {
                        void cartService.updateCartItem(item.variantId, value).catch((error) =>
                          toast.error(
                            t('toast.couldNotUpdateCart'),
                            error instanceof Error ? error.message : t('common.actions.tryAgain'),
                          ),
                        )
                      }}
                    />
                    <div className="text-right">
                      <p className="text-sm font-semibold text-ink">
                        {formatCurrency(item.unitPrice * item.quantity)}
                      </p>
                      <p className="text-xs text-ink-400">
                        {t('cart.each', { amount: formatCurrency(item.unitPrice) })}
                      </p>
                    </div>
                  </div>

                  {item.quantity >= item.stock && (
                    <p className="mt-2 text-xs text-gold-600">
                      {t('cart.onlyInStock', { count: item.stock })}
                    </p>
                  )}
                </div>
              </li>
            ))}
          </ul>

          <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
            <Button variant="outline" to="/shop">
              {t('common.actions.continueShopping')}
            </Button>
            <Button
              variant="ghost"
              onClick={() => {
                void cartService
                  .clearCart()
                  .then(() => toast.success(t('toast.cartCleared')))
                  .catch((error) =>
                    toast.error(
                      t('toast.couldNotClearCart'),
                      error instanceof Error ? error.message : t('common.actions.tryAgain'),
                    ),
                  )
              }}
              className="text-danger-600 hover:bg-danger-50"
            >
              <Trash2 className="h-4 w-4" />
              {t('cart.clearCart')}
            </Button>
          </div>
        </div>

        {/* Summary */}
        <aside className="lg:sticky lg:top-24 lg:self-start">
          <div className="rounded-card border border-ink-200 bg-white p-5 shadow-card">
            <h2 className="text-base font-semibold text-ink">{t('cart.summary')}</h2>

            {/* Coupon */}
            <form onSubmit={handleApply} className="mt-4">
              {couponCode ? (
                <div className="flex items-center justify-between rounded-lg border border-success-100 bg-success-50 px-3 py-2.5">
                  <span className="inline-flex items-center gap-2 text-sm font-medium text-success-700">
                    <Tag className="h-4 w-4" />
                    {couponCode}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      removeCoupon()
                      toast.info(t('toast.couponRemoved'))
                    }}
                    aria-label={t('cart.removeCoupon')}
                    className="rounded p-1 text-success-700 transition hover:bg-success-100"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              ) : (
                <>
                  <label htmlFor="coupon" className="mb-1.5 block text-sm font-medium text-ink">
                    {t('cart.promoCode')}
                  </label>
                  <div className="flex gap-2">
                    <Input
                      id="coupon"
                      placeholder={t('cart.promoPlaceholder')}
                      value={code}
                      error={codeError}
                      onChange={(e) => {
                        setCode(e.target.value)
                        if (codeError) setCodeError(undefined)
                      }}
                      className="flex-1"
                    />
                    <Button type="submit" variant="secondary" className="shrink-0">
                      {t('cart.apply')}
                    </Button>
                  </div>
                </>
              )}
            </form>

            <dl className="mt-5 space-y-2.5 border-t border-ink-200 pt-5 text-sm">
              <div className="flex justify-between">
                <dt className="text-ink-500">{t('cart.subtotal')}</dt>
                <dd className="font-medium text-ink">{formatCurrency(totals.subtotal)}</dd>
              </div>
              {totals.discount > 0 && (
                <div className="flex justify-between">
                  <dt className="text-ink-500">{t('cart.discount')}</dt>
                  <dd className="font-medium text-success-700">−{formatCurrency(totals.discount)}</dd>
                </div>
              )}
              <div className="flex justify-between">
                <dt className="text-ink-500">{t('cart.delivery')}</dt>
                <dd className="font-medium text-ink">
                  {totals.shipping === 0 ? t('cart.free') : formatCurrency(totals.shipping)}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-ink-500">{t('cart.tax')}</dt>
                <dd className="font-medium text-ink">{formatCurrency(totals.tax)}</dd>
              </div>
              <div className="flex justify-between border-t border-ink-200 pt-3 text-base">
                <dt className="font-semibold text-ink">{t('cart.total')}</dt>
                <dd className="font-bold text-ink">{formatCurrency(totals.total)}</dd>
              </div>
            </dl>

            <Button
              size="lg"
              fullWidth
              className="mt-5"
              onClick={handleCheckout}
            >
              {authenticated ? t('cart.proceed') : t('cart.signInToCheckout')}
              <ArrowRight className="h-4 w-4" />
            </Button>


          </div>
        </aside>
      </div>
    </div>
  )
}
