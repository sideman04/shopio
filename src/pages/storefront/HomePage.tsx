import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ArrowRight, Boxes, HeartHandshake, PackageCheck, Store } from 'lucide-react'
import type { Product } from '@/types'
import { HeroSection } from '@/components/storefront/HeroSection'
import { TrustFeatures } from '@/components/storefront/TrustFeatures'
import { CategoryTiles } from '@/components/storefront/CategoryTiles'
import { ProductRail } from '@/components/storefront/ProductRail'
import { PromoBanner } from '@/components/storefront/PromoBanner'
import { NewsletterForm } from '@/components/storefront/NewsletterForm'
import { SectionHeading } from '@/components/common/SectionHeading'
import { ProductGrid } from '@/components/products/ProductGrid'
import { Button } from '@/components/ui/Button'
import { useCatalogStore, useCategories, useCategoryCounts } from '@/context/catalogStore'
import { useAuthStore } from '@/context/authStore'
import { followingFeedService, productService } from '@/services'
import { isBannerLive, sortBanners } from '@/lib/banners'
import { PROMO_IMAGE } from '@/content/images'
import { useBannerRotation } from '@/components/storefront/useBannerRotation'
import { Reveal } from '@/components/motion/Motion'
import { LoadError } from '@/components/ui/LoadError'
import { EmptyState } from '@/components/ui/EmptyState'
import { errorMessage } from '@/services/apiClient'

/**
 * Storefront homepage.
 *
 * Compact storefront home built around marketplace data: featured listings,
 * categories, active admin promotions and recently listed products.
 */
