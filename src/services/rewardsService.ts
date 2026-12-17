import { ApiError, api } from './apiClient'

let pendingConversionIdempotencyKey: string | null = null

export interface RewardsTransaction {
  reference: string
  type: string
  points: string | number
  balance_after: string | number
  source_type: string | null
  source_reference: string | null
  reason: string | null
  expires_at: string | null
  created_at: string
}

export interface RewardsWallet {
  availablePoints: string
  pendingPoints: string
  lifetimeEarnedPoints: string
  redeemedPoints: string
  rewardValue: string
  cashEquivalentBalance: string
  tier: {
    code: string
    name: string
    qualificationPoints: number
    bonusPercent: string
    benefits: Record<string, unknown>
  }
  suspended: boolean
  rules: Record<string, unknown>
  transactions: RewardsTransaction[]
  campaigns: Array<{ name: string; description: string | null; bonus_points: string | number; start_at: string; end_at: string }>
}

export interface CustomerReferrals {
  enabled: boolean
  code: string
  referrals: Array<{
    status: string
    reward_points: string | number
    created_at: string
    qualified_at: string | null
    rewarded_at: string | null
    expires_at: string | null
    referred_customer: string
  }>
}

export interface RewardConversion {
  reference: string
  points: string | number
  amount: string | number
  payout_method: string
  status: 'pending' | 'approved' | 'rejected' | 'completed'
  admin_note: string | null
  created_at: string
  reviewed_at: string | null
  completed_at: string | null
}

export async function fetchRewardsWallet(): Promise<RewardsWallet> {
  const response = await api.get<RewardsWallet>('/customers/rewards/wallet')
  return response.data
}

export async function fetchRewardQuote(orderTotal: number) {
  const response = await api.get<Record<string, unknown>>('/customers/rewards/quote', {
    query: { order_total: orderTotal },
  })
  return response.data
}

export async function reserveRewards(orderId: number, points: number, orderTotal: number) {
  const response = await api.post<Record<string, unknown>>('/customers/rewards/redeem', {
    order_id: orderId,
    points,
    order_total: orderTotal,
  })
  return response.data
}

export async function fetchCustomerReferrals(): Promise<CustomerReferrals> {
  const response = await api.get<CustomerReferrals>('/customers/rewards/referrals')
  return response.data
}

export async function fetchRewardConversions(): Promise<RewardConversion[]> {
  const response = await api.get<RewardConversion[]>('/customers/rewards/conversions')
  return response.data
}

export async function requestRewardConversion(points: number, payoutMethod: string, payoutDetails: Record<string, string>) {
  pendingConversionIdempotencyKey ??= crypto.randomUUID()
  try {
    const response = await api.post<Record<string, unknown>>('/customers/rewards/conversions', {
      points,
      payout_method: payoutMethod,
      payout_details: payoutDetails,
    }, { headers: { 'Idempotency-Key': pendingConversionIdempotencyKey } })
    pendingConversionIdempotencyKey = null
    return response.data
  } catch (error) {
    const stillProcessing = error instanceof ApiError && error.message.includes('still being processed')
    if (error instanceof ApiError && error.status >= 400 && error.status < 500 && !stillProcessing) {
      pendingConversionIdempotencyKey = null
    }
    throw error
  }
}
