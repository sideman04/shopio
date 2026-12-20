import type {
  Banner,
  Category,
  Coupon,
  Paginated,
  Product,
  ProductStatus,
  Refund,
  Seller,
  SellerDocument,
  SellerPayout,
  SupportMessage,
  Transaction,
  User,
  UserStatus,
  VerificationStatus,
} from '@/types'
import { useCatalogStore, type ProductFormValues } from '@/context/catalogStore'
import { usePeopleStore } from '@/context/peopleStore'
import { useSystemStore } from '@/context/systemStore'
import { api, API_BASE_URL } from './apiClient'
import { LOCAL_DEMO } from './localDemo'
import { absoluteMediaUrl } from './uploadService'
import { sortBanners } from '@/lib/banners'
import {
  mapActivity,
  mapBanner,
  mapCategory,
  mapCoupon,
  mapOverview,
  mapPayout,
  mapProduct,
  mapRefund,
  mapSeller,
  mapSellerDocument,
  mapSupport,
  mapTransaction,
  mapUser,
  num,
  paginate,
  type AdminOverview,
} from './mappers'

/**
 * Admin service — `/admin`.
 *
 * All operations are authorised server-side. Local caches are refreshed from the
 * response so tables stay consistent without re-fetching everything.
 */

/* -------------------------------- Overview -------------------------------- */

export async function fetchOverview(): Promise<AdminOverview> {
  const response = await api.get<Record<string, unknown>>('/admin/overview')
  return mapOverview(response.data)
}

export interface MonitoringCheck {
  key: string
  label: string
  status: 'healthy' | 'error' | 'disabled'
  detail: string
  responseTimeMs?: number | null
}

export interface RedisCacheMonitoring {
  enabled: boolean
  available: boolean
  status: 'healthy' | 'disabled' | 'unavailable'
  hits: number
  misses: number
  hitRatioPercent: number
  memoryUsageBytes: number | null
  operationFailures: number
  responseTimeMs: number | null
}

export interface MonitoringFailure {
  time: string
  level: 'error' | 'critical'
  summary: string
  exception: string | null
  source: string | null
  requestId: string | null
}

export interface PerformanceAggregate {
  requests: number
  errors: number
  errorRatePercent: number
  slowRequests: number
  latencySamples: number
  latencyCoveragePercent: number
  averageServerProcessingTimeMs: number | null
  p50ServerProcessingTimeMs: number | null
  p95ServerProcessingTimeMs: number | null
  p99ServerProcessingTimeMs: number | null
  maxServerProcessingTimeMs: number | null
  averageDatabaseQueryTimeMs: number | null
  maxDatabaseQueryTimeMs: number | null
}

export interface MonitoringPerformance {
  windowHours: number
  generatedAt: string
  totals: PerformanceAggregate
  hourly: Array<PerformanceAggregate & { bucketStartedAt: string }>
  endpoints: Array<PerformanceAggregate & { method: string; endpoint: string }>
}

export interface MonitoringSnapshot {
  status: 'healthy' | 'degraded'
  checkedAt: string
  checks: MonitoringCheck[]
  runtime: {
    phpVersion: string
    memoryUsageBytes: number
    peakMemoryUsageBytes: number
    memoryLimitBytes: number | null
    loadAverage: number[] | null
  }
  logs: {
    warningsLastHour: number
    failuresLastHour: number
    recentFailures: MonitoringFailure[]
  }
  performance: MonitoringPerformance
  redis: RedisCacheMonitoring
  responseTimeMs: number
  serverProcessingTimeMs: number | null
  databaseQueryTimeMs: number | null
  networkOverheadMs: number | null
}

function serverTimingValue(serverTiming: string | undefined, metric: string): number | null {
  const entry = serverTiming?.split(',').find((part) => part.trim().startsWith(`${metric};`))
  const duration = entry?.match(/(?:^|;)\s*dur=([\d.]+)/)?.[1]
  if (!duration) return null
  const value = Number(duration)
  return Number.isFinite(value) ? Math.round(value * 10) / 10 : null
}

export async function fetchMonitoring(): Promise<MonitoringSnapshot> {
  const startedAt = performance.now()
  const response = await api.get<Omit<
    MonitoringSnapshot,
    'responseTimeMs' | 'serverProcessingTimeMs' | 'databaseQueryTimeMs' | 'networkOverheadMs'
  >>('/admin/monitoring')
  const responseTimeMs = Math.round((performance.now() - startedAt) * 10) / 10
  const serverProcessingTimeMs = serverTimingValue(response.serverTiming, 'app')
  const databaseQueryTimeMs = serverTimingValue(response.serverTiming, 'db')
  return {
    ...response.data,
    responseTimeMs,
    serverProcessingTimeMs,
    databaseQueryTimeMs,
    networkOverheadMs: serverProcessingTimeMs === null
      ? null
      : Math.round((responseTimeMs - serverProcessingTimeMs) * 10) / 10,
  }
}

