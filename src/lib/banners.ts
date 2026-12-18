import type { Banner } from '@/types'
import { parseDateTime } from '@/lib/utils'

export function sortBanners(banners: Banner[]): Banner[] {
  return [...banners].sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id)
}

/**
 * True when a banner should be visible on the public storefront.
 *
 * The shared catalogue store also holds admin-only drafts, so storefront
 * consumers must check status and the schedule rather than rendering whatever
 * happens to be first in the list.
 */
export function isBannerLive(banner: Banner, now = Date.now()): boolean {
  if (banner.status !== 'active') return false
  const startsAt = banner.startsAt ? parseDateTime(banner.startsAt) : null
  const endsAt = banner.endsAt ? parseDateTime(banner.endsAt) : null
  if (banner.startsAt && (!startsAt || startsAt.getTime() > now)) return false
  if (banner.endsAt && (!endsAt || endsAt.getTime() < now)) return false
  return true
}
