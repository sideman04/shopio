import { useTranslation } from 'react-i18next'
import { Loader2 } from 'lucide-react'
import { cn } from '@/lib/utils'

/* -------------------------------------------------------------------------- */
/* Skeleton                                                                    */
/* -------------------------------------------------------------------------- */

export function Skeleton({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('skeleton rounded-md', className)} aria-hidden="true" {...props} />
}

export function SkeletonText({ lines = 3, className }: { lines?: number; className?: string }) {
  return (
    <div className={cn('space-y-2', className)}>
      {Array.from({ length: lines }).map((_, i) => (
        <Skeleton key={i} className={cn('h-3.5', i === lines - 1 ? 'w-2/3' : 'w-full')} />
      ))}
    </div>
  )
}

/** Product-card skeleton matching the square image and controls in ProductCard. */
export function ProductCardSkeleton({ className, showSeller = true }: { className?: string; showSeller?: boolean }) {
  return (
    <div className={cn('flex h-full flex-col', className)} aria-hidden="true">
      <div className="relative">
        <Skeleton className="aspect-square w-full rounded-lg" />
        <Skeleton className="absolute left-2.5 top-2.5 h-5 w-11 rounded-full" />
        <Skeleton className="absolute right-2.5 top-2.5 h-9 w-9 rounded-full" />
      </div>
      <div className="mt-3 flex flex-1 flex-col">
        {showSeller && <Skeleton className="mb-2.5 h-8 w-36 rounded-full" />}
        <div className="min-h-10 space-y-1.5">
          <Skeleton className="h-3.5 w-[88%]" />
          <Skeleton className="h-3.5 w-[62%]" />
        </div>
        <div className="mt-1.5 flex h-4 items-center gap-1">
          <Skeleton className="h-3 w-16 rounded-full" />
          <Skeleton className="h-3 w-10 rounded-full" />
        </div>
        <div className="mt-2 flex h-6 items-center gap-2">
          <Skeleton className="h-4 w-20" />
          <Skeleton className="h-3 w-14" />
        </div>
        <Skeleton className="mt-3 h-10 w-full rounded-lg" />
      </div>
    </div>
  )
}

interface ProductGridSkeletonProps {
  count?: number
  columns?: 3 | 4
  className?: string
  showSeller?: boolean
}

export function ProductGridSkeleton({
  count = 8,
  columns = 4,
  className,
  showSeller = true,
}: ProductGridSkeletonProps) {
  const { t } = useTranslation()
  return (
    <div
      className={cn(
        'grid grid-cols-2 gap-x-4 gap-y-7 sm:gap-x-6 sm:gap-y-8',
        columns === 4 ? 'lg:grid-cols-3 xl:grid-cols-4' : 'lg:grid-cols-3',
        className,
      )}
      role="status"
      aria-label={t('common.labels.loadingProducts')}
      aria-busy="true"
    >
      {Array.from({ length: count }).map((_, i) => (
        <ProductCardSkeleton key={i} showSeller={showSeller} />
      ))}
    </div>
  )
}

export function CategorySkeleton({ className }: { className?: string }) {
  return (
    <div className={cn('overflow-hidden rounded-card border border-ink-200 bg-white shadow-card', className)} aria-hidden="true">
      <Skeleton className="aspect-[16/10] w-full rounded-none" />
      <div className="space-y-3 p-5">
        <div className="flex items-center justify-between gap-3">
          <Skeleton className="h-5 w-2/5" />
          <Skeleton className="h-6 w-16 rounded-full" />
        </div>
        <Skeleton className="h-3.5 w-full" />
        <Skeleton className="h-3.5 w-3/4" />
        <Skeleton className="mt-2 h-4 w-32" />
      </div>
    </div>
  )
}

export function CategoryGridSkeleton({ count = 6 }: { count?: number }) {
  const { t } = useTranslation()
  return (
    <div
      className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3"
      role="status"
      aria-label={t('common.labels.loadingData')}
      aria-busy="true"
    >
      {Array.from({ length: count }).map((_, index) => (
        <CategorySkeleton key={index} />
      ))}
    </div>
  )
}