export interface DiscoveryAnalytics {
  mostViewedCategories: Array<{ name: string; views: number }>
  trendingCategories: Array<{ name: string; interactions: number }>
  mostViewedProducts: Array<{ name: string; views: number }>
  mostWishlistedProducts: Array<{ name: string; wishlists: number }>
  mostSearchedQueries: Array<{ name: string; searches: number }>
  recommendationEngagement: number
}

export interface AdvancedAnalytics {
  rewardsIssued: number
  rewardsRedeemed: number
  outstandingRewardLiabilities: number
  activeLoyaltyMembers: number
  membershipDistribution: Array<{ tier: string; members: number }>
  bulkImportStats: Array<{ status: string; imports: number; importedRows: number }>
  imageUploadSuccessRate: number
  cameraUploadSuccesses: number
  activeVouchers: number
  voucherRedemptions: number
}

export interface AdminAnalytics {
  series: Array<{ label: string; revenue: number; orders: number }>
  statusBreakdown: Array<{ status: string; count: number }>
  revenueByCategory: Array<{ name: string; value: number }>
  topProducts: Array<{ name: string; units: number; revenue: number }>
  topSellers: Array<{ store: string; revenue: number; orders: number }>
  customerGrowth: Array<{ label: string; customers: number; newCustomers: number }>
  refundsPending: number
  payoutsPending: number
  discovery: DiscoveryAnalytics
  advanced: AdvancedAnalytics
}

export async function fetchAnalytics(days = 30): Promise<AdminAnalytics> {
  const response = await api.get<Record<string, unknown>>('/admin/analytics', { query: { days } })
  const row = response.data ?? {}
  return {
    series: Array.isArray(row.series)
      ? row.series.map((entry) => {
          const item = entry as Record<string, unknown>
          return { label: String(item.label ?? ''), revenue: num(item.revenue), orders: num(item.orders) }
        })
      : [],
    statusBreakdown: Array.isArray(row.statusBreakdown)
      ? row.statusBreakdown.map((entry) => {
          const item = entry as Record<string, unknown>
          return { status: String(item.status ?? ''), count: num(item.count) }
        })
      : [],
    revenueByCategory: Array.isArray(row.revenueByCategory)
      ? row.revenueByCategory.map((entry) => {
          const item = entry as Record<string, unknown>
          return { name: String(item.name ?? ''), value: num(item.value) }
        })
      : [],
    topProducts: Array.isArray(row.topProducts)
      ? row.topProducts.map((entry) => {
          const item = entry as Record<string, unknown>
          return { name: String(item.name ?? ''), units: num(item.units), revenue: num(item.revenue) }
        })
      : [],
    topSellers: Array.isArray(row.topSellers)
      ? row.topSellers.map((entry) => {
          const item = entry as Record<string, unknown>
          return {
            store: String(item.store ?? ''),
            revenue: num(item.revenue),
            orders: num(item.orders),
          }
        })
      : [],
    customerGrowth: Array.isArray(row.customerGrowth)
      ? row.customerGrowth.map((entry) => {
          const item = entry as Record<string, unknown>
          return {
            label: String(item.label ?? ''),
            customers: num(item.customers),
            newCustomers: num(item.newCustomers),
          }
        })
      : [],
    refundsPending: num(row.refundsPending),
    payoutsPending: num(row.payoutsPending),
    discovery: (() => {
      const discovery = (row.discovery ?? {}) as Record<string, unknown>
      const rows = (value: unknown) => Array.isArray(value) ? value as Array<Record<string, unknown>> : []
      return {
        mostViewedCategories: rows(discovery.mostViewedCategories).map((item) => ({ name: String(item.name ?? ''), views: num(item.views) })),
        trendingCategories: rows(discovery.trendingCategories).map((item) => ({ name: String(item.name ?? ''), interactions: num(item.interactions) })),
        mostViewedProducts: rows(discovery.mostViewedProducts).map((item) => ({ name: String(item.name ?? ''), views: num(item.views) })),
        mostWishlistedProducts: rows(discovery.mostWishlistedProducts).map((item) => ({ name: String(item.name ?? ''), wishlists: num(item.wishlists) })),
        mostSearchedQueries: rows(discovery.mostSearchedQueries).map((item) => ({ name: String(item.name ?? ''), searches: num(item.searches) })),
        recommendationEngagement: num(discovery.recommendationEngagement),
      }
    })(),
    advanced: (() => {
      const advanced = (row.advanced ?? {}) as Record<string, unknown>
      const rows = (value: unknown) => Array.isArray(value) ? value as Array<Record<string, unknown>> : []
      return {
        rewardsIssued: num(advanced.rewardsIssued),
        rewardsRedeemed: num(advanced.rewardsRedeemed),
        outstandingRewardLiabilities: num(advanced.outstandingRewardLiabilities),
        activeLoyaltyMembers: num(advanced.activeLoyaltyMembers),
        membershipDistribution: rows(advanced.membershipDistribution).map((item) => ({ tier: String(item.tier ?? ''), members: num(item.members) })),
        bulkImportStats: rows(advanced.bulkImportStats).map((item) => ({ status: String(item.status ?? ''), imports: num(item.imports), importedRows: num(item.importedRows) })),
        imageUploadSuccessRate: num(advanced.imageUploadSuccessRate),
        cameraUploadSuccesses: num(advanced.cameraUploadSuccesses),
        activeVouchers: num(advanced.activeVouchers),
        voucherRedemptions: num(advanced.voucherRedemptions),
      }
    })(),
  }
}