export default function HomePage() {
  const { t } = useTranslation()
  const categories = useCategories()
  const counts = useCategoryCounts()
  const banners = useCatalogStore((s) => s.banners)
  const buyer = useAuthStore((s) => s.session?.user ?? null)
  const isBuyer = Boolean(buyer?.roles.includes('customer'))

  const [recommended, setRecommended] = useState<Product[]>([])
  const [trending, setTrending] = useState<Product[]>([])
  const [recentlyViewed, setRecentlyViewed] = useState<Product[]>([])
  const [popular, setPopular] = useState<Product[]>([])
  const [newArrivals, setNewArrivals] = useState<Product[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [retry, setRetry] = useState(0)
  const [followingProducts, setFollowingProducts] = useState<Product[]>([])
  const [followingCount, setFollowingCount] = useState(0)
  const [followingLoading, setFollowingLoading] = useState(false)
  const [followingError, setFollowingError] = useState<string | null>(null)
  const [followingRetry, setFollowingRetry] = useState(0)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    Promise.all([
      productService.getRecommendedProducts(8),
      productService.getTrendingProducts(8),
      productService.getRecentlyViewedProducts(8),
      productService.getFeaturedProducts(8),
      productService.getNewArrivals(8),
    ])
      .then(([recommendedProducts, trendingProducts, viewedProducts, featured, fresh]) => {
        if (cancelled) return
        setLoadError(null)
        setRecommended(recommendedProducts)
        setTrending(trendingProducts)
        setRecentlyViewed(viewedProducts)
        setPopular(featured.length > 0 ? featured : fresh.slice(0, 4))
        setNewArrivals(fresh)
      })
      .catch((error: unknown) => {
        if (cancelled) return
        setLoadError(error instanceof Error ? error.message : t('errors.productsLoad'))
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [retry])

  useEffect(() => {
    if (!isBuyer) {
      setFollowingProducts([])
      setFollowingCount(0)
      setFollowingError(null)
      setFollowingLoading(false)
      return
    }

    let cancelled = false
    setFollowingLoading(true)
    followingFeedService.fetchFollowingFeed({ page: 1, pageSize: 4, sort: 'latest' })
      .then((result) => {
        if (cancelled) return
        setFollowingProducts(result.items)
        setFollowingCount(result.followingCount)
        setFollowingError(null)
      })
      .catch((error: unknown) => {
        if (cancelled) return
        setFollowingError(errorMessage(error, t('sellerFollowing.feedError')))
      })
      .finally(() => {
        if (!cancelled) setFollowingLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [isBuyer, followingRetry, t])

  const tiles = useMemo(
    () => categories.map((category) => ({ ...category, productCount: counts[category.slug] ?? 0 })),
    [categories, counts],
  )

  const heroBanners = useMemo(
    () => sortBanners(banners.filter((banner) => banner.placement === 'home_hero' && isBannerLive(banner))),
    [banners],
  )
  const promoBanners = useMemo(
    () => sortBanners(banners.filter((banner) => banner.placement === 'home_promo' && isBannerLive(banner))),
    [banners],
  )
  const heroRotation = useBannerRotation(heroBanners)
  const promoRotation = useBannerRotation(promoBanners)
  const featuredIds = new Set([...recommended, ...trending, ...popular].map((product) => product.id))
  const distinctNewArrivals = newArrivals.filter((product) => !featuredIds.has(product.id))

  return (
    <div className="pb-16">
      <HeroSection
        banner={heroRotation.banner}
        rotation={{
          index: heroRotation.index,
          count: heroRotation.count,
          onSelect: heroRotation.select,
          paused: heroRotation.paused,
          onTogglePause: heroRotation.togglePaused,
        }}
      />

      <Reveal>
        <TrustFeatures className="border-b border-ink-200 py-6 sm:py-7" />
      </Reveal>

      {/* ------------------------------ Categories ---------------------------- */}
      <Reveal className="container-page pt-10 sm:pt-12">
        <section aria-labelledby="top-categories">
          <SectionHeading
              eyebrow={t('home.categoriesEyebrow')}
              title={t('home.categoriesTitle')}
              action={{ label: t('home.allCategories'), to: '/categories' }}
          />
          <CategoryTiles categories={tiles} />
        </section>
      </Reveal>

      {!loading && recommended.length > 0 && (
        <ProductRail
          eyebrow="Selected for you"
          title="Recommended for You"
          description="Relevant products based on permitted shopping interests and live catalogue signals."
          products={recommended}
          imageLoading="eager"
          viewAllHref="/shop"
          className="pt-12 sm:pt-14"
        />
      )}

      {!loading && trending.length > 0 && (
        <ProductRail
          eyebrow="Marketplace activity"
          title="Trending Now"
          description="Products gaining attention from shoppers and recent sales."
          products={trending.filter((product) => !featuredIds.has(product.id))}
          imageLoading="eager"
          viewAllHref="/shop?sort=popularity"
          className="pt-12 sm:pt-14"
        />
      )}

      {/* ------------------------------- Popular ------------------------------ */}
      <Reveal className="container-page pt-12 sm:pt-14">
        <section aria-labelledby="popular-products">
          <SectionHeading
            eyebrow={t('home.featuredEyebrow')}
            title={t('home.featuredTitle')}
            description={t('home.featuredDescription')}
            action={{ label: t('home.shopAll'), to: '/shop' }}
          />
          {loadError && popular.length === 0 ? (
            <LoadError
              title={t('home.featuredLoadError')}
              message={loadError}
              onRetry={() => setRetry((value) => value + 1)}
            />
          ) : (
            <>
              {loadError && (
                <LoadError
                  className="mb-5"
                  title={t('home.featuredRefreshError')}
                  message={loadError}
                  onRetry={() => setRetry((value) => value + 1)}
                />
              )}
              <ProductGrid
                products={popular}
                loading={loading}
                imageLoading="eager"
                emptyTitle={t('home.noProductsTitle')}
                emptyDescription={t('home.noProductsDescription')}
              />
            </>
          )}
        </section>
      </Reveal>

      {isBuyer && (
        <Reveal className="container-page pt-12 sm:pt-14">
          <section aria-labelledby="following-products">
            <SectionHeading
              eyebrow={t('home.followingEyebrow')}
              title={t('home.followingTitle')}
              description={t('home.followingDescription')}
              action={{ label: t('home.followingViewAll'), to: '/following' }}
            />
            {followingError ? (
              <LoadError
                title={t('sellerFollowing.feedErrorTitle')}
                message={followingError}
                onRetry={() => setFollowingRetry((value) => value + 1)}
              />
            ) : followingProducts.length > 0 || followingLoading ? (
              <ProductGrid products={followingProducts} loading={followingLoading} showSeller imageLoading="lazy" />
            ) : followingCount === 0 ? (
              <EmptyState
                icon={<HeartHandshake className="h-5 w-5" />}
                title={t('sellerFollowing.noFollowedStoresTitle')}
                description={t('sellerFollowing.noFollowedStoresDescription')}
                action={{ label: t('sellerFollowing.discoverStores'), to: '/shop' }}
              />
            ) : (
              <EmptyState
                icon={<Store className="h-5 w-5" />}
                title={t('sellerFollowing.noFeedProductsTitle')}
                description={t('sellerFollowing.noFeedProductsDescription')}
                action={{ label: t('home.followingViewAll'), to: '/following' }}
              />
            )}
          </section>
        </Reveal>
      )}

      {/* ----------------------------- Promotion ----------------------------- */}
      {promoRotation.banner && (
        <Reveal className="pt-12 sm:pt-14">
          <PromoBanner
            eyebrow={t('home.promoEyebrow')}
            title={promoRotation.banner.title}
            subtitle={promoRotation.banner.subtitle ?? ''}
            buttonLabel={promoRotation.banner.buttonText ?? t('home.hero.shopNow')}
            buttonHref={promoRotation.banner.targetUrl ?? '/shop'}
            imageUrl={promoRotation.banner.imageUrl ?? PROMO_IMAGE}
            rotation={{
              index: promoRotation.index,
              count: promoRotation.count,
              onSelect: promoRotation.select,
              paused: promoRotation.paused,
              onTogglePause: promoRotation.togglePaused,
            }}
          />
        </Reveal>
      )}

      {/* ---------------------------- New arrivals ---------------------------- */}
      {!loading && recentlyViewed.length > 0 && (
        <ProductRail
          eyebrow="Pick up where you left off"
          title="Recently Viewed"
          description="Available products you previously viewed while personalization was enabled."
          products={recentlyViewed}
          imageLoading="lazy"
          viewAllHref="/account/orders"
          className="pt-12 sm:pt-14"
        />
      )}

      {!loading && distinctNewArrivals.length > 0 && (
        <ProductRail
          eyebrow={t('home.newArrivalsEyebrow')}
          title={t('home.newArrivalsTitle')}
          description={t('home.newArrivalsDescription')}
          products={distinctNewArrivals}
          imageLoading="eager"
          viewAllHref="/shop?sort=newest"
          className="pt-12 sm:pt-14"
        />
      )}

      {/* --------------------------- Sell on RAGIZE --------------------------- */}
      <Reveal className="container-page pt-12 sm:pt-14">
        <section>
          <div className="grid items-center gap-6 border-y border-ink-200 py-7 sm:py-9 lg:grid-cols-[1.4fr_1fr]">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-ink-500">{t('home.sellerEyebrow')}</p>
              <h2 className="mt-2 text-2xl font-bold tracking-tight sm:text-[28px]">
                {t('home.sellerTitle')}
              </h2>
              <p className="mt-3 max-w-xl text-sm leading-relaxed text-ink-600">
                {t('home.sellerDescription')}
              </p>
              <div className="mt-5 flex flex-wrap gap-3">
                <Button to="/sell" size="lg">
                  {t('home.startSelling')}
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Button>
                <Button to="/sell#payouts" variant="outline" size="lg">
                  {t('home.payoutsAndFees')}
                </Button>
              </div>
            </div>
            <ul className="grid gap-4 border-t border-ink-200 pt-5 sm:grid-cols-3 lg:border-l lg:border-t-0 lg:pl-7 lg:pt-0">
              <li className="flex items-center gap-3 text-sm font-medium text-ink-700"><Store className="h-4 w-4 text-ink-500" />{t('home.storeProfile')}</li>
              <li className="flex items-center gap-3 text-sm font-medium text-ink-700"><Boxes className="h-4 w-4 text-ink-500" />{t('home.inventoryTools')}</li>
              <li className="flex items-center gap-3 text-sm font-medium text-ink-700"><PackageCheck className="h-4 w-4 text-ink-500" />{t('home.orderManagement')}</li>
            </ul>
          </div>
        </section>
      </Reveal>

      {/* ------------------------------ Newsletter ---------------------------- */}
      <Reveal className="container-page pt-12 sm:pt-14">
        <section>
          <div className="border-t border-ink-200 py-7 sm:py-9">
            <div className="grid items-center gap-6 lg:grid-cols-[1.2fr_1fr]">
              <div>
                <h2 className="text-xl font-bold tracking-tight sm:text-2xl">
                  {t('home.newsletterTitle')}
                </h2>
                <p className="mt-2 text-sm text-ink-500">
                  {t('home.newsletterDescription')}
                </p>
              </div>
              <NewsletterForm />
            </div>
          </div>
        </section>
      </Reveal>
    </div>
  )
}
