import { ArrowRight, Check, Package, Scale, Star, Trash2, X, type LucideIcon } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { Breadcrumbs } from '@/components/ui/Breadcrumbs'
import { Button } from '@/components/ui/Button'
import { EmptyState } from '@/components/ui/EmptyState'
import { SmartImage } from '@/components/ui/SmartImage'
import { sellerProfileHref } from '@/components/products/SellerLink'
import { useCompareStore } from '@/context/compareStore'
import { formatCurrency } from '@/lib/utils'
import type { Product } from '@/types'

function ProductImage({ product, className }: { product: Product; className?: string }) {
  const image = product.images.find((item) => item.isPrimary) ?? product.images[0]
  return (
    <SmartImage
      src={image?.imageUrl ?? product.primaryImage ?? undefined}
      alt={product.name}
      wrapperClassName={className}
    />
  )
}

function ProductSpecs({ product }: { product: Product }) {
  const { t } = useTranslation()
  const stock = product.variants.length
    ? product.variants.reduce((total, variant) => total + variant.stock, 0)
    : (product.availableStock ?? 0)
  const condition = t(`compare.conditionValues.${product.conditionType}`)

  const specs: Array<{ label: string; value: string; icon?: LucideIcon; positive?: boolean; href?: string }> = [
    { label: t('compare.brand'), value: product.brand || t('compare.notSpecified') },
    { label: t('compare.rating'), value: `${product.rating.toFixed(1)} · ${t('compare.reviews', { count: product.reviewCount })}`, icon: Star },
    {
      label: t('compare.availability'),
      value: stock > 0 ? t('compare.inStock') : t('compare.outOfStock'),
      icon: stock > 0 ? Check : X,
      positive: stock > 0,
    },
    { label: t('compare.seller'), value: product.sellerName || t('compare.notSpecified'), href: sellerProfileHref(product) },
    { label: t('compare.category'), value: product.categoryName || t('compare.notSpecified') },
    { label: t('compare.condition'), value: condition },
  ]

  return (
    <>
      {specs.map(({ label, value, icon: Icon, positive, href }) => (
        <div key={label} className="flex min-w-0 items-center justify-between gap-3 border-t border-ink-100 py-3">
          <span className="shrink-0 text-xs text-ink-500 sm:text-sm">{label}</span>
          <span className={`flex min-w-0 items-center gap-1.5 text-right text-xs font-medium sm:text-sm ${positive === undefined ? 'text-ink-800' : positive ? 'text-emerald-700' : 'text-ink-500'}`}>
            {Icon && <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
            {href ? (
              <Link
                to={href}
                aria-label={t('product.viewSellerProfile', { name: value })}
                className="truncate rounded-sm hover:text-ink hover:underline hover:underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink/70"
              >
                {value}
              </Link>
            ) : (
              <span className="truncate">{value}</span>
            )}
          </span>
        </div>
      ))}
    </>
  )
}

export default function ComparePage() {
  const { t } = useTranslation()
  const products = useCompareStore((state) => state.products)
  const remove = useCompareStore((state) => state.remove)
  const clear = useCompareStore((state) => state.clear)

  return (
    <div className="min-h-[55vh] bg-sand-50/60 pb-10 sm:pb-14">
      <header className="border-b border-ink-200 bg-white">
        <div className="container-page py-5 sm:py-7">
          <Breadcrumbs items={[{ label: t('compare.title') }]} />
          <div className="mt-5 flex flex-wrap items-end justify-between gap-4">
            <div className="max-w-2xl">
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-gold-700">{t('compare.eyebrow')}</p>
              <h1 className="mt-1.5 text-2xl font-bold tracking-tight text-ink sm:text-3xl">{t('compare.title')}</h1>
              <p className="mt-2 text-sm leading-relaxed text-ink-600 sm:text-base">{t('compare.description')}</p>
            </div>
            <div className="flex w-full items-center justify-between gap-3 sm:w-auto">
              <span className="inline-flex items-center gap-2 rounded-full border border-ink-200 bg-white px-3 py-2 text-xs font-semibold text-ink-700">
                <Scale className="h-4 w-4 text-gold-700" aria-hidden="true" />
                {t('compare.selected', { count: products.length })}
              </span>
              {products.length > 0 && (
                <Button variant="outline" size="sm" onClick={clear}>
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                  {t('compare.clear')}
                </Button>
              )}
            </div>
          </div>
        </div>
      </header>

      <div className="container-page pt-6 sm:pt-8">
        {products.length === 0 ? (
          <div className="mx-auto max-w-2xl rounded-2xl border border-ink-200 bg-white px-4 py-8 shadow-sm sm:px-8 sm:py-12">
            <EmptyState
              icon={<Scale className="h-5 w-5" />}
              title={t('compare.emptyTitle')}
              description={t('compare.emptyDescription')}
              action={{ label: t('compare.browseProducts'), to: '/shop' }}
              secondaryAction={{ label: t('compare.browseCategories'), to: '/categories' }}
            />
          </div>
        ) : (
          <>
            <div className="mb-4 flex items-center gap-2 text-xs text-ink-500 sm:mb-5 sm:text-sm">
              <Package className="h-4 w-4 shrink-0" aria-hidden="true" />
              <p>{t('compare.comparing', { count: products.length })}</p>
            </div>

            <div className="space-y-4 md:hidden">
              {products.map((product, index) => (
                <article key={product.id} className="overflow-hidden rounded-2xl border border-ink-200 bg-white shadow-sm">
                  <div className="flex items-start gap-3 p-4">
                    <ProductImage product={product} className="h-24 w-24 shrink-0 rounded-xl bg-sand-50 sm:h-28 sm:w-28" />
                    <div className="min-w-0 flex-1">
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-400">
                        {t('compare.itemNumber', { number: index + 1 })}
                      </p>
                      <h2 className="mt-1 line-clamp-2 text-sm font-semibold leading-snug text-ink sm:text-base">{product.name}</h2>
                      <p className="mt-2 text-lg font-bold text-ink">{formatCurrency(product.minPrice ?? 0)}</p>
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        <Button size="sm" to={product.productUrl ?? `/product/${product.slug}`}>
                          {t('compare.viewProduct')}
                          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                        </Button>
                        <button
                          type="button"
                          onClick={() => remove(product.id)}
                          aria-label={t('compare.removeProduct', { name: product.name })}
                          className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-ink-200 text-ink-500 transition hover:border-red-200 hover:bg-red-50 hover:text-red-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink/70"
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  </div>
                  <div className="border-t border-ink-100 px-4">
                    <ProductSpecs product={product} />
                  </div>
                </article>
              ))}
            </div>

            <div className="hidden overflow-hidden rounded-2xl border border-ink-200 bg-white shadow-sm md:block">
              <div className="overflow-x-auto">
                <div className="min-w-[760px]">
                  <div
                    className="grid divide-x divide-ink-100 bg-sand-50/70"
                    style={{ gridTemplateColumns: `minmax(9rem, 0.75fr) repeat(${products.length}, minmax(13rem, 1fr))` }}
                  >
                    <div className="flex items-end p-4 text-xs font-semibold uppercase tracking-wide text-ink-500">
                      {t('compare.product')}
                    </div>
                    {products.map((product, index) => (
                      <div key={product.id} className="min-w-0 p-4">
                        <div className="flex items-start gap-3">
                          <ProductImage product={product} className="h-20 w-20 shrink-0 rounded-xl bg-white" />
                          <div className="min-w-0 flex-1">
                            <p className="text-[10px] font-semibold uppercase tracking-wide text-ink-400">
                              {t('compare.itemNumber', { number: index + 1 })}
                            </p>
                            <h2 className="mt-1 line-clamp-2 text-sm font-semibold leading-snug text-ink">{product.name}</h2>
                            <p className="mt-2 text-base font-bold text-ink">{formatCurrency(product.minPrice ?? 0)}</p>
                          </div>
                        </div>
                        <div className="mt-3 flex items-center gap-2">
                          <Button size="sm" to={product.productUrl ?? `/product/${product.slug}`}>
                            {t('compare.viewProduct')}
                            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                          </Button>
                          <button
                            type="button"
                            onClick={() => remove(product.id)}
                            aria-label={t('compare.removeProduct', { name: product.name })}
                            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-ink-200 text-ink-500 transition hover:border-red-200 hover:bg-red-50 hover:text-red-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink/70"
                          >
                            <Trash2 className="h-4 w-4" aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                  {[
                    { key: 'brand', getValue: (product: Product) => product.brand || t('compare.notSpecified') },
                    {
                      key: 'rating',
                      getValue: (product: Product) => `${product.rating.toFixed(1)} · ${t('compare.reviews', { count: product.reviewCount })}`,
                    },
                    {
                      key: 'availability',
                      getValue: (product: Product) => {
                        const stock = product.variants.length
                          ? product.variants.reduce((total, variant) => total + variant.stock, 0)
                          : (product.availableStock ?? 0)
                        return stock > 0 ? t('compare.inStock') : t('compare.outOfStock')
                      },
                    },
                    { key: 'seller', getValue: (product: Product) => product.sellerName || t('compare.notSpecified') },
                    { key: 'category', getValue: (product: Product) => product.categoryName || t('compare.notSpecified') },
                    { key: 'condition', getValue: (product: Product) => t(`compare.conditionValues.${product.conditionType}`) },
                  ].map((spec) => (
                    <div
                      key={spec.key}
                      className="grid border-t border-ink-100"
                      style={{ gridTemplateColumns: `minmax(9rem, 0.75fr) repeat(${products.length}, minmax(13rem, 1fr))` }}
                    >
                      <div className="flex items-center px-4 py-3 text-sm font-medium text-ink-600">{t(`compare.${spec.key}`)}</div>
                      {products.map((product) => (
                        <div key={product.id} className="min-w-0 border-l border-ink-100 px-4 py-3 text-sm text-ink-800">
                          {spec.key === 'seller' && sellerProfileHref(product) ? (
                            <Link
                              to={sellerProfileHref(product)!}
                              aria-label={t('product.viewSellerProfile', { name: product.sellerName ?? '' })}
                              className="rounded-sm font-medium text-ink hover:underline hover:underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink/70"
                            >
                              {spec.getValue(product)}
                            </Link>
                          ) : (
                            spec.getValue(product)
                          )}
                        </div>
                      ))}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
