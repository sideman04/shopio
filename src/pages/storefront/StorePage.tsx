import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { BadgeCheck, MessageSquare, Package, Star, Store, UsersRound } from 'lucide-react'
import type { Product, Seller } from '@/types'
import { ProductGrid } from '@/components/products/ProductGrid'
import { Breadcrumbs } from '@/components/ui/Breadcrumbs'
import { EmptyState } from '@/components/ui/EmptyState'
import { Pagination } from '@/components/ui/Pagination'
import { Avatar } from '@/components/ui/Avatar'
import { SmartImage } from '@/components/ui/SmartImage'
import { Button } from '@/components/ui/Button'
import { Stars } from '@/components/ui/Rating'
import { Badge } from '@/components/ui/Badge'
import { catalogService, marketplaceService, productService } from '@/services'
import { errorMessage } from '@/services/apiClient'
import { formatNumber } from '@/lib/utils'
import { LoadError } from '@/components/ui/LoadError'
import { SellerFollowControl } from '@/components/storefront/SellerFollowControl'
import { useAuthStore } from '@/context/authStore'
import { toast } from '@/context/uiStore'

const PAGE_SIZE = 12

/** Public seller storefront and its active products. */
export default function StorePage() {
  const { t } = useTranslation()
  const { slug = '' } = useParams()
  const navigate = useNavigate()
  const user = useAuthStore((state) => state.session?.user ?? null)
  const [searchParams, setSearchParams] = useSearchParams()
  const requestedPage = Number(searchParams.get('page') ?? 1)
  const page = Number.isFinite(requestedPage) ? Math.max(1, Math.floor(requestedPage)) : 1
  const [seller, setSeller] = useState<Seller>()
  const [products, setProducts] = useState<Product[]>([])
  const [total, setTotal] = useState(0)
  const [totalPages, setTotalPages] = useState(1)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string>()
  const [retry, setRetry] = useState(0)
  const [followerCount, setFollowerCount] = useState<number>()
  const [messagePending, setMessagePending] = useState(false)
  const previousSlug = useRef(slug)
  const isOwner = Boolean(user?.roles.includes('seller') && user.sellerId === seller?.id)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError(undefined)
    if (previousSlug.current !== slug) {
      setSeller(undefined)
      setProducts([])
      setTotal(0)
      setTotalPages(1)
      setFollowerCount(undefined)
      previousSlug.current = slug
    }

    Promise.allSettled([
      catalogService.fetchStore(slug),
      productService.queryProducts({ sellerSlug: slug, page, pageSize: PAGE_SIZE, sort: 'popularity' }),
    ])
      .then(([storeResult, productResult]) => {
        if (cancelled) return
        if (storeResult.status === 'rejected') {
          setSeller(undefined)
          setError(errorMessage(storeResult.reason))
          return
        }

        const store = storeResult.value
        setSeller(store)
        setFollowerCount(store.followerCount)
        if (productResult.status === 'rejected') {
          setProducts([])
          setTotal(0)
          setTotalPages(1)
          setError(errorMessage(productResult.reason))
          return
        }

        setError(undefined)
        setProducts(productResult.value.items)
        setTotal(productResult.value.total)
        setTotalPages(productResult.value.totalPages)
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [slug, page, retry])

  const startMessage = async () => {
    if (!seller || !products[0]) return
    if (!user) {
      navigate('/login', { state: { from: `/store/${encodeURIComponent(seller.storeSlug)}` } })
      return
    }

    setMessagePending(true)
    try {
      const thread = await marketplaceService.startConversation(
        products[0].id,
        undefined,
        `Hi, I have a question about ${seller.storeName}.`,
      )
      toast.success(t('store.conversationStarted'), t('store.conversationReady'))
      navigate(`/account/messages/${thread.conversation.id}`)
    } catch (cause) {
      toast.error(t('store.messageErrorTitle'), errorMessage(cause, t('store.messageErrorDescription')))
    } finally {
      setMessagePending(false)
    }
  }

  const changePage = (nextPage: number) => {
    setSearchParams((previous) => {
      const next = new URLSearchParams(previous)
      if (nextPage === 1) next.delete('page')
      else next.set('page', String(nextPage))
      return next
    })
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  return (
    <div>
      {seller && (
        <div className="relative overflow-hidden border-b border-ink-200 bg-sand-50">
          <div className="absolute inset-0" aria-hidden="true">
            <SmartImage
              src={seller.bannerUrl ?? undefined}
              alt=""
              wrapperClassName="h-full w-full"
              className="opacity-15"
            />
          </div>
          <div className="absolute inset-0 bg-gradient-to-b from-white/35 via-sand-50/80 to-sand-50" aria-hidden="true" />
          <div className="container-page relative py-7 sm:py-10">
            <Breadcrumbs items={[{ label: t('nav.shop'), to: '/shop' }, { label: seller.storeName }]} />
            <div className="mt-6 flex items-start gap-4 sm:gap-5">
              <div className="flex min-w-0 items-center gap-4 sm:gap-5">
                <Avatar
                  name={seller.storeName}
                  src={seller.logoUrl}
                  size="xl"
                  className="h-16 w-16 shrink-0 rounded-2xl bg-white shadow-card ring-2 ring-white sm:h-24 sm:w-24"
                />
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <h1 className="break-words text-xl font-bold tracking-tight text-ink sm:text-3xl">{seller.storeName}</h1>
                    {seller.verificationStatus === 'approved' && (
                      <BadgeCheck className="h-5 w-5 shrink-0 fill-blue-600 text-white sm:h-6 sm:w-6" aria-label={t('store.verified')} />
                    )}
                  </div>
                  {seller.businessCategory && (
                    <Badge className="mt-1 rounded-full bg-ink-100 text-ink-700">
                      {seller.businessCategory}
                    </Badge>
                  )}
                  <div className="mt-1.5">
                    <Stars
                      rating={seller.rating ?? 0}
                      reviewCount={seller.reviewCount ?? 0}
                      showValue
                      size="sm"
                      className="gap-1"
                    />
                    <span className="sr-only">{t('store.rating')}</span>
                  </div>
                </div>
              </div>
              {seller.verificationStatus === 'approved' && (
                <span className="ml-auto inline-flex shrink-0 items-center gap-1 rounded-lg border border-blue-600 px-2 py-1.5 text-[10px] font-semibold text-blue-800 sm:gap-1.5 sm:px-2.5 sm:text-xs">
                  <BadgeCheck className="h-4 w-4 fill-blue-700 text-white" aria-hidden="true" />
                  <span className="hidden min-[360px]:inline">{t('store.verified')}</span>
                </span>
              )}
            </div>
            {seller.storeDescription && (
              <p className="mt-4 max-w-4xl whitespace-pre-line text-sm leading-relaxed text-ink-800 sm:mt-5 sm:text-base">
                {seller.storeDescription}
              </p>
            )}
            <div className="mt-5 grid grid-cols-3 divide-x divide-ink-200 rounded-xl bg-white/70 py-2 sm:mt-7 sm:py-3">
              {[
                { label: t('store.products'), value: seller.productCount ?? total, icon: Package },
                { label: t('store.followers'), value: followerCount ?? seller.followerCount ?? 0, icon: UsersRound },
                { label: t('store.reviews'), value: seller.reviewCount ?? 0, icon: Star },
              ].map((stat) => (
                <div key={stat.label} className="flex flex-col items-center justify-center px-1.5 text-center sm:px-4">
                  <p className="flex items-center gap-1.5 text-lg font-bold tabular-nums text-ink sm:text-2xl">
                    <stat.icon className="h-4 w-4 text-ink sm:h-5 sm:w-5" aria-hidden="true" />
                    {formatNumber(stat.value)}
                  </p>
                  <p className="mt-0.5 truncate text-[11px] text-ink-600 sm:text-sm">{stat.label}</p>
                </div>
              ))}
            </div>
            <div className="mt-4 grid grid-cols-2 gap-2.5 sm:mt-5 sm:max-w-xl sm:gap-3">
              {isOwner ? (
                <>
                  <Button variant="primary" to="/seller/store" className="w-full">{t('store.editStore')}</Button>
                  <Button variant="outline" to="/seller/products" className="w-full">{t('store.manageProducts')}</Button>
                </>
              ) : (
                <>
                  {!user ? (
                    <Button
                      variant="primary"
                      to="/login"
                      state={{ from: `/store/${encodeURIComponent(seller.storeSlug)}` }}
                      className="w-full"
                    >
                      <MessageSquare className="h-4 w-4" aria-hidden="true" />
                      {t('store.messageSeller')}
                    </Button>
                  ) : user.roles.includes('customer') ? (
                    <Button
                      variant="primary"
                      onClick={() => void startMessage()}
                      disabled={messagePending || products.length === 0}
                      loading={messagePending}
                      title={products.length === 0 ? t('store.messageNeedsProduct') : undefined}
                      className="w-full"
                    >
                      <MessageSquare className="h-4 w-4" aria-hidden="true" />
                      {t('store.messageSeller')}
                    </Button>
                  ) : <span aria-hidden="true" />}
                  <SellerFollowControl
                    className="[&>button]:h-10 [&>button]:w-full [&>button]:justify-center"
                    sellerId={seller.id}
                    storeName={seller.storeName}
                    buttonVariant="outline"
                    initialFollowerCount={seller.followerCount}
                    onFollowerCountChange={setFollowerCount}
                    showFollowerCount={false}
                  />
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {!seller && loading && (
        <div className="container-page py-8">
          <p className="text-sm text-ink-500" role="status">{t('store.loading')}</p>
          <div className="mt-6">
            <ProductGrid products={[]} loading />
          </div>
        </div>
      )}

      <div className="container-page py-8">
        {!seller && !loading && (
          <div className="mx-auto max-w-2xl">
            <Breadcrumbs items={[{ label: t('store.breadcrumb') }]} />
            <div className="mt-6">
              {error ? (
                <LoadError
                  title={t('store.couldNotLoad')}
                  message={error}
                  onRetry={() => setRetry((value) => value + 1)}
                />
              ) : (
                <EmptyState
                  icon={<Store className="h-5 w-5" />}
                  title={t('store.notFound')}
                  description={t('store.notFoundDescription')}
                  action={{ label: t('store.browseAll'), to: '/shop' }}
                />
              )}
              {error && (
                <Link to="/shop" className="mt-4 inline-block text-sm font-medium text-ink underline">
                  {t('store.browseAll')}
                </Link>
              )}
            </div>
          </div>
        )}

        {seller && (
          <>
            {error && (
              <LoadError
                className="mb-5"
                title={t('errors.productsRefreshTitle')}
                message={error}
                onRetry={() => setRetry((value) => value + 1)}
              />
            )}
            <div id="products" className="mb-5 flex scroll-mt-24 flex-wrap items-end justify-between gap-3">
              <div>
                <h2 className="text-xl font-semibold text-ink">{t('store.productsFrom', { store: seller.storeName })}</h2>
                <p className="mt-1 text-sm text-ink-500">
                  {loading
                    ? t('store.loading')
                    : t('categories.count', { count: total, formattedCount: formatNumber(total) })}
                </p>
              </div>
              <Link
                to={`/shop?seller=${encodeURIComponent(seller.storeSlug)}`}
                className="text-sm font-semibold text-ink underline underline-offset-4 hover:text-ink-700"
              >
                {t('store.seeAll')}
              </Link>
            </div>
            {(!error || products.length > 0) && (
              <ProductGrid
                products={products}
                loading={loading}
                showSeller={false}
                emptyTitle={t('store.emptyTitle')}
                emptyDescription={t('store.emptyDescription')}
                emptyAction={{ label: t('store.browseAll'), to: '/shop' }}
              />
            )}
            {totalPages > 1 && (
              <Pagination
                className="mt-10"
                page={page}
                totalPages={totalPages}
                totalItems={total}
                pageSize={PAGE_SIZE}
                onPageChange={changePage}
              />
            )}
          </>
        )}
      </div>
    </div>
  )
}
