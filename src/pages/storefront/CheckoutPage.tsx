import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { CreditCard, Lock, MapPin, ShoppingBag, Smartphone, User } from 'lucide-react'
import type { Address, City, Region } from '@/types'
import { Breadcrumbs } from '@/components/ui/Breadcrumbs'
import { Button } from '@/components/ui/Button'
import { Input, Select, Textarea } from '@/components/ui/Input'
import { EmptyState } from '@/components/ui/EmptyState'
import { SmartImage } from '@/components/ui/SmartImage'
import { Alert } from '@/components/ui/Alert'
import { cn, formatCurrency } from '@/lib/utils'
import { computeTotals, useCartStore } from '@/context/cartStore'
import { useAddressesFor } from '@/context/accountStore'
import { useAuthStore, useIsAuthenticated } from '@/context/authStore'
import { toast } from '@/context/uiStore'
import { geoService, orderService } from '@/services'
import { ApiError } from '@/services/apiClient'
import { fetchRewardQuote } from '@/services/rewardsService'
import { usePlatformSettingsStore } from '@/context/platformSettingsStore'

interface CheckoutForm {
  fullName: string
  email: string
  phone: string
  addressLine: string
  district: string
  regionId: string
  cityId: string
  postalCode: string
  instructions: string
  paymentMethod: string
  customerNote: string
}

const PAYMENT_METHODS = [
  { id: 'Mobile Money', labelKey: 'methodMobileMoney', descriptionKey: 'methodMobileMoneyDescription', icon: Smartphone },
] as const