/* --------------------------------- Users ---------------------------------- */

export interface AdminUserQuery {
  role?: string
  status?: string
  q?: string
  page?: number
  pageSize?: number
}

export async function fetchUsers(query: AdminUserQuery = {}): Promise<Paginated<User>> {
  const { page = 1, pageSize = 20 } = query
  const response = await api.get<Record<string, unknown>[]>('/admin/users', {
    query: { role: query.role, status: query.status, q: query.q, page, per_page: pageSize },
  })
  const items = (response.data ?? []).map(mapUser)
  usePeopleStore.getState().setUsers(items)
  return paginate(items, response.meta, pageSize)
}

export async function setUserStatus(userId: number, status: UserStatus, reason?: string) {
  const response = await api.patch<Record<string, unknown>>(`/admin/users/${userId}/status`, {
    status,
    reason: reason ?? null,
  })
  const next = (response.data?.status ?? status) as UserStatus
  usePeopleStore.getState().setUserStatus(userId, next)
  return next
}

export async function deleteUser(userId: number): Promise<void> {
  await api.delete<null>(`/admin/users/${userId}`)
  usePeopleStore.getState().removeUser(userId)
}

export async function setUserRoles(userId: number, roles: User['roles']) {
  const response = await api.put<Record<string, unknown>>(`/admin/users/${userId}/roles`, { roles })
  const next = Array.isArray(response.data?.roles) ? (response.data.roles as User['roles']) : roles
  usePeopleStore.getState().setUserRoles(userId, next)
  return next
}

/* --------------------------------- Sellers -------------------------------- */

export interface AdminSellerQuery {
  verificationStatus?: string
  status?: string
  q?: string
  page?: number
  pageSize?: number
}

export async function fetchSellers(query: AdminSellerQuery = {}): Promise<Paginated<Seller>> {
  const { page = 1, pageSize = 20 } = query
  const response = await api.get<Record<string, unknown>[]>('/admin/sellers', {
    query: {
      verification_status: query.verificationStatus,
      status: query.status,
      q: query.q,
      page,
      per_page: pageSize,
    },
  })
  const items = (response.data ?? []).map(mapSeller)
  usePeopleStore.getState().setSellers(items)
  return paginate(items, response.meta, pageSize)
}

export async function setSellerVerification(
  sellerId: number,
  status: VerificationStatus,
  notes?: string,
): Promise<Seller> {
  const response = await api.patch<Record<string, unknown>>(`/admin/sellers/${sellerId}`, {
    verification_status: status,
    notes: notes ?? null,
  })
  const seller = mapSeller(response.data)
  usePeopleStore.getState().upsertSeller(seller)
  return seller
}

export async function setSellerStatus(sellerId: number, status: Seller['status']): Promise<Seller> {
  const response = await api.patch<Record<string, unknown>>(`/admin/sellers/${sellerId}`, { status })
  const seller = mapSeller(response.data)
  usePeopleStore.getState().upsertSeller(seller)
  return seller
}

export async function deleteSeller(sellerId: number): Promise<void> {
  await api.delete<null>(`/admin/sellers/${sellerId}`)
  usePeopleStore.getState().removeSeller(sellerId)
}

export async function setSellerCommission(sellerId: number, commissionRate: number): Promise<Seller> {
  const response = await api.patch<Record<string, unknown>>(`/admin/sellers/${sellerId}`, {
    commission_rate: commissionRate,
  })
  const seller = mapSeller(response.data)
  usePeopleStore.getState().upsertSeller(seller)
  return seller
}

export async function fetchSellerDocuments(sellerId: number): Promise<SellerDocument[]> {
  const response = await api.get<Record<string, unknown>[]>(`/admin/sellers/${sellerId}/documents`)
  return (response.data ?? []).map((row) => {
    const document = mapSellerDocument(row)
    return {
      ...document,
      fileUrl: LOCAL_DEMO && document.fileUrl.startsWith('data:')
        ? document.fileUrl
        : absoluteMediaUrl(`${API_BASE_URL}/admin/sellers/${sellerId}/documents/${document.id}/file`),
    }
  })
}

/* -------------------------------- Products -------------------------------- */

export interface AdminProductQuery {
  status?: string
  sellerId?: number
  q?: string
  page?: number
  pageSize?: number
}