export function ProductDetailsSkeleton() {
  const { t } = useTranslation()
  return (
    <div className="container-page py-6 sm:py-8" role="status" aria-label={t('common.labels.loadingPage')} aria-busy="true">
      <div className="mb-6 flex gap-2">
        <Skeleton className="h-4 w-12" />
        <Skeleton className="h-4 w-20" />
        <Skeleton className="h-4 w-40" />
      </div>
      <div className="grid gap-10 lg:grid-cols-2 lg:gap-14">
        <div>
          <Skeleton className="aspect-square w-full rounded-card" />
          <div className="mt-3 grid grid-cols-5 gap-3">
            {Array.from({ length: 5 }).map((_, index) => (
              <Skeleton key={index} className="aspect-square rounded-lg" />
            ))}
          </div>
        </div>
        <div className="space-y-5">
          <Skeleton className="h-4 w-28" />
          <Skeleton className="h-8 w-4/5" />
          <Skeleton className="h-4 w-44" />
          <div className="space-y-2">
            <Skeleton className="h-3.5 w-full" />
            <Skeleton className="h-3.5 w-5/6" />
          </div>
          <div className="flex items-center gap-3">
            <Skeleton className="h-9 w-32" />
            <Skeleton className="h-5 w-20" />
            <Skeleton className="h-6 w-16 rounded-full" />
          </div>
          <div className="space-y-3 border-t border-ink-200 pt-6">
            <Skeleton className="h-4 w-24" />
            <div className="flex gap-2">
              <Skeleton className="h-10 w-20 rounded-lg" />
              <Skeleton className="h-10 w-20 rounded-lg" />
              <Skeleton className="h-10 w-20 rounded-lg" />
            </div>
          </div>
          <div className="flex gap-3">
            <Skeleton className="h-11 w-28 rounded-lg" />
            <Skeleton className="h-11 flex-1 rounded-lg" />
          </div>
          <Skeleton className="h-20 w-full rounded-card" />
        </div>
      </div>
      <span className="sr-only">{t('common.labels.loadingPage')}</span>
    </div>
  )
}

export function CartItemSkeleton() {
  return (
    <div className="flex gap-4 p-4 sm:p-5" aria-hidden="true">
      <Skeleton className="h-20 w-20 shrink-0 rounded-lg sm:h-24 sm:w-24" />
      <div className="flex min-w-0 flex-1 flex-col gap-3 sm:flex-row sm:justify-between">
        <div className="space-y-2">
          <Skeleton className="h-4 w-48 max-w-full" />
          <Skeleton className="h-3 w-32" />
          <Skeleton className="h-3 w-24" />
        </div>
        <div className="flex items-end justify-between gap-3 sm:flex-col sm:items-end">
          <Skeleton className="h-8 w-24 rounded-lg" />
          <Skeleton className="h-4 w-20" />
        </div>
      </div>
    </div>
  )
}

export function CartSkeleton() {
  const { t } = useTranslation()
  return (
    <div className="container-page py-8" role="status" aria-label={t('common.labels.loadingData')} aria-busy="true">
      <div className="mb-6 space-y-2">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-4 w-32" />
      </div>
      <div className="grid gap-8 lg:grid-cols-[1fr_360px]">
        <div className="overflow-hidden rounded-card border border-ink-200 bg-white shadow-card divide-y divide-ink-100">
          {Array.from({ length: 3 }).map((_, index) => <CartItemSkeleton key={index} />)}
        </div>
        <div className="h-fit space-y-4 rounded-card border border-ink-200 bg-white p-5 shadow-card">
          <Skeleton className="h-5 w-36" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-4/5" />
          <Skeleton className="h-px w-full" />
          <Skeleton className="h-11 w-full rounded-lg" />
        </div>
      </div>
    </div>
  )
}

export function WishlistSkeleton() {
  return (
    <div className="container-page py-8" aria-busy="true">
      <ProductGridSkeleton />
    </div>
  )
}

export function SearchResultsSkeleton({ count = 8 }: { count?: number }) {
  return <ProductGridSkeleton count={count} />
}

/** Table skeleton for dashboard lists. */
export function TableSkeleton({ rows = 6, columns = 5 }: { rows?: number; columns?: number }) {
  const { t } = useTranslation()
  return (
    <div className="space-y-3" role="status" aria-label={t('common.labels.loadingData')}>
      {Array.from({ length: rows }).map((_, r) => (
        <div key={r} className="flex items-center gap-4">
          {Array.from({ length: columns }).map((_, c) => (
            <Skeleton key={c} className={cn('h-4', c === 0 ? 'w-1/3' : 'flex-1')} />
          ))}
        </div>
      ))}
    </div>
  )
}

export function ChartSkeleton({ className }: { className?: string }) {
  return <Skeleton className={cn('h-64 w-full rounded-card', className)} />
}

/* -------------------------------------------------------------------------- */
/* Spinner                                                                     */
/* -------------------------------------------------------------------------- */

export function Spinner({ className, label }: { className?: string; label?: string }) {
  const { t } = useTranslation()
  const resolvedLabel = label ?? t('common.labels.loading')
  return (
    <span role="status" aria-label={resolvedLabel} className="inline-flex items-center justify-center">
      <Loader2 className={cn('h-5 w-5 animate-spin text-ink-500', className)} />
    </span>
  )
}

export function FullPageLoader({ label }: { label?: string }) {
  const { t } = useTranslation()
  return (
    <div className="flex min-h-[50vh] flex-col items-center justify-center gap-3" role="status">
      <Spinner className="h-6 w-6" />
      <p className="text-sm text-ink-500">{label ?? t('common.labels.loadingPage')}</p>
    </div>
  )
}
