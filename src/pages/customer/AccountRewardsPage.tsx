import { useEffect, useState } from 'react'
import { Gift, Percent, Star, Trophy, Wallet } from 'lucide-react'
import { Alert, Card, CardBody, CardHeader, CardTitle, EmptyState, PageHeader, StatCard, Table, TBody, TD, TH, THead, TR } from '@/components/ui'
import { fetchRewardsWallet, type RewardsWallet } from '@/services/rewardsService'
import { formatDate } from '@/lib/utils'

export default function AccountRewardsPage() {
  const [wallet, setWallet] = useState<RewardsWallet | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    fetchRewardsWallet()
      .then((value) => active && setWallet(value))
      .catch((cause: unknown) => active && setError(cause instanceof Error ? cause.message : 'Rewards could not be loaded.'))
      .finally(() => active && setLoading(false))
    return () => { active = false }
  }, [])

  const number = (value: string | number | undefined) => Number(value ?? 0).toLocaleString(undefined, { maximumFractionDigits: 4 })

  return (
    <div className="space-y-6">
      <PageHeader title="RAGIZE Rewards" description="Earn points, unlock membership benefits and redeem eligible rewards." />
      {error && <Alert tone="danger" title="Rewards unavailable">{error}</Alert>}
      {loading && <p className="text-sm text-ink-500">Loading rewards…</p>}
      {wallet && (
        <>
          {wallet.suspended && <Alert tone="danger" title="Reward account suspended">This account cannot earn or redeem points until an administrator restores it.</Alert>}
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard label="Available points" value={number(wallet.availablePoints)} icon={<Wallet className="h-4 w-4" />} />
            <StatCard label="Pending points" value={number(wallet.pendingPoints)} icon={<Percent className="h-4 w-4" />} />
            <StatCard label="Lifetime earned" value={number(wallet.lifetimeEarnedPoints)} icon={<Trophy className="h-4 w-4" />} />
            <StatCard label="Redeemed points" value={number(wallet.redeemedPoints)} icon={<Gift className="h-4 w-4" />} />
          </div>

          <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
            <Card>
              <CardHeader><CardTitle>Points history</CardTitle></CardHeader>
              {wallet.transactions.length === 0 ? (
                <CardBody><EmptyState title="No reward activity" description="Completed purchases and promotions will appear here." /></CardBody>
              ) : (
                <Table>
                  <THead><TR><TH>Reference</TH><TH>Type</TH><TH className="text-right">Points</TH><TH>Balance</TH><TH>Date</TH></TR></THead>
                  <TBody>
                    {wallet.transactions.map((item) => (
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
              )}
            </Card>

            <div className="space-y-6">
              <Card>
                <CardHeader><CardTitle>Membership tier</CardTitle></CardHeader>
                <CardBody>
                  <div className="flex items-center gap-3"><span className="flex h-10 w-10 items-center justify-center rounded-full bg-gold-100 text-gold-700"><Star className="h-5 w-5" /></span><div><p className="font-semibold">{wallet.tier.name}</p><p className="text-sm text-ink-500">{number(wallet.tier.bonusPercent)}% earning bonus</p></div></div>
                </CardBody>
              </Card>
              <Card>
                <CardHeader><CardTitle>Available reward value</CardTitle></CardHeader>
                <CardBody><p className="text-2xl font-bold">{wallet.rewardValue} TZS</p><p className="mt-1 text-sm text-ink-500">Based on the active redemption rule.</p></CardBody>
              </Card>
              <Card>
                <CardHeader><CardTitle>Promotions</CardTitle></CardHeader>
                <CardBody>
                  {wallet.campaigns.length === 0 ? <p className="text-sm text-ink-500">No active promotions.</p> : wallet.campaigns.map((campaign) => (
                    <div key={campaign.name} className="border-b border-ink-100 py-2 last:border-0"><p className="font-medium">{campaign.name}</p>{campaign.description && <p className="text-sm text-ink-500">{campaign.description}</p>}</div>
                  ))}
                </CardBody>
              </Card>
            </div>
          </div>
        </>
      )}
    </div>
  )
}