export async function fetchProducts(query: AdminProductQuery = {}): Promise<Paginated<Product>> {
  const { page = 1, pageSize = 20 } = query
  const response = await api.get<Record<string, unknown>[]>('/admin/products', {
    query: {
      status: query.status,
      seller_id: query.sellerId,
      q: query.q,
      page,
      per_page: pageSize,
    },
  })
  const items = (response.data ?? []).map(mapProduct)
  const store = useCatalogStore.getState()
  const byId = new Map(store.products.map((product) => [product.id, product]))
  items.forEach((product) => byId.set(product.id, product))
  store.setProducts(Array.from(byId.values()))
  return paginate(items, response.meta, pageSize)
}

export async function moderateProduct(productId: number, status: ProductStatus, reason?: string) {
  const response = await api.patch<Record<string, unknown>>(`/admin/products/${productId}`, {
    status,
    rejection_reason: reason ?? null,
  })
  const next = (response.data?.status ?? status) as ProductStatus
  useCatalogStore.getState().setProductStatus(productId, next, reason)
  return next
}

export async function adminUpdateProduct(id: number, values: Partial<ProductFormValues>) {
  const payload = {
    name: values.name,
    brand: values.brand,
    category_id: values.categoryId,
    price: values.price,
  }
  if (values.status !== undefined) Object.assign(payload, { status: values.status })
  const response = await api.patch<Record<string, unknown>>(`/admin/products/${id}`, payload)
  const store = useCatalogStore.getState()
  const current = store.products.find((product) => product.id === id)
  if (!current) return response.data

  const category = values.categoryId == null
    ? undefined
    : store.categories.find((item) => item.id === values.categoryId)
  store.upsertProduct({
    ...current,
    name: values.name ?? current.name,
    brand: values.brand ?? current.brand,
    categoryId: values.categoryId ?? current.categoryId,
    categoryName: category?.name ?? current.categoryName,
    categorySlug: category?.slug ?? current.categorySlug,
    status: values.status ?? current.status,
    updatedAt: new Date().toISOString(),
    variants: values.price == null || current.variants.length === 0
      ? current.variants
      : current.variants.map((variant, index) => index === 0 ? { ...variant, price: values.price! } : variant),
  })
  return response.data
}

/* ------------------------------- Categories ------------------------------- */

export async function fetchCategories(): Promise<Category[]> {
  const response = await api.get<Record<string, unknown>[]>('/admin/categories')
  const categories = (response.data ?? []).map(mapCategory)
  useCatalogStore.getState().setCategories(categories)
  return categories
}

function categoryPayload(input: Partial<Category> & { name?: string }) {
  return {
    name: input.name,
    slug: input.slug,
    parent_id: input.parentId ?? null,
    description: input.description ?? null,
    image_url: input.imageUrl ?? null,
    sort_order: input.sortOrder,
    status: input.status,
  }
}

export async function createCategory(input: Partial<Category> & { name: string }): Promise<Category> {
  const response = await api.post<Record<string, unknown>>('/admin/categories', categoryPayload(input))
  const category = mapCategory(response.data)
  useCatalogStore.getState().upsertCategory(category)
  return category
}

export async function updateCategory(id: number, patch: Partial<Category>): Promise<Category> {
  const response = await api.patch<Record<string, unknown>>(`/admin/categories/${id}`, categoryPayload(patch))
  const category = mapCategory(response.data)
  useCatalogStore.getState().upsertCategory(category)
  return category
}

export async function deleteCategory(id: number) {
  await api.delete<null>(`/admin/categories/${id}`)
  useCatalogStore.getState().removeCategory(id)
}

/* --------------------------------- Coupons -------------------------------- */

export interface AdminCouponQuery {
  status?: string
  q?: string
  page?: number
  pageSize?: number
}

export async function fetchCoupons(query: AdminCouponQuery = {}): Promise<Paginated<Coupon>> {
  const { page = 1, pageSize = 20 } = query
  const response = await api.get<Record<string, unknown>[]>('/admin/promotions', {
    query: { status: query.status, q: query.q, page, per_page: pageSize },
  })
  const items = (response.data ?? []).map(mapCoupon)
  useCatalogStore.getState().setCoupons(items)
  return paginate(items, response.meta, pageSize)
}

function couponPayload(input: Partial<Coupon>) {
  return {
    code: input.code,
    description: input.description ?? null,
    discount_type: input.discountType,
    discount_value: input.discountValue,
    minimum_order_amount: input.minimumOrderAmount,
    maximum_discount_amount: input.maximumDiscountAmount ?? null,
    usage_limit: input.usageLimit ?? null,
    per_user_limit: input.perUserLimit ?? null,
    starts_at: input.startsAt ?? null,
    expires_at: input.expiresAt ?? null,
    status: input.status,
  }
}

