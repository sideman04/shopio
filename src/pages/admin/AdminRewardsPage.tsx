import { useEffect, useState } from 'react'
import { Download, Gift, Save, ShieldCheck, TrendingUp } from 'lucide-react'
import { Alert, Button, Card, CardBody, CardHeader, CardTitle, Input, PageHeader, StatCard, Textarea } from '@/components/ui'
import { API_BASE_URL, api } from '@/services/apiClient'

interface RewardSettings {
  enabled: boolean
  referrals_enabled: boolean
  referral_reward_points: string
  welcome_bonus_points: string
  minimum_qualifying_purchase: string
  qualifying_order_status: string
  maximum_referrals_per_customer: number | null
  referral_eligibility_rules: { first_order_only?: boolean; require_verified_email?: boolean }
  reward_approval_mode: 'automatic' | 'manual'
  referral_expiration_days: number | null
  fraud_prevention_rules: { reject_self_referrals?: boolean; one_attribution_per_customer?: boolean; minimum_account_age_days?: number }
  conversion_enabled: boolean
  conversion_points: string
  conversion_amount: string
  minimum_conversion_points: string
  minimum_withdrawal_amount: string
  maximum_withdrawal_amount: string
  payout_methods: string[]
  withdrawal_approval_mode: 'manual' | 'automatic'
  withdrawal_processing_days: number
  purchase_spend_per_point: string
  points_per_purchase_unit: string
  redemption_points_for_value: string
  reward_value_per_redemption: string
  minimum_purchase: string
  maximum_redemption_value: string
}

interface ReferralRow {
  id: number
  referral_code: string
  status: string
  reward_points: string | number
  created_at: string
  referrer_name: string
  referrer_email: string
  referred_name: string
  referred_email: string
}

interface ConversionRow {
  id: number
  reference: string
  full_name: string
  email: string
  points: string | number
  amount: string | number
  payout_method: string
  payout_details: string | Record<string, unknown> | null
  status: string
  created_at: string
}

interface RewardStatistics {
  referrals: Record<string, number | string | null>
  conversions: Record<string, number | string | null>
}

const emptySettings: RewardSettings = {
  enabled: true,
  referrals_enabled: true,
  referral_reward_points: '100',
  welcome_bonus_points: '0',
  minimum_qualifying_purchase: '0',
  qualifying_order_status: 'delivered',
  maximum_referrals_per_customer: null,
  referral_eligibility_rules: { first_order_only: true, require_verified_email: true },
  reward_approval_mode: 'automatic',
  referral_expiration_days: null,
  fraud_prevention_rules: { reject_self_referrals: true, one_attribution_per_customer: true },
  conversion_enabled: false,
  conversion_points: '100',
  conversion_amount: '1000',
  minimum_conversion_points: '100',
  minimum_withdrawal_amount: '1000',
  maximum_withdrawal_amount: '1000000',
  payout_methods: ['mobile_money', 'bank_transfer'],
  withdrawal_approval_mode: 'manual',
  withdrawal_processing_days: 5,
  purchase_spend_per_point: '1000',
  points_per_purchase_unit: '1',
  redemption_points_for_value: '100',
  reward_value_per_redemption: '1000',
  minimum_purchase: '0',
  maximum_redemption_value: '50000',
}

