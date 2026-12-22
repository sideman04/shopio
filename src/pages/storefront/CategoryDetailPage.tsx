import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { SlidersHorizontal } from 'lucide-react'
import type { CategoryDetail, Product, SortKey } from '@/types'
import { ProductGrid } from '@/components/products/ProductGrid'
import {
  EMPTY_FILTERS,
  FilterDrawerFooter,
  FilterSidebar,
  type FilterFacets,
  type ProductFilters,
} from '@/components/products/FilterSidebar'
import { SortDropdown } from '@/components/products/SortDropdown'
import { Breadcrumbs } from '@/components/ui/Breadcrumbs'
import { Button } from '@/components/ui/Button'
import { Drawer } from '@/components/ui/Drawer'
import { Pagination } from '@/components/ui/Pagination'
import { Badge } from '@/components/ui/Badge'
import { EmptyState } from '@/components/ui/EmptyState'
import { SmartImage } from '@/components/ui/SmartImage'
import { PackageSearch } from 'lucide-react'
import { PromoBanner } from '@/components/storefront/PromoBanner'
import { useCatalogStore, useCategories } from '@/context/catalogStore'
import { categoryService, productService } from '@/services'
import { formatNumber } from '@/lib/utils'
import { isBannerLive, sortBanners } from '@/lib/banners'
import { useBannerRotation } from '@/components/storefront/useBannerRotation'
import { LoadError } from '@/components/ui/LoadError'
import { CategoryGridSkeleton, ProductGridSkeleton } from '@/components/ui/Skeleton'
import { ApiError } from '@/services/apiClient'

const PAGE_SIZE = 12

function countActive(filters: ProductFilters) {
  return (
    filters.colors.length +
    filters.brands.length +
    (filters.minRating ?? 0) +
    (filters.minPrice > 0 ? 1 : 0) +
    (filters.maxPrice > 0 ? 1 : 0) +
    (filters.inStockOnly ? 1 : 0)
  )
}