export async function createCoupon(input: Omit<Coupon, 'id' | 'usedCount'>): Promise<Coupon> {
  const response = await api.post<Record<string, unknown>>('/admin/promotions', couponPayload(input))
  const coupon = mapCoupon(response.data)
  useCatalogStore.getState().upsertCoupon(coupon)
  return coupon
}

export async function updateCoupon(id: number, patch: Partial<Coupon>): Promise<Coupon> {
  const payload = couponPayload(patch)
  // The API treats `code` as immutable; omit empty values from partial updates.
  const compact = Object.fromEntries(Object.entries(payload).filter(([, value]) => value !== undefined))
  const response = await api.patch<Record<string, unknown>>(`/admin/promotions/${id}`, compact)
  const coupon = mapCoupon(response.data)
  useCatalogStore.getState().upsertCoupon(coupon)
  return coupon
}

export async function deleteCoupon(id: number) {
  await api.delete<null>(`/admin/promotions/${id}`)
  useCatalogStore.getState().removeCoupon(id)
}

/* --------------------------------- Banners -------------------------------- */

export interface AdminBannerQuery {
  placement?: string
  status?: string
  page?: number
  pageSize?: number
}

export async function fetchBanners(query: AdminBannerQuery = {}): Promise<Paginated<Banner>> {
  const { page = 1, pageSize = 20 } = query
  const response = await api.get<Record<string, unknown>[]>('/admin/banners', {
    query: { placement: query.placement, status: query.status, page, per_page: pageSize },
  })
  const items = sortBanners((response.data ?? []).map(mapBanner))
  useCatalogStore.getState().setBanners(items)
  return paginate(items, response.meta, pageSize)
}

function bannerPayload(input: Partial<Banner>) {
  return {
    title: input.title,
    subtitle: input.subtitle ?? null,
    image_url: input.imageUrl ?? null,
    button_text: input.buttonText ?? null,
    target_url: input.targetUrl ?? null,
    placement: input.placement,
    starts_at: input.startsAt ?? null,
    ends_at: input.endsAt ?? null,
    sort_order: input.sortOrder,
    status: input.status,
  }
}

export async function createBanner(input: Omit<Banner, 'id'>): Promise<Banner> {
  const response = await api.post<Record<string, unknown>>('/admin/banners', bannerPayload(input))
  const banner = mapBanner(response.data)
  useCatalogStore.getState().upsertBanner(banner)
  return banner
}

export async function updateBanner(id: number, patch: Partial<Banner>): Promise<Banner> {
  const payload = bannerPayload(patch)
  const compact = Object.fromEntries(Object.entries(payload).filter(([, value]) => value !== undefined))
  const response = await api.patch<Record<string, unknown>>(`/admin/banners/${id}`, compact)
  const banner = mapBanner(response.data)
  useCatalogStore.getState().upsertBanner(banner)
  return banner
}

export async function deleteBanner(id: number) {
  await api.delete<null>(`/admin/banners/${id}`)
  useCatalogStore.getState().removeBanner(id)
}

/* ------------------------------- Transactions ----------------------------- */

export interface AdminTransactionQuery {
  status?: string
  provider?: string
  q?: string
  page?: number
  pageSize?: number
}

export async function fetchTransactions(query: AdminTransactionQuery = {}): Promise<Paginated<Transaction>> {
  const { page = 1, pageSize = 20 } = query
  const response = await api.get<Record<string, unknown>[]>('/admin/transactions', {
    query: { status: query.status, provider: query.provider, q: query.q, page, per_page: pageSize },
  })
  const items = (response.data ?? []).map(mapTransaction)
  return paginate(items, response.meta, pageSize)
}

/* ---------------------------------- Refunds ------------------------------- */

export async function fetchRefunds(
  query: { status?: string; q?: string; page?: number; pageSize?: number } = {},
): Promise<Paginated<Refund>> {
  const { page = 1, pageSize = 20 } = query
  const response = await api.get<Record<string, unknown>[]>('/admin/refunds', {
    query: { status: query.status, q: query.q, page, per_page: pageSize },
  })
  const items = (response.data ?? []).map(mapRefund)
  return paginate(items, response.meta, pageSize)
}

export async function decideRefund(
  id: number,
  status: 'approved' | 'rejected' | 'processing' | 'succeeded' | 'failed',
  note?: string,
) {
  const response = await api.patch<Record<string, unknown>>(`/admin/refunds/${id}`, {
    status,
    note: note ?? null,
  })
  return mapRefund(response.data)
}

/* ---------------------------------- Payouts ------------------------------- */

export async function fetchPayouts(
  query: { status?: string; sellerId?: number; q?: string; page?: number; pageSize?: number } = {},
): Promise<Paginated<SellerPayout>> {
  const { page = 1, pageSize = 20 } = query
  const response = await api.get<Record<string, unknown>[]>('/admin/payouts', {
    query: { status: query.status, seller_id: query.sellerId, q: query.q, page, per_page: pageSize },
  })
  const items = (response.data ?? []).map(mapPayout)
  return paginate(items, response.meta, pageSize)
}