export default function AdminRewardsPage() {
  const [settings, setSettings] = useState<RewardSettings>(emptySettings)
  const [referrals, setReferrals] = useState<ReferralRow[]>([])
  const [conversions, setConversions] = useState<ConversionRow[]>([])
  const [statistics, setStatistics] = useState<RewardStatistics | null>(null)
  const [referralSearch, setReferralSearch] = useState('')
  const [referralStatus, setReferralStatus] = useState('')
  const [conversionSearch, setConversionSearch] = useState('')
  const [conversionStatus, setConversionStatus] = useState('')
  const [userId, setUserId] = useState('')
  const [points, setPoints] = useState('')
  const [reason, setReason] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<string | null>(null)

  const load = async () => {
    setLoading(true)
    setError(null)
    try {
      const [referralsResponse, conversionsResponse, statisticsResponse] = await Promise.all([
        api.get<ReferralRow[]>('/admin/rewards/referrals', { query: { per_page: 100, search: referralSearch, status: referralStatus } }),
        api.get<ConversionRow[]>('/admin/rewards/conversions', { query: { per_page: 100, search: conversionSearch, status: conversionStatus } }),
        api.get<RewardStatistics>('/admin/rewards/statistics'),
      ])
      setReferrals(Array.isArray(referralsResponse.data) ? referralsResponse.data : [])
      setConversions(Array.isArray(conversionsResponse.data) ? conversionsResponse.data : [])
      // Tolerate partial payloads: missing groups render as zeros, never a crash.
      setStatistics({
        referrals: statisticsResponse.data?.referrals ?? {},
        conversions: statisticsResponse.data?.conversions ?? {},
      })
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Rewards management could not be loaded.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    api.get<RewardSettings>('/admin/rewards/settings')
      .then((response) => setSettings({ ...emptySettings, ...response.data }))
      .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : 'Rewards settings could not be loaded.'))
  }, [])
  useEffect(() => { void load() }, [referralSearch, referralStatus, conversionSearch, conversionStatus])

  const saveSettings = async () => {
    setSaving(true)
    setError(null)
    setResult(null)
    try {
      const response = await api.put<RewardSettings>('/admin/rewards/settings', settings)
      setSettings({ ...emptySettings, ...response.data })
      setResult('Rewards settings saved.')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Rewards settings could not be saved.')
    } finally {
      setSaving(false)
    }
  }

  const review = async (id: number, decision: string, note = '') => {
    try {
      await api.patch(`/admin/rewards/referrals/${id}`, { decision, note })
      await load()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The referral could not be updated.')
    }
  }

  const decideConversion = async (id: number, decision: string) => {
    try {
      await api.patch(`/admin/rewards/conversions/${id}`, { decision })
      await load()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The conversion request could not be updated.')
    }
  }

  const adjust = async () => {
    setSaving(true)
    setError(null)
    setResult(null)
    try {
      const response = await api.post<{ reference: string; availablePoints: string }>('/admin/rewards/adjust', {
        user_id: Number(userId), points: Number(points), reason,
      })
      setResult(`${response.data.reference} — balance ${response.data.availablePoints} points`)
      setUserId('')
      setPoints('')
      setReason('')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The reward adjustment could not be saved.')
    } finally {
      setSaving(false)
    }
  }

  const toggleSetting = (key: 'enabled' | 'referrals_enabled' | 'conversion_enabled', label: string) => (
    <label className="flex items-center gap-2 text-sm font-medium text-ink-700">
      <input type="checkbox" checked={settings[key]} onChange={(event) => setSettings((current) => ({ ...current, [key]: event.target.checked }))} />
      {label}
    </label>
  )

  const selectClass = 'mt-1 block w-full rounded-md border border-ink-200 bg-white px-3 py-2 text-sm'

  return (
    <div className="space-y-6">
      <PageHeader title="Referral & rewards" description="Configure earning and conversion rules, review referrals and process payout requests." />
      {error && <Alert tone="danger" title="Rewards management error">{error}</Alert>}
      {result && <Alert tone="success" title="Saved">{result}</Alert>}
      {loading && <p className="text-sm text-ink-500">Loading rewards management…</p>}
      {statistics && <div className="grid grid-cols-2 gap-3 sm:grid-cols-2 sm:gap-4 xl:grid-cols-4">
        <StatCard label="Referrals" value={Number(statistics.referrals.total ?? 0).toLocaleString()} icon={<Gift className="h-4 w-4" />} />
        <StatCard label="Awaiting reward review" value={Number(statistics.referrals.awaiting_approval ?? 0).toLocaleString()} icon={<TrendingUp className="h-4 w-4" />} />
        <StatCard label="Outstanding conversions" value={`${Number(statistics.conversions.outstanding_amount ?? 0).toLocaleString()} TZS`} icon={<TrendingUp className="h-4 w-4" />} />
        <StatCard label="Paid conversions" value={`${Number(statistics.conversions.completed_amount ?? 0).toLocaleString()} TZS`} icon={<TrendingUp className="h-4 w-4" />} />
      </div>}

      <Card>
        <CardHeader><CardTitle>Business rules</CardTitle></CardHeader>
        <CardBody className="space-y-6">
          <div className="grid gap-3 sm:grid-cols-3">
            {toggleSetting('enabled', 'Rewards enabled')}
            {toggleSetting('referrals_enabled', 'Referrals enabled')}
            {toggleSetting('conversion_enabled', 'Points conversion enabled')}
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Input label="Referral reward points" type="number" min="0" step="0.0001" value={settings.referral_reward_points} onChange={(event) => setSettings({ ...settings, referral_reward_points: event.target.value })} />
            <Input label="New customer welcome bonus" type="number" min="0" step="0.0001" value={settings.welcome_bonus_points} onChange={(event) => setSettings({ ...settings, welcome_bonus_points: event.target.value })} />
            <Input label="Minimum qualifying purchase (TZS)" type="number" min="0" step="0.01" value={settings.minimum_qualifying_purchase} onChange={(event) => setSettings({ ...settings, minimum_qualifying_purchase: event.target.value })} />
            <label className="block text-sm font-medium text-ink-700">Qualifying order status<select className={selectClass} value={settings.qualifying_order_status} onChange={(event) => setSettings({ ...settings, qualifying_order_status: event.target.value })}>{['confirmed', 'processing', 'partially_shipped', 'shipped', 'delivered'].map((status) => <option key={status} value={status}>{status.replace(/_/g, ' ')}</option>)}</select></label>
            <Input label="Maximum referrals per customer (blank = unlimited)" type="number" min="1" value={settings.maximum_referrals_per_customer ?? ''} onChange={(event) => setSettings({ ...settings, maximum_referrals_per_customer: event.target.value ? Number(event.target.value) : null })} />
            <Input label="Referral expiration days (blank = never)" type="number" min="1" value={settings.referral_expiration_days ?? ''} onChange={(event) => setSettings({ ...settings, referral_expiration_days: event.target.value ? Number(event.target.value) : null })} />
            <label className="block text-sm font-medium text-ink-700">Reward approval<select className={selectClass} value={settings.reward_approval_mode} onChange={(event) => setSettings({ ...settings, reward_approval_mode: event.target.value as RewardSettings['reward_approval_mode'] })}><option value="automatic">Automatic</option><option value="manual">Manual</option></select></label>
            <label className="flex items-center gap-2 text-sm font-medium text-ink-700"><input type="checkbox" checked={settings.referral_eligibility_rules.first_order_only ?? true} onChange={(event) => setSettings({ ...settings, referral_eligibility_rules: { ...settings.referral_eligibility_rules, first_order_only: event.target.checked } })} />First qualifying order only</label>
            <label className="flex items-center gap-2 text-sm font-medium text-ink-700"><input type="checkbox" checked={settings.referral_eligibility_rules.require_verified_email ?? true} onChange={(event) => setSettings({ ...settings, referral_eligibility_rules: { ...settings.referral_eligibility_rules, require_verified_email: event.target.checked } })} />Require verified email</label>
            <Input label="Minimum account age before referral qualification (days)" type="number" min="0" value={settings.fraud_prevention_rules.minimum_account_age_days ?? 0} onChange={(event) => setSettings({ ...settings, fraud_prevention_rules: { ...settings.fraud_prevention_rules, minimum_account_age_days: Number(event.target.value) } })} />
            <Input label="Purchase spend per reward point" type="number" min="0.01" step="0.01" value={settings.purchase_spend_per_point} onChange={(event) => setSettings({ ...settings, purchase_spend_per_point: event.target.value })} />
            <Input label="Points per purchase unit" type="number" min="0.0001" step="0.0001" value={settings.points_per_purchase_unit} onChange={(event) => setSettings({ ...settings, points_per_purchase_unit: event.target.value })} />
            <Input label="Minimum redemption purchase (TZS)" type="number" min="0" step="0.01" value={settings.minimum_purchase} onChange={(event) => setSettings({ ...settings, minimum_purchase: event.target.value })} />
            <Input label="Maximum redemption value (TZS)" type="number" min="0" step="0.01" value={settings.maximum_redemption_value} onChange={(event) => setSettings({ ...settings, maximum_redemption_value: event.target.value })} />
            <Input label="Redemption points for value" type="number" min="0.0001" step="0.0001" value={settings.redemption_points_for_value} onChange={(event) => setSettings({ ...settings, redemption_points_for_value: event.target.value })} />
            <Input label="Reward value per redemption (TZS)" type="number" min="0.01" step="0.01" value={settings.reward_value_per_redemption} onChange={(event) => setSettings({ ...settings, reward_value_per_redemption: event.target.value })} />
          </div>

          <div className="border-t border-ink-100 pt-5">
            <h3 className="mb-4 font-semibold">Conversion and withdrawals</h3>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <Input label="Points per conversion unit" type="number" min="0.0001" step="0.0001" value={settings.conversion_points} onChange={(event) => setSettings({ ...settings, conversion_points: event.target.value })} />
              <Input label="Money per conversion unit (TZS)" type="number" min="0.01" step="0.01" value={settings.conversion_amount} onChange={(event) => setSettings({ ...settings, conversion_amount: event.target.value })} />
              <Input label="Minimum conversion points" type="number" min="0.0001" step="0.0001" value={settings.minimum_conversion_points} onChange={(event) => setSettings({ ...settings, minimum_conversion_points: event.target.value })} />
              <Input label="Minimum withdrawal (TZS)" type="number" min="0" step="0.01" value={settings.minimum_withdrawal_amount} onChange={(event) => setSettings({ ...settings, minimum_withdrawal_amount: event.target.value })} />
              <Input label="Maximum withdrawal (TZS)" type="number" min="0" step="0.01" value={settings.maximum_withdrawal_amount} onChange={(event) => setSettings({ ...settings, maximum_withdrawal_amount: event.target.value })} />
              <Input label="Processing time (days)" type="number" min="0" value={settings.withdrawal_processing_days} onChange={(event) => setSettings({ ...settings, withdrawal_processing_days: Number(event.target.value) })} />
              <label className="block text-sm font-medium text-ink-700">Withdrawal approval<select className={selectClass} value={settings.withdrawal_approval_mode} onChange={(event) => setSettings({ ...settings, withdrawal_approval_mode: event.target.value as RewardSettings['withdrawal_approval_mode'] })}><option value="manual">Manual</option><option value="automatic">Automatic approval</option></select></label>
              <Input label="Supported payout methods (comma-separated)" value={settings.payout_methods.join(', ')} onChange={(event) => setSettings({ ...settings, payout_methods: event.target.value.split(',').map((method) => method.trim()).filter(Boolean) })} />
            </div>
          </div>

          <div className="flex justify-end"><Button onClick={() => void saveSettings()} loading={saving}><Save className="h-4 w-4" />Save rules</Button></div>
        </CardBody>
      </Card>

      <Card>
        <CardHeader><CardTitle>Referral management</CardTitle></CardHeader>
        <CardBody className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row">
            <Input aria-label="Search referrals" placeholder="Search names, emails or code" value={referralSearch} onChange={(event) => setReferralSearch(event.target.value)} />
            <select aria-label="Filter referral status" className={selectClass} value={referralStatus} onChange={(event) => setReferralStatus(event.target.value)}><option value="">All statuses</option>{['pending', 'registered', 'qualifying_purchase_completed', 'rewarded', 'rejected', 'suspended', 'expired'].map((status) => <option key={status} value={status}>{status.replace(/_/g, ' ')}</option>)}</select>
            <a className="inline-flex h-10 items-center justify-center gap-2 rounded-md border border-ink-200 px-3 text-sm font-medium" href={`${API_BASE_URL}/admin/rewards/export?type=referrals`}><Download className="h-4 w-4" />Export</a>
          </div>
          <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr className="border-b border-ink-100 text-ink-500"><th className="p-2">Referrer</th><th className="p-2">Referred customer</th><th className="p-2">Code / status</th><th className="p-2">Points</th><th className="p-2">Actions</th></tr></thead><tbody>
            {referrals.map((item) => <tr key={item.id} className="border-b border-ink-100"><td className="p-2">{item.referrer_name}<span className="block text-xs text-ink-500">{item.referrer_email}</span></td><td className="p-2">{item.referred_name}<span className="block text-xs text-ink-500">{item.referred_email}</span></td><td className="p-2"><span className="block">{item.referral_code}</span><span className="capitalize text-ink-500">{item.status.replace(/_/g, ' ')}</span></td><td className="p-2">{Number(item.reward_points).toLocaleString()}</td><td className="p-2"><div className="flex flex-wrap gap-2">{item.status === 'qualifying_purchase_completed' && <><Button size="sm" onClick={() => void review(item.id, 'approve')}>Approve</Button><Button size="sm" variant="secondary" onClick={() => void review(item.id, 'reject')}>Reject</Button></>}{!['rejected', 'suspended', 'expired'].includes(item.status) && <Button size="sm" variant="ghost" onClick={() => void review(item.id, 'suspend', 'Suspended during fraud review')}>Suspend</Button>}</div></td></tr>)}
          </tbody></table>{referrals.length === 0 && <p className="py-5 text-center text-sm text-ink-500">No referrals found.</p>}</div>
        </CardBody>
      </Card>

      <Card>
        <CardHeader><CardTitle>Conversion and withdrawal requests</CardTitle></CardHeader>
        <CardBody className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row">
            <Input aria-label="Search conversions" placeholder="Search customer or reference" value={conversionSearch} onChange={(event) => setConversionSearch(event.target.value)} />
            <select aria-label="Filter conversion status" className={selectClass} value={conversionStatus} onChange={(event) => setConversionStatus(event.target.value)}><option value="">All statuses</option>{['pending', 'approved', 'rejected', 'completed'].map((status) => <option key={status} value={status}>{status}</option>)}</select>
            <a className="inline-flex h-10 items-center justify-center gap-2 rounded-md border border-ink-200 px-3 text-sm font-medium" href={`${API_BASE_URL}/admin/rewards/export?type=conversions`}><Download className="h-4 w-4" />Export</a>
          </div>
          <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr className="border-b border-ink-100 text-ink-500"><th className="p-2">Customer</th><th className="p-2">Points / amount</th><th className="p-2">Payout</th><th className="p-2">Status</th><th className="p-2">Actions</th></tr></thead><tbody>
            {conversions.map((item) => <tr key={item.id} className="border-b border-ink-100"><td className="p-2">{item.full_name}<span className="block text-xs text-ink-500">{item.email} · {item.reference}</span></td><td className="p-2">{Number(item.points).toLocaleString()} pts<span className="block">{Number(item.amount).toLocaleString()} TZS</span></td><td className="p-2">{item.payout_method.replace(/_/g, ' ')}<span className="block max-w-48 truncate text-xs text-ink-500">{typeof item.payout_details === 'string' ? item.payout_details : JSON.stringify(item.payout_details ?? {})}</span></td><td className="p-2 capitalize">{item.status}</td><td className="p-2"><div className="flex flex-wrap gap-2">{item.status === 'pending' && <><Button size="sm" onClick={() => void decideConversion(item.id, 'approve')}>Approve</Button><Button size="sm" variant="secondary" onClick={() => void decideConversion(item.id, 'reject')}>Reject</Button></>}{item.status === 'approved' && <Button size="sm" onClick={() => void decideConversion(item.id, 'complete')}>Mark paid</Button>}</div></td></tr>)}
          </tbody></table>{conversions.length === 0 && <p className="py-5 text-center text-sm text-ink-500">No conversion requests found.</p>}</div>
        </CardBody>
      </Card>

      <Card>
        <CardHeader><CardTitle><span className="flex items-center gap-2"><Gift className="h-4 w-4" />Manual balance adjustment</span></CardTitle></CardHeader>
        <CardBody className="grid gap-4 sm:grid-cols-2">
          <Input label="Customer user ID" type="number" min="1" value={userId} onChange={(event) => setUserId(event.target.value)} />
          <Input label="Points adjustment" type="number" step="0.0001" value={points} onChange={(event) => setPoints(event.target.value)} hint="Use negative values to remove points." />
          <div className="sm:col-span-2"><Textarea label="Mandatory reason" rows={3} value={reason} onChange={(event) => setReason(event.target.value)} /></div>
          <div className="sm:col-span-2 flex justify-end"><Button onClick={() => void adjust()} loading={saving} disabled={!userId || !points || !reason.trim()}><ShieldCheck className="h-4 w-4" />Apply adjustment</Button></div>
        </CardBody>
      </Card>
    </div>
  )
}
