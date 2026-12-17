import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'
import type { Product } from '@/types'
import { cn } from '@/lib/utils'
import { ProductCard } from '@/components/products/ProductCard'
import { SectionHeading } from '@/components/common/SectionHeading'
import { ProductCardSkeleton } from '@/components/ui/Skeleton'
import { motion, useReducedMotion } from 'motion/react'
import { staggerItemVariants, staggerVariants } from '@/components/motion/Motion'

interface ProductRailProps {
  title: string
  eyebrow?: string
  description?: string
  products: Product[]
  loading?: boolean
  viewAllHref?: string
  className?: string
  imageLoading?: 'eager' | 'lazy'
  /** Show the linked seller name on each card. Defaults to true. */
  showSeller?: boolean
}

/**
 * Horizontally scrolling product rail used for New arrivals, Best sellers and
 * related products. Scrolls with the keyboard and snaps on touch devices.
 */
export function ProductRail({
  title,
  eyebrow,
  description,
  products,
  loading,
  viewAllHref,
  className,
  imageLoading = 'lazy',
  showSeller = true,
}: ProductRailProps) {
  const { t } = useTranslation()
  const shouldReduceMotion = useReducedMotion()
  const [showSkeleton, setShowSkeleton] = useState(false)

  useEffect(() => {
    if (!loading) {
      setShowSkeleton(false)
      return
    }

    const timer = window.setTimeout(() => setShowSkeleton(true), 120)
    return () => window.clearTimeout(timer)
  }, [loading])

  if (!loading && products.length === 0) return null

  return (
    <section className={cn('container-page', className)} aria-labelledby={`rail-${title.replace(/\s+/g, '-').toLowerCase()}`}>
      <div className="flex items-end justify-between gap-4">
        <SectionHeading
          eyebrow={eyebrow}
          title={title}
          description={description}
          className="mb-6 flex-1"
        />
        {viewAllHref && (
          <Link
            to={viewAllHref}
            className="group mb-6 inline-flex shrink-0 items-center gap-1.5 text-sm font-medium text-ink transition-colors hover:text-ink-600"
          >
            View all
            <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
          </Link>
        )}
      </div>

      {loading && products.length === 0 ? (
        <div
          className="grid grid-cols-2 gap-x-3 gap-y-7 sm:grid-cols-3 sm:gap-x-5 lg:grid-cols-4"
          role="group"
          aria-busy="true"
          aria-label={t('common.labels.loadingProducts')}
        >
          {showSkeleton && (
            <>
              {Array.from({ length: 4 }).map((_, i) => (
                <ProductCardSkeleton key={i} showSeller={showSeller} />
              ))}
            </>
          )}
          <span className="sr-only" role="status">{t('common.labels.loadingProducts')}</span>
        </div>
      ) : (
        <div aria-busy={loading}>
          {loading && showSkeleton && products.length > 0 && (
            <span className="sr-only" role="status">{t('common.labels.loadingProducts')}</span>
          )}
          <motion.div
            className={cn(
              'grid grid-cols-2 gap-x-3 gap-y-7 sm:grid-cols-3 sm:gap-x-5 lg:grid-cols-4 transition-opacity duration-200',
              loading && showSkeleton && 'opacity-65',
            )}
            variants={shouldReduceMotion ? undefined : staggerVariants}
            initial={shouldReduceMotion ? false : 'hidden'}
            whileInView="visible"
            viewport={{ once: true, amount: 0.08 }}
          >
            {products.map((product) => (
              <motion.div
                key={product.id}
                variants={shouldReduceMotion ? undefined : staggerItemVariants}
                transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
              >
                <ProductCard key={product.id} product={product} imageLoading={imageLoading} showSeller={showSeller} />
              </motion.div>
            ))}
          </motion.div>
        </div>
      )}
    </section>
  )
}