export async function decidePayout(
  id: number,
  status: 'requested' | 'pending' | 'processing' | 'paid' | 'rejected' | 'failed',
  adminNote?: string,
) {
  const response = await api.patch<Record<string, unknown>>(`/admin/payouts/${id}`, {
    status,
    admin_note: adminNote ?? null,
  })
  return mapPayout(response.data)
}

/* --------------------------------- Support -------------------------------- */

export async function fetchSupport(
  query: { status?: string; q?: string; page?: number; pageSize?: number } = {},
): Promise<Paginated<SupportMessage>> {
  const { page = 1, pageSize = 20 } = query
  const response = await api.get<Record<string, unknown>[]>('/admin/support', {
    query: { status: query.status, q: query.q, page, per_page: pageSize },
  })
  const items = (response.data ?? []).map(mapSupport)
  useSystemStore.getState().setSupportMessages(items)
  return paginate(items, response.meta, pageSize)
}

export async function setSupportStatus(id: number, status: SupportMessage['status']) {
  const response = await api.patch<Record<string, unknown>>(`/admin/support/${id}`, { status })
  const ticket = mapSupport(response.data)
  useSystemStore.getState().upsertSupport(ticket)
  return ticket
}

/* -------------------------------- Activity -------------------------------- */

export async function fetchActivity(
  query: { action?: string; entityType?: string; actorUserId?: number; q?: string; page?: number; pageSize?: number } = {},
) {
  const { page = 1, pageSize = 30 } = query
  const response = await api.get<Record<string, unknown>[]>('/admin/activity', {
    query: {
      action: query.action,
      entity_type: query.entityType,
      actor_user_id: query.actorUserId,
      q: query.q,
      page,
      per_page: pageSize,
    },
  })
  const items = (response.data ?? []).map(mapActivity)
  useSystemStore.getState().setActivity(items)
  return paginate(items, response.meta, pageSize)
}

/* -------------------------------- Settings -------------------------------- */

export async function fetchSettings(): Promise<Record<string, unknown>> {
  const response = await api.get<Record<string, unknown>>('/admin/settings')
  return response.data ?? {}
}

export async function updateSettings(settings: Record<string, unknown>): Promise<Record<string, unknown>> {
  const response = await api.patch<Record<string, unknown>>('/admin/settings', { settings })
  return response.data ?? {}
}

/* ------------------------------- Newsletter ------------------------------ */

export interface NewsletterCampaign {
  id: number
  subject: string
  status: 'queued' | 'sending' | 'sent' | 'sent_with_errors'
  audienceCount: number
  sentCount: number
  failedCount: number
  createdAt: string
  completedAt: string | null
}

export interface NewsletterDashboard {
  subscribedCount: number
  campaigns: NewsletterCampaign[]
}

export async function fetchNewsletterDashboard(): Promise<NewsletterDashboard> {
  const response = await api.get<Record<string, unknown>>('/admin/newsletter')
  const data = response.data ?? {}
  const campaigns = Array.isArray(data.campaigns) ? data.campaigns : []
  return {
    subscribedCount: num(data.subscribed_count),
    campaigns: campaigns.map((value) => {
      const campaign = value as Record<string, unknown>
      return {
        id: num(campaign.id),
        subject: String(campaign.subject ?? ''),
        status: String(campaign.status ?? 'queued') as NewsletterCampaign['status'],
        audienceCount: num(campaign.audience_count),
        sentCount: num(campaign.sent_count),
        failedCount: num(campaign.failed_count),
        createdAt: String(campaign.created_at ?? ''),
        completedAt: campaign.completed_at == null ? null : String(campaign.completed_at),
      }
    }),
  }
}

export async function createNewsletterCampaign(subject: string, message: string): Promise<NewsletterCampaign> {
  const response = await api.post<Record<string, unknown>>('/admin/newsletter/campaigns', { subject, message })
  const campaign = response.data ?? {}
  return {
    id: num(campaign.id),
    subject: String(campaign.subject ?? subject),
    status: String(campaign.status ?? 'queued') as NewsletterCampaign['status'],
    audienceCount: num(campaign.audience_count),
    sentCount: num(campaign.sent_count),
    failedCount: num(campaign.failed_count),
    createdAt: String(campaign.created_at ?? ''),
    completedAt: campaign.completed_at == null ? null : String(campaign.completed_at),
  }
}

/* ------------------------------ Announcements ----------------------------- */

export type AnnouncementAudience = 'service' | 'marketing'
export type AnnouncementStatus =
  | 'queued'
  | 'sending'
  | 'completed'
  | 'completed_with_failures'
  | 'failed'

export interface AnnouncementRecipients {
  registeredUsers: number
  newsletterSubscribers: number
  uniqueServiceRecipients: number
  uniqueMarketingRecipients: number
}

