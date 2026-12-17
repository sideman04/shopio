import type { Paginated, Product } from '@/types'
import { api } from './apiClient'
import { mapProductSummary } from './mappers'

export type FollowingFeedSort = 'latest' | 'recently_updated'

export interface FollowingFeedQuery {
  page?: number
  pageSize?: number
  sort?: FollowingFeedSort
  category?: string
  seller?: string
  cursor?: string
}

export interface FollowingFeedPage extends Paginated<Product> {
  followingCount: number
  hasMore: boolean
  nextCursor: string | null
}

export async function fetchFollowingFeed(query: FollowingFeedQuery = {}): Promise<FollowingFeedPage> {
  const { page = 1, pageSize = 12, sort = 'latest' } = query
  const response = await api.get<Record<string, unknown>[]>('/customers/following/feed', {
    query: {
      page,
      per_page: pageSize,
      sort,
      category: query.category || undefined,
      seller: query.seller || undefined,
      cursor: query.cursor,
    },
  })
  const items = (response.data ?? []).map(mapProductSummary)
  const pagination = response.meta.pagination
  const total = pagination?.total ?? items.length
  const resolvedPage = pagination?.page ?? page
  const resolvedPageSize = pagination?.per_page ?? pageSize
  const totalPages = pagination?.total_pages ?? Math.max(1, Math.ceil(total / resolvedPageSize))

  return {
    items,
    total,
    page: resolvedPage,
    pageSize: resolvedPageSize,
    totalPages,
    followingCount: Number(response.meta.following_count ?? 0),
    hasMore: Boolean(pagination?.has_more ?? resolvedPage < totalPages),
    nextCursor: typeof response.meta.next_cursor === 'string' ? response.meta.next_cursor : null,
  }
}
