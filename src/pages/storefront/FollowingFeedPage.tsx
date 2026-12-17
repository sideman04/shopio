import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { CalendarDays, Heart, HeartHandshake, SlidersHorizontal, Store } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { Product } from '@/types'
import { Avatar } from '@/components/ui/Avatar'
import { Button } from '@/components/ui/Button'
import { EmptyState } from '@/components/ui/EmptyState'
import { LoadError } from '@/components/ui/LoadError'
import { Breadcrumbs } from '@/components/ui/Breadcrumbs'
import { ProductCard } from '@/components/products/ProductCard'
import { sellerProfileHref } from '@/components/products/SellerLink'
import { Skeleton } from '@/components/ui/Skeleton'
import { useCategories } from '@/context/catalogStore'
import { errorMessage } from '@/services/apiClient'
import { followingFeedService, sellerFollowingService } from '@/services'
import type { FollowingStore } from '@/services/sellerFollowingService'
import { formatNumber } from '@/lib/utils'

const PAGE_SIZE = 12

export default function FollowingFeedPage() {
  const { t } = useTranslation()
  const categories = useCategories()
  const [searchParams, setSearchParams] = useSearchParams()
  const category = searchParams.get('category') ?? ''
  const seller = searchParams.get('seller') ?? ''
  const sortValue = searchParams.get('sort')
  const sort = sortValue === 'recently_updated' ? 'recently_updated' : 'latest'
  const [products, setProducts] = useState<Product[]>([])
  const [stores, setStores] = useState<FollowingStore[]>([])
  const [followingCount, setFollowingCount] = useState(0)
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [hasMore, setHasMore] = useState(false)
  const [nextCursor, setNextCursor] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [error, setError] = useState<string>()
  const [storeError, setStoreError] = useState<string>()
  const [retry, setRetry] = useState(0)
  const requestId = useRef(0)
  const availableStores = useMemo(() => stores.filter((store) => store.isAvailable), [stores])

  useEffect(() => {
    let active = true
    void sellerFollowingService.fetchBuyerFollowing(1, 50)
      .then((result) => {
        if (active) {
          setStores(result.items)
          setStoreError(undefined)
        }
      })
      .catch((cause: unknown) => {
        if (active) setStoreError(errorMessage(cause, t('sellerFollowing.filtersUnavailable')))
      })
    return () => {
      active = false
    }
  }, [retry, t])

  useEffect(() => {
    let active = true
    const currentRequestId = ++requestId.current
    setLoading(true)
    setLoadingMore(false)
    setError(undefined)
    void followingFeedService.fetchFollowingFeed({
      page: 1,
      pageSize: PAGE_SIZE,
      category: category || undefined,
      seller: seller || undefined,
      sort,
    })
      .then((result) => {
        if (!active) return
        setProducts(result.items)
        setFollowingCount(result.followingCount)
        setTotal(result.total)
        setPage(1)
        setHasMore(result.hasMore)
        setNextCursor(result.nextCursor)
      })
      .catch((cause: unknown) => {
        if (active) setError(errorMessage(cause, t('sellerFollowing.feedError')))
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
      if (requestId.current === currentRequestId) requestId.current += 1
    }
  }, [category, seller, sort, retry, t])

  const updateFilter = (key: 'category' | 'seller' | 'sort', value: string) => {
    setSearchParams((previous) => {
      const next = new URLSearchParams(previous)
      if (value) next.set(key, value)
      else next.delete(key)
      return next
    })
  }

  const loadMore = async () => {
    if (loadingMore || loading || !hasMore || !nextCursor) return
    const currentRequestId = requestId.current
    const nextPage = page + 1
    setLoadingMore(true)
    setError(undefined)
    try {
      const result = await followingFeedService.fetchFollowingFeed({
        page: nextPage,
        pageSize: PAGE_SIZE,
        category: category || undefined,
        seller: seller || undefined,
        sort,
        cursor: nextCursor,
      })
      if (requestId.current !== currentRequestId) return
      setProducts((current) => {
        const existingIds = new Set(current.map((product) => product.id))
        const newItems = result.items.filter((product) => {
          if (existingIds.has(product.id)) return false
          existingIds.add(product.id)
          return true
        })
        return [...current, ...newItems]
      })
      setFollowingCount(result.followingCount)
      setTotal(result.total)
      setPage(result.page)
      setHasMore(result.hasMore)
      setNextCursor(result.nextCursor)
    } catch (cause) {
      if (requestId.current === currentRequestId) {
        setError(errorMessage(cause, t('sellerFollowing.feedError')))
      }
    } finally {
      if (requestId.current === currentRequestId) setLoadingMore(false)
    }
  }

  const clearFilters = () => {
    setSearchParams((previous) => {
      const next = new URLSearchParams(previous)
      next.delete('category')
      next.delete('seller')
      return next
    })
  }

  return (
    <div>
      <header className="border-b border-ink-200 bg-white">
        <div className="container-page py-5 sm:py-7">
          <Breadcrumbs items={[{ label: t('sellerFollowing.feedTitle') }]} />
          <section className="relative mt-5 overflow-hidden rounded-2xl bg-ink px-5 py-5 text-white shadow-card sm:mt-6 sm:rounded-3xl sm:px-8 sm:py-7">
            <div className="pointer-events-none absolute -right-20 -top-28 h-64 w-64 rounded-full border-[36px] border-gold-500/10" aria-hidden="true" />
            <div className="relative">
              <div className="flex items-start gap-3 sm:gap-4">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gold-500 text-ink sm:h-14 sm:w-14 sm:rounded-2xl">
                  <HeartHandshake className="h-5 w-5 sm:h-7 sm:w-7" aria-hidden="true" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-gold-300 sm:text-xs">
                    {t('sellerFollowing.feedEyebrow')}
                  </p>
                  <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">{t('sellerFollowing.feedTitle')}</h1>
                  <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-white/70 sm:text-base">
                    {t('sellerFollowing.feedDescription')}
                  </p>
                </div>
              </div>
              <div className="mt-5 grid grid-cols-3 divide-x divide-white/15 border-t border-white/15 pt-4 sm:mt-6 sm:pt-5">
                {[
                  { label: t('sellerFollowing.storesFollowed'), value: followingCount },
                  { label: t('sellerFollowing.productsFound'), value: total },
                  { label: t('sellerFollowing.showing'), value: products.length },
                ].map((stat) => (
                  <div key={stat.label} className="min-w-0 px-2 first:pl-0 last:pr-0 sm:px-5">
                    <p className="text-xl font-bold tabular-nums sm:text-2xl">{formatNumber(stat.value)}</p>
                    <p className="mt-0.5 truncate text-[10px] leading-snug text-white/65 sm:text-xs">{stat.label}</p>
                  </div>
                ))}
              </div>
            </div>
          </section>
        </div>
      </header>

      <div className="container-page space-y-5 py-6 sm:space-y-6 sm:py-8">
        <section className="rounded-2xl border border-ink-200 bg-white p-4 shadow-sm sm:p-5" aria-label={t('sellerFollowing.feedFilters')}>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-ink sm:text-base">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-sand-50 text-ink">
                <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
              </span>
              {t('sellerFollowing.feedFilters')}
            </div>
            {(category || seller) && (
              <button
                type="button"
                onClick={clearFilters}
                className="min-h-9 rounded-lg px-2 text-xs font-semibold text-ink-600 underline decoration-ink-300 underline-offset-4 transition hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink/70"
              >
                {t('sellerFollowing.clearFilters')}
              </button>
            )}
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <label className="grid min-w-0 gap-1.5 text-xs font-semibold text-ink-600">
              {t('sellerFollowing.categoryFilter')}
              <select
                value={category}
                onChange={(event) => updateFilter('category', event.target.value)}
                className="h-11 w-full rounded-xl border border-ink-200 bg-white px-3 text-sm font-normal text-ink outline-none transition focus:border-ink-500 focus:ring-2 focus:ring-ink/10"
              >
                <option value="">{t('sellerFollowing.allCategories')}</option>
                {categories.map((item) => <option key={item.id} value={item.slug}>{item.name}</option>)}
              </select>
            </label>
            <label className="grid min-w-0 gap-1.5 text-xs font-semibold text-ink-600">
              {t('sellerFollowing.sellerFilter')}
              <select
                value={seller}
                onChange={(event) => updateFilter('seller', event.target.value)}
                className="h-11 w-full rounded-xl border border-ink-200 bg-white px-3 text-sm font-normal text-ink outline-none transition focus:border-ink-500 focus:ring-2 focus:ring-ink/10"
              >
                <option value="">{t('sellerFollowing.allStores')}</option>
                {availableStores.map((store) => (
                  <option key={store.id} value={store.storeSlug}>{store.storeName}</option>
                ))}
                {seller && !availableStores.some((store) => store.storeSlug === seller) && (
                  <option value={seller}>{seller}</option>
                )}
              </select>
            </label>
            <label className="grid min-w-0 gap-1.5 text-xs font-semibold text-ink-600 sm:col-span-2 lg:col-span-1">
              {t('sellerFollowing.sortBy')}
              <select
                value={sort}
                onChange={(event) => updateFilter('sort', event.target.value)}
                className="h-11 w-full rounded-xl border border-ink-200 bg-white px-3 text-sm font-normal text-ink outline-none transition focus:border-ink-500 focus:ring-2 focus:ring-ink/10"
              >
                <option value="latest">{t('sellerFollowing.latest')}</option>
                <option value="recently_updated">{t('sellerFollowing.recentlyUpdated')}</option>
              </select>
            </label>
          </div>
        </section>

      {storeError && <p role="status" className="text-sm text-ink-500">{storeError}</p>}

      {error && products.length > 0 && (
        <LoadError title={t('sellerFollowing.feedErrorTitle')} message={error} onRetry={() => setRetry((value) => value + 1)} />
      )}

      {loading && products.length === 0 ? (
        <div className="space-y-4" role="status" aria-busy="true">
          {Array.from({ length: 3 }).map((_, index) => (
            <div key={index} className="space-y-4 rounded-2xl border border-ink-200 bg-white p-4 sm:p-5">
              <div className="flex items-center gap-3">
                <Skeleton className="h-12 w-12 rounded-xl" />
                <Skeleton className="h-4 w-36" />
              </div>
              <Skeleton className="h-40 w-full rounded-xl" />
            </div>
          ))}
        </div>
      ) : error && products.length === 0 ? (
        <LoadError title={t('sellerFollowing.feedErrorTitle')} message={error} onRetry={() => setRetry((value) => value + 1)} />
      ) : products.length === 0 && followingCount === 0 ? (
        <EmptyState
          icon={<HeartHandshake className="h-5 w-5" />}
          title={t('sellerFollowing.noFollowedStoresTitle')}
          description={t('sellerFollowing.noFollowedStoresDescription')}
          action={{ label: t('sellerFollowing.discoverStores'), to: '/shop' }}
        />
      ) : products.length === 0 && (category || seller) ? (
        <EmptyState
          icon={<Heart className="h-5 w-5" />}
          title={t('sellerFollowing.noFilterResultsTitle')}
          description={t('sellerFollowing.noFilterResultsDescription')}
          action={{ label: t('sellerFollowing.clearFilters'), onClick: clearFilters }}
        />
      ) : products.length === 0 ? (
        <EmptyState
          icon={<Store className="h-5 w-5" />}
          title={t('sellerFollowing.noFeedProductsTitle')}
          description={t('sellerFollowing.noFeedProductsDescription')}
          action={{ label: t('sellerFollowing.visitFollowingStores'), to: '/account/following' }}
        />
      ) : (
        <>
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <h2 className="text-lg font-semibold text-ink">{t('sellerFollowing.feedTitle')}</h2>
              <p className="mt-1 text-sm text-ink-500">{t('sellerFollowing.feedProductCount', { count: total })}</p>
            </div>
          </div>
          <ul className="space-y-4 sm:space-y-5">
            {products.map((product) => (
              <li key={product.id} className="overflow-hidden rounded-2xl border border-ink-200 bg-white shadow-sm transition-shadow hover:shadow-card">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-ink-100 bg-sand-50/60 px-3 py-3 sm:px-5 sm:py-4">
                  <div className="flex min-w-0 items-center gap-3">
                    <Avatar name={product.sellerName ?? ''} src={product.sellerLogoUrl} size="md" className="rounded-xl ring-2 ring-white" />
                    <div className="min-w-0">
                      {sellerProfileHref(product) ? (
                        <Link
                          to={sellerProfileHref(product)!}
                          aria-label={t('product.viewSellerProfile', { name: product.sellerName ?? '' })}
                          className="block truncate text-sm font-semibold text-ink hover:underline"
                        >
                          {product.sellerName}
                        </Link>
                      ) : (
                        <span className="block truncate text-sm font-semibold text-ink">{product.sellerName}</span>
                      )}
                      <p className="mt-1 flex items-center gap-1.5 text-[11px] text-ink-500 sm:text-xs">
                        <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />
                        {t('sellerFollowing.publishedOn', {
                          date: product.publishedAt
                            ? new Date(product.publishedAt).toLocaleDateString(undefined, {
                                year: 'numeric',
                                month: 'short',
                                day: 'numeric',
                              })
                            : '',
                        })}
                      </p>
                    </div>
                  </div>
                  <div className="flex w-full items-center gap-2 pl-[3.25rem] sm:w-auto sm:pl-0">
                    <span className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-white px-2.5 text-[11px] font-semibold text-ink-700 ring-1 ring-ink-200">
                      <Heart className="h-3.5 w-3.5 fill-current text-gold-600" aria-hidden="true" />
                      {t('sellerFollowing.following')}
                    </span>
                    {sellerProfileHref(product) && (
                      <Link
                        to={sellerProfileHref(product)!}
                        className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-ink-200 bg-white px-3 text-xs font-semibold text-ink-700 transition hover:border-ink-400 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink/70 sm:text-sm"
                      >
                        <Store className="h-4 w-4" aria-hidden="true" />
                        {t('sellerFollowing.visitStore')}
                      </Link>
                    )}
                  </div>
                </div>
                <div className="p-3 sm:p-4">
                  <ProductCard
                    product={product}
                    layout="list"
                    className="border-0 bg-transparent p-0 shadow-none [&>a]:w-20 sm:gap-5 sm:[&>a]:w-28"
                  />
                </div>
              </li>
            ))}
          </ul>
          {hasMore && (
            <div className="flex justify-center pt-2">
              <Button type="button" variant="outline" loading={loadingMore} onClick={() => void loadMore()}>
                {t('common.actions.loadMore')}
              </Button>
            </div>
          )}
        </>
      )}
      </div>
    </div>
  )
}
