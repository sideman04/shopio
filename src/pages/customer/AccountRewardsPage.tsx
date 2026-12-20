import { useEffect, useState } from 'react'
import { Copy, Gift, Percent, Star, Trophy, Wallet } from 'lucide-react'
import { Alert, Button, Card, CardBody, CardHeader, CardTitle, EmptyState, Input, PageHeader, StatCard, Table, TBody, TD, TH, THead, TR } from '@/components/ui'
import { fetchCustomerReferrals, fetchRewardConversions, fetchRewardsWallet, requestRewardConversion, type CustomerReferrals, type RewardConversion, type RewardsWallet } from '@/services/rewardsService'
import { formatDate } from '@/lib/utils'
import { toast } from '@/context/uiStore'

export default function AccountRewardsPage() {
  const [wallet, setWallet] = useState<RewardsWallet | null>(null)
  const [referrals, setReferrals] = useState<CustomerReferrals | null>(null)
  const [conversions, setConversions] = useState<RewardConversion[]>([])
  const [conversionPoints, setConversionPoints] = useState('')
  const [payoutMethod, setPayoutMethod] = useState('mobile_money')
  const [payoutAccount, setPayoutAccount] = useState('')
  const [conversionBusy, setConversionBusy] = useState(false)
  const [conversionError, setConversionError] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    fetchRewardsWallet()
      .then((value) => active && setWallet(value))
      .catch((cause: unknown) => active && setError(cause instanceof Error ? cause.message : 'Rewards could not be loaded.'))
      .finally(() => active && setLoading(false))
    fetchCustomerReferrals().then((value) => active && setReferrals(value)).catch(() => undefined)
    fetchRewardConversions().then((value) => active && setConversions(value)).catch(() => undefined)
    return () => { active = false }
  }, [])

  const number = (value: string | number | undefined) => Number(value ?? 0).toLocaleString(undefined, { maximumFractionDigits: 4 })
  const rules = wallet?.rules ?? {}
  // Tolerate partial API/demo payloads: missing collections render as empty states, never a crash.
  const transactions = wallet?.transactions ?? []
  const campaigns = wallet?.campaigns ?? []
  const referralList = referrals?.referrals ?? []
  const conversionList = Array.isArray(conversions) ? conversions : []
  const conversionEnabled = rules.conversion_enabled === true || rules.conversion_enabled === 1
  const payoutMethods = Array.isArray(rules.payout_methods) ? rules.payout_methods.map(String) : ['mobile_money', 'bank_transfer']
  const referralUrl = referrals ? `${window.location.origin}/register?ref=${encodeURIComponent(referrals.code)}` : ''

  const copyReferralLink = async () => {
    try {
      await navigator.clipboard.writeText(referralUrl)
      setCopied(true)
      toast.success('Referral link copied')
      window.setTimeout(() => setCopied(false), 1800)
    } catch {
      toast.error('Unable to copy referral link', 'Copy the link from the field instead.')
    }
  }

  const submitConversion = async () => {
    setConversionBusy(true)
    setConversionError(null)
    try {
      await requestRewardConversion(Number(conversionPoints), payoutMethod, { account: payoutAccount.trim() })
      setConversionPoints('')
      setPayoutAccount('')
      const [nextWallet, nextConversions] = await Promise.all([fetchRewardsWallet(), fetchRewardConversions()])
      setWallet(nextWallet)
      setConversions(nextConversions)
    } catch (cause) {
      setConversionError(cause instanceof Error ? cause.message : 'The conversion request could not be submitted.')
    } finally {
      setConversionBusy(false)
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader title="RAGIZE Rewards" description="Earn points, unlock membership benefits and redeem eligible rewards." />
      {error && <Alert tone="danger" title="Rewards unavailable">{error}</Alert>}
      {loading && <p className="text-sm text-ink-500">Loading rewards…</p>}
      {wallet && (
        <>
          {wallet.suspended && <Alert tone="danger" title="Reward account suspended">This account cannot earn or redeem points until an administrator restores it.</Alert>}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-2 sm:gap-4 xl:grid-cols-4">
            <StatCard label="Available points" value={number(wallet.availablePoints)} icon={<Wallet className="h-4 w-4" />} />
            <StatCard label="Pending points" value={number(wallet.pendingPoints)} icon={<Percent className="h-4 w-4" />} />
            <StatCard label="Lifetime earned" value={number(wallet.lifetimeEarnedPoints)} icon={<Trophy className="h-4 w-4" />} />
            <StatCard label="Redeemed points" value={number(wallet.redeemedPoints)} icon={<Gift className="h-4 w-4" />} />
          </div>

          <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
            <Card className="min-w-0">
              <CardHeader><CardTitle>Points history</CardTitle></CardHeader>
              {transactions.length === 0 ? (
                <CardBody><EmptyState title="No reward activity" description="Completed purchases and promotions will appear here." /></CardBody>
              ) : (
                <>
                  <div className="hidden lg:block">
                    <Table>
                      <THead><TR><TH>Reference</TH><TH>Type</TH><TH className="text-right">Points</TH><TH>Balance</TH><TH>Date</TH></TR></THead>
                      <TBody>
                        {transactions.map((item) => (
                          <TR key={item.reference}>
                            <TD><span className="font-medium">{item.reference}</span></TD>
                            <TD className="capitalize">{item.type.replace(/_/g, ' ')}</TD>
                            <TD className="text-right">{number(item.points)}</TD>
                            <TD>{number(item.balance_after)}</TD>
                            <TD>{formatDate(item.created_at, 'time')}</TD>
                          </TR>
                        ))}
                      </TBody>
                    </Table>
                  </div>
                  <ul className="divide-y divide-ink-100 lg:hidden">
                    {transactions.map((item) => (
                      <li key={item.reference} className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-2 px-4 py-3.5">
                        <div className="min-w-0">
                          <p className="text-xs text-ink-500">Reference</p>
                          <p className="break-all text-sm font-medium text-ink">{item.reference}</p>
                        </div>
                        <div className="text-right">
                          <p className="text-xs text-ink-500">Points</p>
                          <p className="text-sm font-semibold text-ink">{number(item.points)}</p>
                        </div>
                        <p className="min-w-0 break-words text-xs capitalize text-ink-500">{item.type.replace(/_/g, ' ')}</p>
                        <p className="text-right text-xs text-ink-500">{formatDate(item.created_at, 'time')}</p>
                        <p className="col-span-2 text-xs text-ink-500">Balance: {number(item.balance_after)}</p>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </Card>

            <div className="space-y-6">
              <Card>
                <CardHeader><CardTitle>Membership tier</CardTitle></CardHeader>
                <CardBody>
                  <div className="flex items-center gap-3"><span className="flex h-10 w-10 items-center justify-center rounded-full bg-gold-100 text-gold-700"><Star className="h-5 w-5" /></span><div><p className="font-semibold">{wallet.tier?.name ?? 'Member'}</p><p className="text-sm text-ink-500">{number(wallet.tier?.bonusPercent)}% earning bonus</p></div></div>
                </CardBody>
              </Card>
              <Card>
                <CardHeader><CardTitle>Available reward value</CardTitle></CardHeader>
                <CardBody><p className="text-2xl font-bold">{wallet.rewardValue} TZS</p><p className="mt-1 text-sm text-ink-500">Cash equivalent: {wallet.cashEquivalentBalance} TZS</p></CardBody>
              </Card>
              <Card>
                <CardHeader><CardTitle>Promotions</CardTitle></CardHeader>
                <CardBody>
                  {campaigns.length === 0 ? <p className="text-sm text-ink-500">No active promotions.</p> : campaigns.map((campaign) => (
                    <div key={campaign.name} className="border-b border-ink-100 py-2 last:border-0"><p className="font-medium">{campaign.name}</p>{campaign.description && <p className="text-sm text-ink-500">{campaign.description}</p>}</div>
                  ))}
                </CardBody>
              </Card>
            </div>
          </div>

          {referrals && (
            <Card>
              <CardHeader><CardTitle>Invite friends</CardTitle></CardHeader>
              <CardBody className="space-y-4">
                {!referrals.enabled && <Alert tone="info" title="Referrals are paused">Your referral link remains available, but new attributions are not being accepted.</Alert>}
                <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
                  <Input className="sm:min-w-0 sm:flex-1" label="Your referral link" readOnly value={referralUrl} />
                  <Button className="shrink-0" type="button" variant="secondary" onClick={() => void copyReferralLink()} disabled={!referralUrl}>
                    <Copy className="h-4 w-4" /> {copied ? 'Copied' : 'Copy link'}
                  </Button>
                </div>
                {referralList.length === 0 ? (
                  <EmptyState title="No referrals yet" description="Customers who register through your link will appear here." />
                ) : (
                  <>
                    <div className="hidden lg:block">
                      <Table>
                        <THead><TR><TH>Customer</TH><TH>Status</TH><TH className="text-right">Reward points</TH><TH>Registered</TH></TR></THead>
                        <TBody>{referralList.map((item, index) => (
                          <TR key={`${item.created_at}-${index}`}>
                            <TD>{item.referred_customer}</TD>
                            <TD className="capitalize">{item.status.replace(/_/g, ' ')}</TD>
                            <TD className="text-right">{number(item.reward_points)}</TD>
                            <TD>{formatDate(item.created_at, 'time')}</TD>
                          </TR>
                        ))}</TBody>
                      </Table>
                    </div>
                    <ul className="divide-y divide-ink-100 lg:hidden">
                      {referralList.map((item, index) => (
                        <li key={`${item.created_at}-${index}`} className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-2 px-4 py-3.5">
                          <div className="min-w-0">
                            <p className="text-xs text-ink-500">Customer</p>
                            <p className="break-words text-sm font-medium text-ink">{item.referred_customer}</p>
                          </div>
                          <div className="text-right">
                            <p className="text-xs text-ink-500">Reward points</p>
                            <p className="text-sm font-semibold text-ink">{number(item.reward_points)}</p>
                          </div>
                          <p className="min-w-0 break-words text-xs capitalize text-ink-500">{item.status.replace(/_/g, ' ')}</p>
                          <p className="text-right text-xs text-ink-500">{formatDate(item.created_at, 'time')}</p>
                        </li>
                      ))}
                    </ul>
                  </>
                )}
              </CardBody>
            </Card>
          )}

          {conversionEnabled && (
            <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
              <Card>
                <CardHeader><CardTitle>Convert points to money</CardTitle></CardHeader>
                <CardBody className="space-y-4">
                  {conversionError && <Alert tone="danger" title="Conversion request failed">{conversionError}</Alert>}
                  <p className="text-sm text-ink-600">{number(rules.conversion_points as number)} points = {Number(rules.conversion_amount ?? 0).toLocaleString()} TZS</p>
                  <Input label="Points to convert" type="number" min={Number(rules.minimum_conversion_points ?? 1)} max={Number(wallet.availablePoints)} step="1" value={conversionPoints} onChange={(event) => setConversionPoints(event.target.value)} />
                  <label className="block text-sm font-medium text-ink-700">
                    Payout method
                    <select className="mt-1 block w-full rounded-md border border-ink-200 bg-white px-3 py-2 text-sm" value={payoutMethod} onChange={(event) => setPayoutMethod(event.target.value)}>
                      {payoutMethods.map((method) => <option key={method} value={method}>{method.replace(/_/g, ' ')}</option>)}
                    </select>
                  </label>
                  <Input label="Payout phone or account" autoComplete="off" value={payoutAccount} onChange={(event) => setPayoutAccount(event.target.value)} />
                  <Button onClick={() => void submitConversion()} loading={conversionBusy} disabled={!conversionPoints || !payoutAccount.trim() || Number(conversionPoints) > Number(wallet.availablePoints)}>
                    Request conversion
                  </Button>
                </CardBody>
              </Card>
              <Card>
                <CardHeader><CardTitle>Conversion history</CardTitle></CardHeader>
                {conversionList.length === 0 ? <CardBody><EmptyState title="No conversion requests" description="Your conversion history will appear here." /></CardBody> : (
                  <>
                    <div className="hidden lg:block">
                      <Table>
                        <THead><TR><TH>Reference</TH><TH>Points</TH><TH>Amount</TH><TH>Status</TH><TH>Requested</TH></TR></THead>
                        <TBody>{conversionList.map((item) => (
                          <TR key={item.reference}>
                            <TD><span className="font-medium">{item.reference}</span></TD>
                            <TD>{number(item.points)}</TD>
                            <TD>{Number(item.amount).toLocaleString()} TZS</TD>
                            <TD className="capitalize">{item.status}</TD>
                            <TD>{formatDate(item.created_at, 'time')}</TD>
                          </TR>
                        ))}</TBody>
                      </Table>
                    </div>
                    <ul className="divide-y divide-ink-100 lg:hidden">
                      {conversionList.map((item) => (
                        <li key={item.reference} className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-2 px-4 py-3.5">
                          <div className="min-w-0">
                            <p className="text-xs text-ink-500">Reference</p>
                            <p className="break-all text-sm font-medium text-ink">{item.reference}</p>
                          </div>
                          <div className="text-right">
                            <p className="text-xs text-ink-500">Amount</p>
                            <p className="text-sm font-semibold text-ink">{Number(item.amount).toLocaleString()} TZS</p>
                          </div>
                          <p className="min-w-0 break-words text-xs capitalize text-ink-500">{item.status} - {number(item.points)} points</p>
                          <p className="text-right text-xs text-ink-500">{formatDate(item.created_at, 'time')}</p>
                        </li>
                      ))}
                    </ul>
                  </>
                )}
              </Card>
            </div>
          )}
        </>
      )}
    </div>
  )
}
