import { useEffect, useState } from 'react'
import { UsersRound } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Avatar } from '@/components/ui/Avatar'
import { EmptyState } from '@/components/ui/EmptyState'
import { LoadError } from '@/components/ui/LoadError'
import { PageHeader } from '@/components/ui/PageHeader'
import { Pagination } from '@/components/ui/Pagination'
import { Skeleton } from '@/components/ui/Skeleton'
import { errorMessage } from '@/services/apiClient'
import { sellerFollowingService } from '@/services'
import type { SellerFollower } from '@/services/sellerFollowingService'
import { formatDate, formatNumber } from '@/lib/utils'

const PAGE_SIZE = 12

export default function SellerFollowersPage() {
  const { t } = useTranslation()
  const [followers, setFollowers] = useState<SellerFollower[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [totalPages, setTotalPages] = useState(1)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string>()
  const [retry, setRetry] = useState(0)

  useEffect(() => {
    let active = true
    setLoading(true)
    setError(undefined)
    void sellerFollowingService.fetchSellerFollowers(page, PAGE_SIZE)
      .then((result) => {
        if (!active) return
        setFollowers(result.items)
        setTotal(result.total)
        setTotalPages(Math.max(1, result.totalPages))
      })
      .catch((cause: unknown) => {
        if (active) setError(errorMessage(cause, t('sellerFollowing.followersError')))
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [page, retry, t])

  return (
    <div className="space-y-6">
      <PageHeader title={t('sellerFollowing.followersTitle')} description={t('sellerFollowing.followersDescription')} />

      {error ? (
        <LoadError title={t('sellerFollowing.followersError')} message={error} onRetry={() => setRetry((value) => value + 1)} />
      ) : loading && followers.length === 0 ? (
        <div className="divide-y divide-ink-200" role="status" aria-label={t('sellerFollowing.loadingFollowers')} aria-busy="true">
          {Array.from({ length: 5 }).map((_, index) => (
            <div key={index} className="flex items-center gap-4 py-5" aria-hidden="true">
              <Skeleton className="h-11 w-11 shrink-0 rounded-full" />
              <div className="flex-1 space-y-2">
                <Skeleton className="h-4 w-40 max-w-full" />
                <Skeleton className="h-3.5 w-28" />
              </div>
            </div>
          ))}
        </div>
      ) : total === 0 ? (
        <EmptyState
          icon={<UsersRound className="h-5 w-5" />}
          title={t('sellerFollowing.noFollowersTitle')}
          description={t('sellerFollowing.noFollowersDescription')}
        />
      ) : (
        <>
          <p className="text-sm text-ink-500">{t('sellerFollowing.totalFollowers', { count: total, formattedCount: formatNumber(total) })}</p>
          <ul className="divide-y divide-ink-200 border-y border-ink-200">
            {followers.map((follower, index) => (
              <li key={`${follower.followedAt}-${index}`} className="flex items-center gap-4 py-4">
                <Avatar name={follower.fullName} size="md" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-ink">{follower.fullName}</p>
                  <time className="mt-1 block text-xs text-ink-500" dateTime={follower.followedAt}>
                    {t('sellerFollowing.followedOn', { date: formatDate(follower.followedAt, 'long') })}
                  </time>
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
            onPageChange={setPage}
          />
        </>
      )}
    </div>
  )
}