export interface Announcement {
  id: number
  subject: string
  heading: string
  audienceType: AnnouncementAudience
  status: AnnouncementStatus
  registeredUserCount: number
  newsletterSubscriberCount: number
  uniqueRecipientCount: number
  sentCount: number
  failedCount: number
  skippedCount: number
  createdAt: string
  startedAt: string | null
  completedAt: string | null
}

export interface AnnouncementDashboard {
  recipients: AnnouncementRecipients
  deliveryTotals: {
    emailsQueued: number
    emailsSent: number
    emailsFailed: number
    emailsPending: number
    emailsProcessing: number
    emailsRemaining: number
  }
  announcements: Announcement[]
  lastBroadcastAt: string | null
}

export interface AnnouncementInput {
  subject: string
  heading: string
  message: string
  audience_type: AnnouncementAudience
  cta_text: string | null
  cta_url: string | null
}

export interface AnnouncementDetail extends Announcement {
  message: string
  ctaText: string | null
  ctaUrl: string | null
  recipientStatuses: Array<{ status: string; count: number }>
  deliveryErrors: Array<{ code: string; count: number }>
}

function mapAnnouncement(value: Record<string, unknown>): Announcement {
  return {
    id: num(value.id),
    subject: String(value.subject ?? ''),
    heading: String(value.heading ?? ''),
    audienceType: String(value.audience_type ?? 'service') as AnnouncementAudience,
    status: String(value.status ?? 'queued') as AnnouncementStatus,
    registeredUserCount: num(value.registered_user_count),
    newsletterSubscriberCount: num(value.newsletter_subscriber_count),
    uniqueRecipientCount: num(value.unique_recipient_count),
    sentCount: num(value.sent_count),
    failedCount: num(value.failed_count),
    skippedCount: num(value.skipped_count),
    createdAt: String(value.created_at ?? ''),
    startedAt: value.started_at == null ? null : String(value.started_at),
    completedAt: value.completed_at == null ? null : String(value.completed_at),
  }
}

export async function fetchAnnouncementDashboard(): Promise<AnnouncementDashboard> {
  const response = await api.get<Record<string, unknown>>('/admin/announcements')
  const data = response.data ?? {}
  const recipients = (data.recipients ?? {}) as Record<string, unknown>
  const delivery = (data.delivery_totals ?? {}) as Record<string, unknown>
  const announcements = Array.isArray(data.announcements) ? data.announcements : []
  return {
    recipients: {
      registeredUsers: num(recipients.registered_users),
      newsletterSubscribers: num(recipients.newsletter_subscribers),
      uniqueServiceRecipients: num(recipients.unique_service_recipients),
      uniqueMarketingRecipients: num(recipients.unique_marketing_recipients),
    },
    deliveryTotals: {
      emailsQueued: num(delivery.emails_queued),
      emailsSent: num(delivery.emails_sent),
      emailsFailed: num(delivery.emails_failed),
      emailsPending: num(delivery.emails_pending),
      emailsProcessing: num(delivery.emails_processing),
      emailsRemaining: num(delivery.emails_remaining),
    },
    announcements: announcements.map((value) => mapAnnouncement(value as Record<string, unknown>)),
    lastBroadcastAt: data.last_broadcast_at == null ? null : String(data.last_broadcast_at),
  }
}

export async function previewAnnouncement(
  input: Pick<AnnouncementInput, 'heading' | 'message' | 'cta_text' | 'cta_url'>,
  includeUnsubscribe: boolean,
): Promise<{ html: string; text: string }> {
  const response = await api.post<{ html: string; text: string }>('/admin/announcements/preview', {
    ...input,
    include_unsubscribe: includeUnsubscribe,
  })
  return response.data
}

export async function createAnnouncement(input: AnnouncementInput, idempotencyKey: string): Promise<Announcement> {
  const response = await api.post<Record<string, unknown>>('/admin/announcements', input, {
    headers: { 'Idempotency-Key': idempotencyKey },
  })
  return mapAnnouncement(response.data ?? {})
}

export async function fetchAnnouncementDetail(id: number): Promise<AnnouncementDetail> {
  const response = await api.get<Record<string, unknown>>(`/admin/announcements/${id}`)
  const data = response.data ?? {}
  const statuses = Array.isArray(data.recipient_statuses) ? data.recipient_statuses : []
  const errors = Array.isArray(data.delivery_errors) ? data.delivery_errors : []
  return {
    ...mapAnnouncement(data),
    message: String(data.message ?? ''),
    ctaText: data.cta_text == null ? null : String(data.cta_text),
    ctaUrl: data.cta_url == null ? null : String(data.cta_url),
    recipientStatuses: statuses.map((value) => {
      const row = value as Record<string, unknown>
      return { status: String(row.status ?? ''), count: num(row.count) }
    }),
    deliveryErrors: errors.map((value) => {
      const row = value as Record<string, unknown>
      return { code: String(row.code ?? ''), count: num(row.count) }
    }),
  }
}

