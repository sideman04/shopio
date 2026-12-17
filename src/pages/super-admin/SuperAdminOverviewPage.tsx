import { useEffect, useState } from 'react'
import { Activity, Database, DollarSign, Package, ShieldAlert, ShoppingBag, Users, Store } from 'lucide-react'
import { Card, CardBody, CardHeader, CardTitle, PageHeader, StatCard } from '@/components/ui'
import { errorMessage } from '@/services/apiClient'
import { fetchSuperAdminOverview, type SuperAdminOverview } from '@/services/superAdminService'
import { formatNumber } from '@/lib/utils'

export default function SuperAdminOverviewPage() {
  const [overview, setOverview] = useState<SuperAdminOverview | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    void fetchSuperAdminOverview().then(setOverview).catch((cause) => setError(errorMessage(cause)))
  }, [])

  return (
    <div className="space-y-6">
      <PageHeader
        title="Control center"
        description="Platform operations, security posture and live system health."
      />

      {error && (
        <div role="alert" className="rounded-card border border-danger-200 bg-danger-50 p-4 text-sm text-danger-800">
          {error}
        </div>
      )}

      <section className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4" aria-label="Platform summary">
        <StatCard label="Users" value={formatNumber(overview?.totalUsers ?? 0)} icon={<Users className="h-4 w-4" />} />
        <StatCard label="Sellers" value={formatNumber(overview?.totalSellers ?? 0)} icon={<Store className="h-4 w-4" />} />
        <StatCard label="Products" value={formatNumber(overview?.totalProducts ?? 0)} icon={<Package className="h-4 w-4" />} />
        <StatCard label="Orders" value={formatNumber(overview?.totalOrders ?? 0)} icon={<ShoppingBag className="h-4 w-4" />} />
        <StatCard label="Revenue" value={formatNumber(overview?.totalRevenue ?? 0)} icon={<DollarSign className="h-4 w-4" />} />
        <StatCard label="Active sessions" value={formatNumber(overview?.activeSessions ?? 0)} icon={<Activity className="h-4 w-4" />} />
        <StatCard label="Security alerts" value={formatNumber(overview?.securityAlerts24h ?? 0)} icon={<ShieldAlert className="h-4 w-4" />} hint="last 24 hours" />
        <StatCard label="System health" value={error ? 'Unavailable' : 'Live'} icon={<Database className="h-4 w-4" />} />
      </section>

      <div className="grid gap-6 xl:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>Recent system events</CardTitle></CardHeader>
          <CardBody>
            {overview?.recentEvents.length ? (
              <div className="divide-y divide-ink-100">
                {overview.recentEvents.slice(0, 8).map((event) => (
                  <div key={String(event.event_id)} className="py-3">
                    <p className="text-sm font-medium text-ink">{String(event.description)}</p>
                    <p className="mt-1 text-xs text-ink-500">{String(event.category)} · {String(event.severity)}</p>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-ink-500">No system events have been recorded yet.</p>
            )}
          </CardBody>
        </Card>

        <Card>
          <CardHeader><CardTitle>Recent audit activity</CardTitle></CardHeader>
          <CardBody>
            {overview?.recentAudit.length ? (
              <div className="divide-y divide-ink-100">
                {overview.recentAudit.slice(0, 8).map((event) => (
                  <div key={String(event.id)} className="py-3">
                    <p className="text-sm font-medium text-ink">{String(event.action)}</p>
                    <p className="mt-1 text-xs text-ink-500">{String(event.actor_name ?? 'System')} · {String(event.entity_type)}</p>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-ink-500">No audit activity has been recorded yet.</p>
            )}
          </CardBody>
        </Card>
      </div>
    </div>
  )
}