/** Category listing: scoped filters, sorting and pagination for one category. */
export default function CategoryDetailPage() {
  const { t } = useTranslation()
  const { '*': routePath = '' } = useParams()
  const navigate = useNavigate()
  const categories = useCategories()
  const banners = useCatalogStore((s) => s.banners)
  const [category, setCategory] = useState<CategoryDetail | null>(null)
  const [categoryLoading, setCategoryLoading] = useState(true)
  const [categoryError, setCategoryError] = useState<unknown>(null)
  const [categoryRetry, setCategoryRetry] = useState(0)
  const childCategories = category?.children ?? []
  const breadcrumbCategories = category?.breadcrumb ?? []
  const categoryBanners = useMemo(
    () => sortBanners(banners.filter((banner) => banner.placement === 'category' && isBannerLive(banner))),
    [banners],
  )
  const promoRotation = useBannerRotation(categoryBanners)

  const [searchParams, setSearchParams] = useSearchParams()
  const sort = (searchParams.get('sort') as SortKey) ?? 'popularity'
  const page = Number(searchParams.get('page') ?? 1)
  const allProducts = searchParams.get('products') === 'all'

  const [filters, setFilters] = useState<ProductFilters>(EMPTY_FILTERS)
  const [items, setItems] = useState<Product[]>([])
  const [total, setTotal] = useState(0)
  const [totalPages, setTotalPages] = useState(1)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [retry, setRetry] = useState(0)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [draft, setDraft] = useState<ProductFilters>(EMPTY_FILTERS)

  const facets: FilterFacets = useMemo(() => productService.getFilterFacets(), [])

  useEffect(() => {
    let cancelled = false
    setCategory(null)
    setCategoryError(null)
    setCategoryLoading(true)
    categoryService.getCategory(routePath)
      .then((result) => {
        if (cancelled) return
        setCategory(result)
        const canonicalPath = result.breadcrumb.map((item) => item.slug).join('/')
        if (canonicalPath && routePath !== canonicalPath) {
          navigate(`/categories/${canonicalPath}${window.location.search}`, { replace: true })
        }
      })
      .catch((error: unknown) => {
        if (!cancelled) setCategoryError(error)
      })
      .finally(() => {
        if (!cancelled) setCategoryLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [routePath, categoryRetry, navigate])

  useEffect(() => {
    if (!category) return
    let cancelled = false
    setLoading(true)
    productService
      .queryProducts({
        categories: [category.slug],
        includeDescendants: allProducts,
        sort,
        page,
        pageSize: PAGE_SIZE,
        colors: filters.colors,
        brands: filters.brands,
        minPrice: filters.minPrice || undefined,
        maxPrice: filters.maxPrice || undefined,
        minRating: filters.minRating ?? undefined,
        inStockOnly: filters.inStockOnly,
      })
      .then((result) => {
        if (cancelled) return
        setLoadError(null)
        setItems(result.items)
        setTotal(result.total)
        setTotalPages(result.totalPages)
      })
      .catch((error: unknown) => {
        if (cancelled) return
        setLoadError(error instanceof Error ? error.message : 'Products could not be loaded. Please try again.')
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [category, allProducts, sort, page, filters, retry])

  if (categoryLoading) {
    return (
      <div className="container-page py-8">
        <CategoryGridSkeleton count={1} />
        <div className="mt-8">
          <ProductGridSkeleton count={8} />
        </div>
      </div>
    )
  }

  if (categoryError && !(categoryError instanceof ApiError && categoryError.status === 404)) {
    return (
      <div className="container-page py-16">
        <LoadError
          title={t('categories.loadError')}
          message={categoryError instanceof Error ? categoryError.message : t('errors.networkRetry')}
          onRetry={() => setCategoryRetry((value) => value + 1)}
        />
      </div>
    )
  }

  if (!category) {
    return (
      <div className="container-page py-20">
        <EmptyState
          icon={<PackageSearch className="h-5 w-5" />}
          title={t('categories.notFound')}
          description={t('categories.notFoundDescription')}
          action={{ label: t('categories.browseAll'), to: '/categories' }}
          secondaryAction={{ label: t('categories.shopEverything'), to: '/shop' }}
        />
      </div>
    )
  }

  const count = countActive(filters)
  const setParam = (patch: Record<string, string | null>) =>
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev)
      Object.entries(patch).forEach(([k, v]) => (v == null ? next.delete(k) : next.set(k, v)))
      return next
    })

  return (
    <div>
      {/* Category banner */}
      <div className="border-b border-ink-200 bg-sand-50">
        <div className="container-page py-8 sm:py-10">
          <Breadcrumbs items={[
            { label: t('categories.breadcrumb'), to: '/categories' },
            ...breadcrumbCategories.map((item, index) => ({
              label: item.name,
              ...(item.id === category.id ? {} : {
                to: `/categories/${breadcrumbCategories.slice(0, index + 1).map((part) => part.slug).join('/')}`,
              }),
            })),
          ]} />
          <div className="mt-5 grid items-center gap-6 sm:grid-cols-[1fr_auto]">
            <div>
              <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{category.name}</h1>
              {category.description && (
                <p className="mt-2 max-w-2xl text-sm leading-relaxed text-ink-600">{category.description}</p>
              )}
              <p className="mt-3 text-sm text-ink-500">
                {loading
                  ? t('categories.loading')
                  : t('categories.count', { count: total, formattedCount: formatNumber(total) })}
              </p>
            </div>
            {category.imageUrl && (
              <SmartImage
                src={category.imageUrl}
                alt={category.name}
                wrapperClassName="hidden h-28 w-44 rounded-card sm:block"
                fallbackLabel={category.name}
              />
            )}
          </div>
        </div>
      </div>

      {promoRotation.banner && (
        <PromoBanner
          eyebrow={t('categories.featured')}
          title={promoRotation.banner.title}
          subtitle={promoRotation.banner.subtitle ?? undefined}
          buttonLabel={promoRotation.banner.buttonText ?? t('home.hero.shopNow')}
          buttonHref={promoRotation.banner.targetUrl ?? '/shop'}
          imageUrl={promoRotation.banner.imageUrl ?? undefined}
          rotation={{
            index: promoRotation.index,
            count: promoRotation.count,
            onSelect: promoRotation.select,
            paused: promoRotation.paused,
            onTogglePause: promoRotation.togglePaused,
          }}
          className="border-b border-ink-200"
        />
      )}

      {childCategories.length > 0 && (
        <div className="border-b border-ink-200 bg-white">
          <div className="container-page py-6">
            <h2 className="mb-4 text-sm font-semibold text-ink-700">{t('categories.subcategories')}</h2>
            <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {childCategories.map((child) => (
                <li key={child.id}>
                  <Link
                    to={`/categories/${[...breadcrumbCategories.map((item) => item.slug), child.slug].join('/')}`}
                    className="group flex h-full flex-col overflow-hidden rounded-card border border-ink-200 bg-white shadow-card transition-shadow hover:shadow-lift focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink/70 focus-visible:ring-offset-2"
                  >
                    <SmartImage
                      src={child.imageUrl ?? undefined}
                      alt={child.name}
                      wrapperClassName="aspect-[16/10]"
                      fallbackLabel={child.name}
                      className="transition-transform duration-500 group-hover:scale-105"
                    />
                    <span className="flex items-center justify-between gap-3 p-4 text-sm font-semibold text-ink">
                      {child.name}
                      <span className="text-xs font-medium text-ink-500">
                        {t('categories.items', {
                          count: child.productCount ?? 0,
                          formattedCount: formatNumber(child.productCount ?? 0),
                        })}
                      </span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}

      <div className="container-page py-8">
        <div className="grid gap-8 lg:grid-cols-[260px_1fr]">
          <aside className="hidden lg:block" aria-label={t('shop.productFilters')}>
            <div className="sticky top-24">
              <FilterSidebar
                filters={filters}
                facets={facets}
                categories={categories}
                onChange={(next) => {
                  setFilters(next)
                  setParam({ page: null })
                }}
                onClear={() => setFilters(EMPTY_FILTERS)}
                showCategories={false}
                activeCount={count}
              />
            </div>
          </aside>

          <div>
            <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
              {childCategories.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setParam({ products: allProducts ? null : 'all', page: null })
                  }}
                  className="text-sm font-medium text-ink underline underline-offset-4"
                  aria-pressed={allProducts}
                >
                  {allProducts ? t('categories.directProducts') : t('categories.browseAllProducts')}
                </button>
              )}
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setDraft(filters)
                  setDrawerOpen(true)
                }}
                className="lg:hidden"
              >
                <SlidersHorizontal className="h-4 w-4" />
                {t('shop.filters')}
                {count > 0 && <Badge tone="dark" size="sm">{count}</Badge>}
              </Button>
              <div className="ml-auto">
                <SortDropdown value={sort} onChange={(value) => setParam({ sort: value, page: null })} hideLabel />
              </div>
            </div>

            {loadError && items.length === 0 ? (
              <LoadError
                title={t('errors.productsLoadTitle')}
                message={loadError}
                onRetry={() => setRetry((value) => value + 1)}
              />
            ) : (
              <>
                <h2 className="mb-4 text-lg font-semibold text-ink">
                  {allProducts ? t('categories.allProducts') : t('categories.directProducts')}
                </h2>
                {loadError && (
                  <LoadError
                    className="mb-5"
                    title={t('errors.productsRefreshTitle')}
                    message={loadError}
                    onRetry={() => setRetry((value) => value + 1)}
                  />
                )}
                <ProductGrid
                  products={items}
                  loading={loading}
                  emptyTitle={t('categories.noMatchTitle')}
                  emptyDescription={t('categories.noMatchDescription')}
                  emptyAction={{ label: t('categories.clearFilters'), onClick: () => setFilters(EMPTY_FILTERS) }}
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

            <p className="mt-10 text-sm text-ink-500">
              {t('categories.lookingForMore')}{' '}
              <Link to="/shop" className="font-medium text-ink underline-offset-2 hover:underline">
                {t('categories.browseCatalogue')}
              </Link>
              .
            </p>
          </div>
        </div>
      </div>

      <Drawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        title={t('categories.filterCategory', { category: category.name })}
        side="bottom"
        footer={
          <FilterDrawerFooter
            activeCount={countActive(draft)}
            onClear={() => setDraft(EMPTY_FILTERS)}
            onApply={() => {
              setFilters(draft)
              setDrawerOpen(false)
            }}
          />
        }
      >
        <FilterSidebar
          filters={draft}
          facets={facets}
          categories={categories}
          onChange={setDraft}
          onClear={() => setDraft(EMPTY_FILTERS)}
          showCategories={false}
          activeCount={countActive(draft)}
        />
      </Drawer>
    </div>
  )
}
