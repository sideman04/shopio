import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { RefreshCw, UserRoundCheck, UserRoundPlus } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/Button'
import { Skeleton } from '@/components/ui/Skeleton'
import { useAuthStore } from '@/context/authStore'
import { errorMessage } from '@/services/apiClient'
import { sellerFollowingService } from '@/services'
import { formatNumber } from '@/lib/utils'
import { cn } from '@/lib/utils'

interface SellerFollowControlProps {
  sellerId: number
  storeName: string
  className?: string
  initialFollowerCount?: number
  onFollowerCountChange?: (count: number) => void
  showFollowerCount?: boolean
  buttonVariant?: 'primary' | 'outline'
}

export function SellerFollowControl({
  sellerId,
  storeName,
  className,
  initialFollowerCount,
  onFollowerCountChange,
  showFollowerCount = true,
  buttonVariant = 'primary',
}: SellerFollowControlProps) {
  const { t } = useTranslation()
  const user = useAuthStore((state) => state.session?.user ?? null)
  const canFollow = Boolean(user?.roles.includes('customer') && user.sellerId !== sellerId)
  const [following, setFollowing] = useState(false)
  const [followerCount, setFollowerCount] = useState<number | null>(null)
  const [loading, setLoading] = useState(true)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string>()
  const [retry, setRetry] = useState(0)

  useEffect(() => {
    let active = true
    setLoading(true)
    setError(undefined)
    const countRequest = initialFollowerCount === undefined
      ? sellerFollowingService.fetchFollowerCount(sellerId)
      : Promise.resolve(initialFollowerCount)
    const stateRequest = canFollow
      ? sellerFollowingService.fetchFollowState(sellerId)
      : Promise.resolve(false)

    void Promise.allSettled([countRequest, stateRequest]).then(([countResult, stateResult]) => {
      if (!active) return
      const failures: string[] = []
      if (countResult.status === 'fulfilled') {
        setFollowerCount(countResult.value)
        onFollowerCountChange?.(countResult.value)
      }
      else failures.push(errorMessage(countResult.reason, t('sellerFollowing.followError')))
      if (stateResult.status === 'fulfilled') setFollowing(stateResult.value)
      else failures.push(errorMessage(stateResult.reason, t('sellerFollowing.followError')))
      if (failures.length > 0) setError(failures[0])
      setLoading(false)
    })

    return () => {
      active = false
    }
  }, [sellerId, canFollow, retry, t, initialFollowerCount, onFollowerCountChange])

  const toggleFollowing = async () => {
    if (!canFollow || pending || loading) return
    setPending(true)
    setError(undefined)
    try {
      const result = following
        ? await sellerFollowingService.unfollowSeller(sellerId)
        : await sellerFollowingService.followSeller(sellerId)
      setFollowing(result.following)
      if (result.followerCount !== undefined) {
        setFollowerCount(result.followerCount)
        onFollowerCountChange?.(result.followerCount)
      }
    } catch (cause) {
      setError(errorMessage(cause, t('sellerFollowing.actionError')))
    } finally {
      setPending(false)
    }
  }

  return (
    <div className={cn('flex flex-wrap items-center gap-x-3 gap-y-2', className)}>
      {showFollowerCount && (
        <span className="text-sm text-ink-600" aria-live="polite">
          {followerCount === null ? (
            <Skeleton className="inline-block h-4 w-24 align-middle" />
          ) : (
            t('sellerFollowing.followers', {
              count: followerCount,
              formattedCount: formatNumber(followerCount),
            })
          )}
        </span>
      )}

      {canFollow ? (
        <Button
          type="button"
          size="sm"
          variant={following ? 'outline' : buttonVariant}
          onClick={() => void toggleFollowing()}
          disabled={loading || pending}
          aria-label={t(following ? 'sellerFollowing.unfollowStore' : 'sellerFollowing.followStore', { store: storeName })}
          aria-pressed={following}
        >
          {following
            ? <UserRoundCheck className="h-4 w-4" aria-hidden="true" />
            : <UserRoundPlus className="h-4 w-4" aria-hidden="true" />}
          {loading ? t('sellerFollowing.loading') : following ? t('sellerFollowing.following') : t('sellerFollowing.follow')}
        </Button>
      ) : !user ? (
        <Button size="sm" variant="outline" to="/login">
          <UserRoundPlus className="h-4 w-4" aria-hidden="true" />
          {t('sellerFollowing.signInToFollow')}
        </Button>
      ) : null}

      {error && (
        <div className="flex items-center gap-2 text-xs text-danger-700" role="alert">
          <span>{error}</span>
          <button
            type="button"
            className="inline-flex min-h-8 items-center gap-1 font-semibold underline underline-offset-2"
            onClick={() => setRetry((value) => value + 1)}
            aria-label={t('sellerFollowing.retry')}
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            {t('sellerFollowing.retry')}
          </button>
        </div>
      )}
    </div>
  )
}