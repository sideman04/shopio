import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { Product } from '@/types'
import { cn } from '@/lib/utils'
import { ProductCard } from './ProductCard'
import { ProductGridSkeleton } from '@/components/ui/Skeleton'
import { EmptyState } from '@/components/ui/EmptyState'
import { PackageSearch } from 'lucide-react'
import { motion, useReducedMotion } from 'motion/react'
import { staggerItemVariants, staggerVariants } from '@/components/motion/Motion'

interface ProductGridProps {
  products: Product[]
  loading?: boolean
  columns?: 3 | 4
  className?: string
  emptyTitle?: string
  emptyDescription?: string
  emptyAction?: { label: string; to?: string; onClick?: () => void }
  skeletonCount?: number
  imageLoading?: 'eager' | 'lazy'
  /** Show the linked seller name on each card. Defaults to true. */
  showSeller?: boolean
}

/** Responsive product grid with built-in loading and empty states. */
export function ProductGrid({
  products,
  loading,
  columns = 4,
  className,
  emptyTitle = 'No products found',
  emptyDescription = 'Try adjusting your filters or search for something else.',
  emptyAction,
  skeletonCount = 8,
  imageLoading = 'lazy',
  showSeller = true,
}: ProductGridProps) {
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

  if (loading && products.length === 0) {
    return (
      <div aria-busy="true">
        {showSkeleton && <ProductGridSkeleton count={skeletonCount} columns={columns} className={className} showSeller={showSeller} />}
        <span className="sr-only" role="status">{t('common.labels.loadingProducts')}</span>
      </div>
    )
  }

  if (products.length === 0) {
    return (
      <EmptyState
        icon={<PackageSearch className="h-5 w-5" />}
        title={emptyTitle}
        description={emptyDescription}
        action={emptyAction}
      />
    )
  }

  return (
    <div aria-busy={loading}>
      {loading && showSkeleton && (
        <span className="sr-only" role="status">{t('common.labels.loadingProducts')}</span>
      )}
      <motion.div
        key={products.map((product) => product.id).join(':')}
        className={cn(
          'grid grid-cols-2 gap-x-4 gap-y-7 sm:gap-x-6 sm:gap-y-8 transition-opacity duration-200',
          columns === 4 ? 'lg:grid-cols-3 xl:grid-cols-4' : 'lg:grid-cols-3',
          loading && showSkeleton && 'opacity-65',
          className,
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
            <ProductCard product={product} imageLoading={imageLoading} showSeller={showSeller} />
          </motion.div>
        ))}
      </motion.div>
    </div>
  )
}
