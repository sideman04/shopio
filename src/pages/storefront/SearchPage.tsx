import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useSearchParams } from 'react-router-dom'
import { Search, Sparkles, Store } from 'lucide-react'
import type { Product, SortKey } from '@/types'
import { ProductGrid } from '@/components/products/ProductGrid'
import { SortDropdown } from '@/components/products/SortDropdown'
import { Breadcrumbs } from '@/components/ui/Breadcrumbs'
import { Pagination } from '@/components/ui/Pagination'
import { EmptyState } from '@/components/ui/EmptyState'
import { useCategories } from '@/context/catalogStore'
import { useBrowseStore } from '@/context/uiStore'
import { productService } from '@/services'
import { formatNumber } from '@/lib/utils'
import { LoadError } from '@/components/ui/LoadError'
import { trackBehavior } from '@/services/behaviorTrackingService'

const PAGE_SIZE = 12

/** Search results page — driven entirely by the `q` query parameter. */
export default function SearchPage() {
  const { t } = useTranslation()
  const [searchParams, setSearchParams] = useSearchParams()
  const q = searchParams.get('q')?.trim() ?? ''
  const sort = (searchParams.get('sort') as SortKey) ?? 'popularity'
  const page = Number(searchParams.get('page') ?? 1)

  const categories = useCategories()
  const recentSearches = useBrowseStore((s) => s.recentSearches)
  const clearSearches = useBrowseStore((s) => s.clearSearches)

  const [items, setItems] = useState<Product[]>([])
  const [total, setTotal] = useState(0)
  const [totalPages, setTotalPages] = useState(1)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [retry, setRetry] = useState(0)
  const matchingStores = Array.from(
    new Map(
      items
        .filter((product) => product.sellerSlug && product.sellerName)
        .map((product) => [
          product.sellerSlug!,
          { slug: product.sellerSlug!, name: product.sellerName! },
        ]),
    ).values(),
  )

  useEffect(() => {
    if (q) trackBehavior({ event_type: 'search', search_query: q })
    let cancelled = false
    setLoading(true)
    productService
      .queryProducts({ q: q || undefined, sort, page, pageSize: PAGE_SIZE })
      .then((result) => {
        if (cancelled) return
        setLoadError(null)
        setItems(result.items)
        setTotal(result.total)
        setTotalPages(result.totalPages)
      })
      .catch(() => {
        if (cancelled) return
        setLoadError(t('search.loadError'))
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [q, sort, page, retry])

  const setParam = (patch: Record<string, string | null>) =>
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev)
      Object.entries(patch).forEach(([k, v]) => (v == null ? next.delete(k) : next.set(k, v)))
      return next
    })

  return (
    <div>
      <div className="border-b border-ink-200 bg-sand-50">
        <div className="container-page py-8 sm:py-10">
          <Breadcrumbs items={[{ label: t('search.label') }]} />
          <h1 className="mt-4 text-2xl font-bold tracking-tight sm:text-3xl">
            {q ? t('search.resultsFor', { query: q }) : t('search.title')}
          </h1>
          <p className="mt-2 text-sm text-ink-600">
            {loading
              ? t('search.loading')
              : t('search.matchingProducts', { count: total, formattedCount: formatNumber(total) })}
          </p>
        </div>
      </div>

      <div className="container-page py-8">
        {!q && (
          <div className="mb-8 space-y-6">
            {recentSearches.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-medium text-ink-500">{t('search.recent')}</span>
                {recentSearches.map((term) => (
                  <Link
                    key={term}
                    to={`/search?q=${encodeURIComponent(term)}`}
                    className="rounded-full border border-ink-200 px-3 py-1 text-sm text-ink-600 transition hover:border-ink-400"
                  >
                    {term}
                  </Link>
                ))}
                <button
                  type="button"
                  onClick={clearSearches}
                  className="text-xs font-medium text-ink-400 underline-offset-2 hover:text-ink hover:underline"
                >
                  {t('search.clearRecent')}
                </button>
              </div>
            )}

            <div>
              <p className="mb-3 inline-flex items-center gap-2 text-sm font-semibold text-ink">
                <Sparkles className="h-4 w-4 text-gold-500" aria-hidden="true" />
                {t('search.popularCategories')}
              </p>
              <div className="flex flex-wrap gap-2">
                {categories.map((category) => (
                  <Link
                    key={category.id}
                    to={`/categories/${category.slug}`}
                    className="rounded-lg border border-ink-200 px-3.5 py-2 text-sm text-ink-700 transition hover:border-ink-400 hover:bg-ink-50"
                  >
                    {category.name}
                  </Link>
                ))}
              </div>
            </div>
          </div>
        )}

        {q && (
          <div className="mb-6 flex items-center justify-end">
            <SortDropdown value={sort} onChange={(value) => setParam({ sort: value, page: null })} hideLabel />
          </div>
        )}

        {q ? (
          <>
            {!loading && matchingStores.length > 0 && (
              <section className="mb-8" aria-labelledby="matching-stores-heading">
                <h2 id="matching-stores-heading" className="mb-3 text-lg font-semibold text-ink">
                  {t('search.storesMatching', { query: q })}
                </h2>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {matchingStores.map((store) => (
                    <Link
                      key={store.slug}
                      to={`/store/${encodeURIComponent(store.slug)}`}
                      className="flex items-center gap-3 rounded-card border border-ink-200 bg-white p-4 transition hover:border-ink-400 hover:shadow-card"
                    >
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-ink-100 text-ink-600">
                        <Store className="h-5 w-5" aria-hidden="true" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-semibold text-ink">{store.name}</span>
                        <span className="text-sm text-ink-500">{t('search.visitStore')}</span>
                      </span>
                    </Link>
                  ))}
                </div>
              </section>
            )}
            {loadError && items.length === 0 ? (
              <LoadError
                title={t('search.loadError')}
                message={loadError}
                onRetry={() => setRetry((value) => value + 1)}
              />
            ) : (
              <>
                {loadError && (
                  <LoadError
                    className="mb-5"
                    title={t('search.refreshError')}
                    message={loadError}
                    onRetry={() => setRetry((value) => value + 1)}
                  />
                )}
                <ProductGrid
                  products={items}
                  loading={loading}
                  emptyTitle={t('search.noResults', { query: q })}
                  emptyDescription={t('search.noResultsDescription')}
                  emptyAction={{ label: t('search.browseAll'), to: '/shop' }}
                />
              </>
            )}
            {totalPages > 1 && (
              <Pagination
                className="mt-10"
                page={page}
                totalPages={totalPages}
                totalItems={total}
                pageSize={PAGE_SIZE}
                onPageChange={(next) => {
                  setParam({ page: String(next) })
                  window.scrollTo({ top: 0, behavior: 'smooth' })
                }}
              />
            )}
          </>
        ) : (
          <EmptyState
            icon={<Search className="h-5 w-5" />}
            title={t('search.startTyping')}
            description={t('search.startTypingDescription')}
            action={{ label: t('search.browseAll'), to: '/shop' }}
          />
        )}
      </div>
    </div>
  )
}
