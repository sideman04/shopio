import { api } from './apiClient'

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