/* ---------------------- In-app notification campaigns -------------------- */

export type NotificationCampaignAudience = 'all' | 'customers' | 'sellers' | 'admins' | 'selected'
export type NotificationCampaignStatus = 'draft' | 'scheduled' | 'publishing' | 'published' | 'cancelled' | 'failed'

export interface NotificationCampaign {
  id: number
  title: string
  message: string
  targetUrl: string | null
  targetType: NotificationCampaignAudience
  status: NotificationCampaignStatus
  scheduledAt: string | null
  publishedAt: string | null
  createdAt: string
  recipientCount: number
  sentCount: number
  skippedCount: number
  failedCount: number
  readCount: number
  unreadCount: number
}

export interface NotificationCategory {
  categoryKey: string
  label: string
  enabled: boolean
  essential: boolean
  retentionDays: number
  updatedAt: string
}

export interface NotificationProcessingLog {
  id: number
  eventKey: string | null
  eventType: string
  category: string
  status: string
  attempts: number
  details: string | null
  createdAt: string
}

function mapNotificationCampaign(row: Record<string, unknown>): NotificationCampaign {
  return {
    id: num(row.id),
    title: String(row.title ?? ''),
    message: String(row.message ?? ''),
    targetUrl: row.target_url == null ? null : String(row.target_url),
    targetType: String(row.target_type ?? 'all') as NotificationCampaignAudience,
    status: String(row.status ?? 'draft') as NotificationCampaignStatus,
    scheduledAt: row.scheduled_at == null ? null : String(row.scheduled_at),
    publishedAt: row.published_at == null ? null : String(row.published_at),
    createdAt: String(row.created_at ?? ''),
    recipientCount: num(row.recipient_count),
    sentCount: num(row.sent_count),
    skippedCount: num(row.skipped_count),
    failedCount: num(row.failed_count),
    readCount: num(row.read_count),
    unreadCount: num(row.unread_count),
  }
}

export async function estimateNotificationRecipients(
  targetType: NotificationCampaignAudience,
  userIds: number[] = [],
): Promise<number> {
  const response = await api.post<{ estimatedRecipients: number }>('/admin/notification-campaigns/estimate', {
    target_type: targetType,
    user_ids: targetType === 'selected' ? userIds : undefined,
  })
  return num(response.data?.estimatedRecipients)
}

export async function fetchNotificationCampaigns(): Promise<NotificationCampaign[]> {
  const response = await api.get<Record<string, unknown>[]>('/admin/notification-campaigns', {
    query: { page: 1, per_page: 50 },
  })
  return (response.data ?? []).map(mapNotificationCampaign)
}

export async function createNotificationCampaign(input: {
  title: string
  message: string
  target_url: string | null
  target_type: NotificationCampaignAudience
  scheduled_at: string | null
  user_ids?: number[]
  request_key: string
}): Promise<NotificationCampaign> {
  const response = await api.post<Record<string, unknown>>('/admin/notification-campaigns', input)
  return mapNotificationCampaign(response.data ?? {})
}

export async function cancelNotificationCampaign(id: number): Promise<boolean> {
  const response = await api.post<{ cancelled: boolean }>(`/admin/notification-campaigns/${id}/cancel`)
  return Boolean(response.data?.cancelled)
}

export async function fetchNotificationCampaignStatistics(): Promise<Record<string, number>> {
  const response = await api.get<Record<string, number>>('/admin/notification-campaigns/statistics')
  return response.data ?? {}
}

export async function fetchNotificationProcessingLogs(): Promise<NotificationProcessingLog[]> {
  const response = await api.get<Record<string, unknown>[]>('/admin/notification-processing-logs', {
    query: { page: 1, per_page: 50 },
  })
  return (response.data ?? []).map((row) => ({
    id: num(row.id),
    eventKey: row.event_key == null ? null : String(row.event_key),
    eventType: String(row.event_type ?? ''),
    category: String(row.category ?? 'general'),
    status: String(row.status ?? ''),
    attempts: num(row.attempts),
    details: row.details == null ? null : String(row.details),
    createdAt: String(row.created_at ?? ''),
  }))
}

export async function fetchNotificationCategories(): Promise<NotificationCategory[]> {
  const response = await api.get<Record<string, unknown>[]>('/admin/notification-categories')
  return (response.data ?? []).map((row) => ({
    categoryKey: String(row.category_key ?? ''),
    label: String(row.label ?? ''),
    enabled: row.enabled === true || row.enabled === 1 || row.enabled === '1',
    essential: row.essential === true || row.essential === 1 || row.essential === '1',
    retentionDays: num(row.retention_days, 365),
    updatedAt: String(row.updated_at ?? ''),
  }))
}

export async function updateNotificationCategory(
  category: string,
  input: { enabled: boolean; retention_days: number },
): Promise<void> {
  await api.patch(`/admin/notification-categories/${encodeURIComponent(category)}`, input)
}