/** Checkout: contact, delivery, payment and order review. */
export default function CheckoutPage() {
  const navigate = useNavigate()
  const { t } = useTranslation()
  const items = useCartStore((s) => s.items)
  const discount = useCartStore((s) => s.discount)
  const couponCode = useCartStore((s) => s.couponCode)
  const user = useAuthStore((s) => s.session?.user ?? null)
  const authenticated = useIsAuthenticated()
  const savedAddresses = useAddressesFor(user?.id)
  const platformSettings = usePlatformSettingsStore((s) => s.settings)
  const platformSettingsLoaded = usePlatformSettingsStore((s) => s.loaded)
  const paymentEnabled = platformSettings.payments.provider === 'harakapay'
    && platformSettings.payments.methods.includes('Mobile Money')
  const checkoutEnabled = platformSettingsLoaded && paymentEnabled && !platformSettings.maintenanceMode

  const [regions, setRegions] = useState<Region[]>([])
  const [cities, setCities] = useState<City[]>([])
  const [selectedAddressId, setSelectedAddressId] = useState<number | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [rewardPoints, setRewardPoints] = useState(0)
  const [rewardQuote, setRewardQuote] = useState<Record<string, unknown> | null>(null)

  const subtotal = items.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0)
  const totals = computeTotals(subtotal, discount, platformSettings.shipping)

  useEffect(() => {
    if (!authenticated) return
    let active = true
    fetchRewardQuote(totals.total)
      .then((quote) => active && setRewardQuote(quote))
      .catch(() => active && setRewardQuote(null))
    return () => { active = false }
  }, [authenticated, totals.total])

  const defaultAddress: Address | undefined = useMemo(
    () => savedAddresses.find((a) => a.isDefault) ?? savedAddresses[0],
    [savedAddresses],
  )

  const {
    register,
    handleSubmit,
    watch,
    setValue,
    formState: { errors },
  } = useForm<CheckoutForm>({
    defaultValues: {
      fullName: user?.fullName ?? '',
      email: user?.email ?? '',
      phone: user?.phone ?? '',
      addressLine: '',
      district: '',
      regionId: '',
      cityId: '',
      postalCode: '',
      instructions: '',
      paymentMethod: 'Mobile Money',
      customerNote: '',
    },
  })

  const regionId = watch('regionId')
  const paymentMethod = watch('paymentMethod')

  const cityOptions = useMemo(
    () =>
      cities
        .filter((c) => String(c.regionId) === regionId)
        .map((c) => ({ label: c.name, value: String(c.id) })),
    [cities, regionId],
  )

  useEffect(() => {
    void geoService.fetchRegions(platformSettings.general.country).then(setRegions).catch(() => setRegions([]))
    void geoService.fetchCities().then(setCities).catch(() => setCities([]))
  }, [platformSettings.general.country])

  useEffect(() => {
    if (!defaultAddress || selectedAddressId != null) return
    const city = cities.find((c) => c.id === defaultAddress.cityId)
    setSelectedAddressId(defaultAddress.id)
    setValue('fullName', defaultAddress.recipientName)
    setValue('phone', defaultAddress.phone)
    setValue('addressLine', defaultAddress.streetAddress)
    setValue('district', defaultAddress.district ?? '')
    setValue('regionId', city ? String(city.regionId) : '')
    setValue('cityId', String(defaultAddress.cityId))
    setValue('postalCode', defaultAddress.postalCode ?? '')
    setValue('instructions', defaultAddress.deliveryInstructions ?? '')
  }, [defaultAddress, cities, selectedAddressId, setValue])

  if (items.length === 0) {
    return (
      <div className="container-page py-16">
        <EmptyState
          icon={<ShoppingBag className="h-5 w-5" />}
          title={t('checkout.emptyTitle')}
          description={t('checkout.emptyDescription')}
          action={{ label: t('cart.startShopping'), to: '/shop' }}
        />
      </div>
    )
  }

  const applyAddress = (address: Address) => {
    const city = cities.find((c) => c.id === address.cityId)
    setSelectedAddressId(address.id)
    setValue('fullName', address.recipientName)
    setValue('phone', address.phone)
    setValue('addressLine', address.streetAddress)
    setValue('district', address.district ?? '')
    setValue('regionId', city ? String(city.regionId) : '')
    setValue('cityId', String(address.cityId))
    setValue('postalCode', address.postalCode ?? '')
    setValue('instructions', address.deliveryInstructions ?? '')
    toast.info(
      t('checkout.addressApplied'),
      t('checkout.addressAppliedDescription', { label: address.label ?? t('checkout.savedAddress') }),
    )
  }

  const onSubmit = handleSubmit(async (values) => {
    if (!checkoutEnabled) {
      toast.error('Checkout unavailable', 'A supported payment method is not currently configured.')
      return
    }

    if (!authenticated) {
      navigate('/login', { state: { from: '/checkout' } })
      return
    }

    setSubmitting(true)
    try {
      const city = cities.find((c) => String(c.id) === values.cityId)
      const region = regions.find((r) => String(r.id) === values.regionId)

      const result = await orderService.createOrder({
        // When a saved address is selected the server uses it; the inline fields
        // remain available for a one-off delivery address.
        addressId: selectedAddressId ?? undefined,
        customerName: values.fullName.trim(),
        customerEmail: values.email.trim(),
        customerPhone: values.phone.trim(),
        shipping: {
          addressLine: values.addressLine.trim(),
          district: values.district.trim() || undefined,
          city: city?.name ?? '',
          region: region?.name ?? '',
          countryCode: platformSettings.general.country,
          postalCode: values.postalCode.trim() || undefined,
          instructions: values.instructions.trim() || undefined,
        },
        couponCode: couponCode || null,
        paymentMethod: values.paymentMethod,
        customerNote: values.customerNote.trim() || undefined,
        rewardPoints,
      })

      toast.success(
        t('checkout.orderPlaced'),
        t('checkout.orderPlacedDescription', { number: result.order.orderNumber }),
      )
      navigate(`/payment/${result.order.id}`)
    } catch (error) {
      // The session can expire while the checkout page is open. Send the
      // shopper back through sign-in instead of leaving them with a dead
      // "unauthenticated" error. The server cart is retained.
      if (error instanceof ApiError && error.status === 401) {
        toast.info(
          t('checkout.signInAgain'),
          t('checkout.sessionExpired'),
        )
        navigate('/login', { state: { from: '/checkout' } })
        return
      }

      toast.error(
        t('checkout.orderNotPlaced'),
        error instanceof Error ? error.message : t('checkout.reviewDetails'),
      )
    } finally {
      setSubmitting(false)
    }
  })

  return (
    <div>
      <div className="border-b border-ink-200 bg-sand-50">
        <div className="container-page py-8 sm:py-10">
          <Breadcrumbs items={[{ label: t('nav.cart'), to: '/cart' }, { label: t('checkout.title') }]} />
          <h1 className="mt-4 text-2xl font-bold tracking-tight sm:text-3xl">{t('checkout.title')}</h1>
          <p className="mt-2 text-sm text-ink-600">
            {t('checkout.description')}
          </p>
        </div>
      </div>

      <form onSubmit={onSubmit} className="container-page grid gap-10 py-8 lg:grid-cols-[1fr_360px]" noValidate>
        <div className="space-y-8">
          {authenticated && savedAddresses.length > 0 && (
            <section className="rounded-card border border-ink-200 bg-white p-5 shadow-card">
              <h2 className="flex items-center gap-2 text-base font-semibold text-ink">
                <MapPin className="h-4 w-4 text-ink-400" aria-hidden="true" />
                {t('checkout.savedAddresses')}
              </h2>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                {savedAddresses.map((address) => (
                  <button
                    key={address.id}
                    type="button"
                    onClick={() => applyAddress(address)}
                    aria-pressed={selectedAddressId === address.id}
                    className={cn(
                      'rounded-lg border p-3 text-left text-sm transition',
                      selectedAddressId === address.id
                        ? 'border-ink bg-ink-50'
                        : 'border-ink-200 hover:border-ink-400',
                    )}
                  >
                    <span className="flex items-center justify-between gap-2">
                      <span className="font-medium text-ink">{address.label ?? t('checkout.address')}</span>
                      {address.isDefault && <span className="text-xs text-ink-400">{t('checkout.default')}</span>}
                    </span>
                    <span className="mt-1 block text-ink-600">{address.streetAddress}</span>
                    <span className="block text-ink-500">
                      {address.cityName}, {address.regionName}
                    </span>
                  </button>
                ))}
              </div>
            </section>
          )}

          <section className="rounded-card border border-ink-200 bg-white p-5 shadow-card">
            <h2 className="flex items-center gap-2 text-base font-semibold text-ink">
              <User className="h-4 w-4 text-ink-400" aria-hidden="true" />
              {t('checkout.contactDetails')}
            </h2>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <Input
                label={t('checkout.fullName')}
                autoComplete="name"
                error={errors.fullName?.message}
                {...register('fullName', { required: t('validation.recipientNameRequired') })}
              />
              <Input
                label={t('checkout.phone')}
                type="tel"
                autoComplete="tel"
                placeholder="+255 7XX XXX XXX"
                error={errors.phone?.message}
                {...register('phone', { required: t('validation.phoneRequired') })}
              />
              <Input
                label={t('checkout.email')}
                type="email"
                autoComplete="email"
                className="sm:col-span-2"
                error={errors.email?.message}
                {...register('email', {
                  required: t('validation.emailRequiredReceipt'),
                  pattern: { value: /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/, message: t('validation.invalidEmail') },
                })}
              />
            </div>
          </section>

          <section className="rounded-card border border-ink-200 bg-white p-5 shadow-card">
            <h2 className="flex items-center gap-2 text-base font-semibold text-ink">
              <MapPin className="h-4 w-4 text-ink-400" aria-hidden="true" />
              {t('checkout.deliveryAddress')}
            </h2>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <Input
                label={t('checkout.streetAddress')}
                autoComplete="street-address"
                className="sm:col-span-2"
                error={errors.addressLine?.message}
                {...register('addressLine', { required: t('validation.streetRequired') })}
              />
              <Input
                label={t('checkout.district')}
                error={errors.district?.message}
                {...register('district', { required: t('validation.districtRequired') })}
              />
              <Select
                label={t('checkout.region')}
                placeholder={t('checkout.selectRegion')}
                options={regions.map((r) => ({ label: r.name, value: String(r.id) }))}
                error={errors.regionId?.message}
                {...register('regionId', { required: t('validation.regionRequired') })}
              />
              <Select
                label={t('checkout.city')}
                placeholder={regionId ? t('checkout.selectCity') : t('checkout.chooseRegionFirst')}
                options={cityOptions}
                error={errors.cityId?.message}
                {...register('cityId', { required: t('validation.cityRequired') })}
              />
              <Input label={t('checkout.postalCode')} autoComplete="postal-code" {...register('postalCode')} />
              <Textarea
                label={t('checkout.deliveryInstructions')}
                rows={2}
                placeholder={t('checkout.instructionsPlaceholder')}
                className="sm:col-span-2"
                {...register('instructions')}
              />
            </div>
          </section>

          <section className="rounded-card border border-ink-200 bg-white p-5 shadow-card">
            <h2 className="flex items-center gap-2 text-base font-semibold text-ink">
              <CreditCard className="h-4 w-4 text-ink-400" aria-hidden="true" />
              {t('checkout.paymentMethod')}
            </h2>
            <p className="mt-1 text-sm text-ink-500">
              {t('checkout.paymentDescription')}
            </p>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              {PAYMENT_METHODS.filter((method) => platformSettings.payments.methods.includes(method.id)).map((method) => {
                const Icon = method.icon
                const selected = paymentMethod === method.id
                return (
                  <label
                    key={method.id}
                    className={cn(
                      'flex cursor-pointer items-start gap-3 rounded-lg border p-3.5 transition',
                      selected ? 'border-ink bg-ink-50' : 'border-ink-200 hover:border-ink-400',
                    )}
                  >
                    <input
                      type="radio"
                      value={method.id}
                      className="sr-only"
                      {...register('paymentMethod', { required: true })}
                    />
                    <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white text-ink-600 shadow-card">
                      <Icon className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <span>
                      <span className="block text-sm font-medium text-ink">{t(`checkout.${method.labelKey}`)}</span>
                      <span className="block text-xs text-ink-500">{t(`checkout.${method.descriptionKey}`)}</span>
                    </span>
                  </label>
                )
              })}
            </div>
            {platformSettings.maintenanceMode && (
              <Alert tone="warning" title="Maintenance mode" className="mt-4">
                Checkout is temporarily unavailable while the storefront is read-only.
              </Alert>
            )}
            {(!platformSettingsLoaded || !paymentEnabled) && (
              <Alert tone="warning" title="Payment temporarily unavailable" className="mt-4">
                Checkout is unavailable until a supported payment gateway and method are enabled.
              </Alert>
            )}
          </section>

          <section className="rounded-card border border-ink-200 bg-white p-5 shadow-card">
            <h2 className="text-base font-semibold text-ink">{t('checkout.orderNotes')}</h2>
            <Textarea
              className="mt-3"
              rows={3}
              label={t('checkout.orderNotesLabel')}
              placeholder={t('checkout.orderNotesPlaceholder')}
              {...register('customerNote')}
            />
          </section>
        </div>

        <aside className="lg:sticky lg:top-24 lg:self-start">
          <div className="rounded-card border border-ink-200 bg-white p-5 shadow-card">
            {rewardQuote?.eligible === true && (
              <div className="mb-5 rounded-card border border-gold-200 bg-gold-50 p-4">
                <label className="block text-sm font-semibold text-ink" htmlFor="reward-points">Redeem rewards</label>
                <p className="mt-1 text-xs text-ink-500">Maximum {String(rewardQuote.maximumPoints)} points for {formatCurrency(Number(rewardQuote.maximumDiscount))}.</p>
                <Input
                  id="reward-points"
                  type="number"
                  min={0}
                  max={Number(rewardQuote.maximumPoints)}
                  step="1"
                  value={rewardPoints || ''}
                  onChange={(event) => {
                    const value = Math.max(0, Math.min(Number(rewardQuote.maximumPoints), Number(event.target.value) || 0))
                    setRewardPoints(Math.floor(value))
                  }}
                  className="mt-3"
                  placeholder="0"
                />
              </div>
            )}

            <h2 className="text-base font-semibold text-ink">{t('checkout.orderReview')}</h2>

            <ul className="mt-4 space-y-3">
              {items.map((item) => (
                <li key={item.variantId} className="flex items-center gap-3">
                  <SmartImage
                    src={item.imageUrl}
                    alt={item.name}
                    wrapperClassName="h-12 w-12 shrink-0 rounded-lg"
                    fallbackLabel={item.name}
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-ink">{item.name}</p>
                    <p className="text-xs text-ink-500">
                      {item.variantName} · ×{item.quantity}
                    </p>
                  </div>
                  <span className="text-sm font-medium text-ink">
                    {formatCurrency(item.unitPrice * item.quantity)}
                  </span>
                </li>
              ))}
            </ul>

            <dl className="mt-5 space-y-2.5 border-t border-ink-200 pt-5 text-sm">
              <div className="flex justify-between">
                <dt className="text-ink-500">{t('common.labels.subtotal')}</dt>
                <dd className="font-medium text-ink">{formatCurrency(totals.subtotal)}</dd>
              </div>
              {totals.discount > 0 && (
                <div className="flex justify-between">
                  <dt className="text-ink-500">{t('common.labels.discount')}{couponCode ? ` (${couponCode})` : ''}</dt>
                  <dd className="font-medium text-success-700">−{formatCurrency(totals.discount)}</dd>
                </div>
              )}
              <div className="flex justify-between">
                <dt className="text-ink-500">{t('common.labels.delivery')}</dt>
                <dd className="font-medium text-ink">
                  {totals.shipping === 0 ? t('common.labels.free') : formatCurrency(totals.shipping)}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-ink-500">{t('common.labels.tax')}</dt>
                <dd className="font-medium text-ink">{formatCurrency(totals.tax)}</dd>
              </div>
              {rewardPoints > 0 && rewardQuote?.maximumDiscount !== undefined && (
                <div className="flex justify-between">
                  <dt className="text-ink-500">Rewards discount</dt>
                  <dd className="font-medium text-success-700">−{formatCurrency(Math.min(Number(rewardQuote.maximumDiscount), totals.total) * (Number(rewardQuote.maximumPoints) > 0 ? rewardPoints / Number(rewardQuote.maximumPoints) : 0))}</dd>
                </div>
              )}
              <div className="flex justify-between border-t border-ink-200 pt-3 text-base">
                <dt className="font-semibold text-ink">{t('checkout.estimatedTotal')}</dt>
                <dd className="font-bold text-ink">{formatCurrency(Math.max(0, totals.total - (rewardPoints > 0 && rewardQuote?.maximumDiscount !== undefined && Number(rewardQuote.maximumPoints) > 0 ? Math.min(Number(rewardQuote.maximumDiscount), totals.total) * (rewardPoints / Number(rewardQuote.maximumPoints)) : 0)))}</dd>
              </div>
            </dl>

            <Button type="submit" size="lg" fullWidth className="mt-5" loading={submitting} disabled={!checkoutEnabled}>
              <Lock className="h-4 w-4" />
              {t('checkout.placeOrder')}
            </Button>

            <Alert tone="info" className="mt-4">
              {t('checkout.serverNotice')}
            </Alert>
          </div>
        </aside>
      </form>
    </div>
  )
}
