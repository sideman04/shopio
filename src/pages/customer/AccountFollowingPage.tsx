import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Heart, HeartOff, Store } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Avatar } from '@/components/ui/Avatar'
import { Button } from '@/components/ui/Button'
import { EmptyState } from '@/components/ui/EmptyState'
import { LoadError } from '@/components/ui/LoadError'
import { PageHeader } from '@/components/ui/PageHeader'
import { Pagination } from '@/components/ui/Pagination'
import { Skeleton } from '@/components/ui/Skeleton'
import { errorMessage } from '@/services/apiClient'
import { sellerFollowingService } from '@/services'
import type { FollowingStore } from '@/services/sellerFollowingService'
import { formatNumber } from '@/lib/utils'

const PAGE_SIZE = 12

export default function AccountFollowingPage() {
  const { t } = useTranslation()
  const [searchParams, setSearchParams] = useSearchParams()
  const requestedPage = Number(searchParams.get('page') ?? 1)
  const page = Number.isFinite(requestedPage) ? Math.max(1, Math.floor(requestedPage)) : 1
  const [stores, setStores] = useState<FollowingStore[]>([])
  const [total, setTotal] = useState(0)
  const [totalPages, setTotalPages] = useState(1)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string>()
  const [retry, setRetry] = useState(0)
  const [unfollowingId, setUnfollowingId] = useState<number | null>(null)

  useEffect(() => {
    let active = true
    setLoading(true)
    setError(undefined)
    void sellerFollowingService.fetchBuyerFollowing(page, PAGE_SIZE)
      .then((result) => {
        if (!active) return
        setStores(result.items)
        setTotal(result.total)
        setTotalPages(Math.max(1, result.totalPages))
      })
      .catch((cause: unknown) => {
        if (active) setError(errorMessage(cause, t('sellerFollowing.listError')))
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [page, retry, t])

  const changePage = (nextPage: number) => {
    setSearchParams((previous) => {
      const next = new URLSearchParams(previous)
      if (nextPage === 1) next.delete('page')
      else next.set('page', String(nextPage))
      return next
    })
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const unfollow = async (store: FollowingStore) => {
    if (unfollowingId !== null) return
    setUnfollowingId(store.id)
    setError(undefined)
    try {
      await sellerFollowingService.unfollowSeller(store.id)
      setStores((current) => current.filter((item) => item.id !== store.id))
      setTotal((current) => Math.max(0, current - 1))
      if (stores.length === 1 && page > 1) changePage(page - 1)
      else if (stores.length === 1 && page === 1) setRetry((value) => value + 1)
    } catch (cause) {
      setError(errorMessage(cause, t('sellerFollowing.actionError')))
    } finally {
      setUnfollowingId(null)
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader title={t('sellerFollowing.title')} description={t('sellerFollowing.description')} />

      {error && stores.length > 0 && (
        <LoadError title={t('sellerFollowing.actionError')} message={error} onRetry={() => setRetry((value) => value + 1)} />
      )}

      {loading && stores.length === 0 ? (
        <div className="divide-y divide-ink-200" role="status" aria-label={t('sellerFollowing.loadingList')} aria-busy="true">
          {Array.from({ length: 4 }).map((_, index) => (
            <div key={index} className="flex items-center gap-4 py-5" aria-hidden="true">
              <Skeleton className="h-14 w-14 shrink-0 rounded-lg" />
              <div className="min-w-0 flex-1 space-y-2">
                <Skeleton className="h-4 w-40 max-w-full" />
                <Skeleton className="h-3.5 w-28" />
              </div>
              <Skeleton className="h-9 w-28" />
            </div>
          ))}
        </div>
      ) : error && stores.length === 0 ? (
        <LoadError title={t('sellerFollowing.listError')} message={error} onRetry={() => setRetry((value) => value + 1)} />
      ) : stores.length === 0 ? (
        <EmptyState
          icon={<Heart className="h-5 w-5" />}
          title={t('sellerFollowing.emptyTitle')}
          description={t('sellerFollowing.emptyDescription')}
          action={{ label: t('sellerFollowing.discoverStores'), to: '/shop' }}
        />
      ) : (
        <>
          <p className="text-sm text-ink-500">{t('sellerFollowing.storeCount', { count: total, formattedCount: formatNumber(total) })}</p>
          <ul className="divide-y divide-ink-200 border-y border-ink-200">
            {stores.map((store) => (
              <li key={store.id} className="flex flex-wrap items-center gap-4 py-5 sm:flex-nowrap">
                <Avatar name={store.storeName} src={store.logoUrl} size="lg" className="rounded-lg" />
                <div className="min-w-0 flex-1">
                  {store.isAvailable ? (
                    <Link to={`/store/${encodeURIComponent(store.storeSlug)}`} className="font-semibold text-ink hover:underline">
                      {store.storeName}
                    </Link>
                  ) : (
                    <p className="font-semibold text-ink">{store.storeName}</p>
                  )}
                  <p className="mt-1 text-sm text-ink-500">
                    {store.isAvailable
                      ? t('sellerFollowing.followers', { count: store.followerCount, formattedCount: formatNumber(store.followerCount) })
                      : t('sellerFollowing.unavailable')}
                  </p>
                </div>
                <div className="flex w-full flex-wrap gap-2 sm:w-auto">
                  {store.isAvailable && (
                    <Button size="sm" variant="outline" to={`/store/${encodeURIComponent(store.storeSlug)}`}>
                      <Store className="h-4 w-4" aria-hidden="true" />
                      {t('sellerFollowing.visitStore')}
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => void unfollow(store)}
                    disabled={unfollowingId !== null}
                    aria-label={t('sellerFollowing.unfollowStore', { store: store.storeName })}
                  >
                    <HeartOff className="h-4 w-4" aria-hidden="true" />
                    {unfollowingId === store.id ? t('sellerFollowing.loading') : t('sellerFollowing.unfollow')}
                  </Button>
                </div>
              </li>
            ))}
          </ul>
          <Pagination
            className="pt-2"
            page={page}
            totalPages={totalPages}
            totalItems={total}
            pageSize={PAGE_SIZE}
            onPageChange={changePage}
          />
        </>
      )}
    </div>
  )
}