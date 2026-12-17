import type { Paginated } from '@/types'
import { api } from './apiClient'

export interface FollowState {
  sellerId: number
  following: boolean
  followerCount?: number
}

export interface FollowingStore {
  id: number
  storeName: string
  storeSlug: string
  logoUrl: string | null
  followerCount: number
  isAvailable: boolean
  followedAt: string
}

export interface SellerFollower {
  fullName: string
  followedAt: string
}

function paginated<T>(items: T[], meta: { pagination?: { total?: number; page?: number; per_page?: number; total_pages?: number } }, page: number, pageSize: number): Paginated<T> {
  const pagination = meta.pagination
  const total = pagination?.total ?? items.length
  return {
    items,
    total,
    page: pagination?.page ?? page,
    pageSize: pagination?.per_page ?? pageSize,
    totalPages: pagination?.total_pages ?? Math.ceil(total / pageSize),
  }
}

export async function fetchFollowerCount(sellerId: number): Promise<number> {
  const response = await api.get<{ followerCount: number }>(`/sellers/${sellerId}/followers/count`, { anonymous: true })
  return response.data.followerCount
}

export async function fetchFollowState(sellerId: number): Promise<boolean> {
  const response = await api.get<FollowState>(`/sellers/${sellerId}/follow`)
  return response.data.following
}

export async function followSeller(sellerId: number): Promise<FollowState> {
  const response = await api.post<FollowState>(`/sellers/${sellerId}/follow`)
  return response.data
}

export async function unfollowSeller(sellerId: number): Promise<FollowState> {
  const response = await api.delete<FollowState>(`/sellers/${sellerId}/follow`)
  return response.data
}

export async function fetchBuyerFollowing(page = 1, pageSize = 12): Promise<Paginated<FollowingStore>> {
  const response = await api.get<FollowingStore[]>('/customers/following', {
    query: { page, per_page: pageSize },
  })
  return paginated(response.data ?? [], response.meta, page, pageSize)
}

export async function fetchSellerFollowers(page = 1, pageSize = 12): Promise<Paginated<SellerFollower>> {
  const response = await api.get<SellerFollower[]>('/sellers/followers', {
    query: { page, per_page: pageSize },
  })
  return paginated(response.data ?? [], response.meta, page, pageSize)
}