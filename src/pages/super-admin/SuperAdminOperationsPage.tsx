import { useEffect, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { Database, RefreshCw, ShieldCheck } from 'lucide-react'
import { Button, Card, CardBody, CardHeader, CardTitle, PageHeader, StatCard } from '@/components/ui'
import { errorMessage } from '@/services/apiClient'
import {
  fetchSuperAdminDatabase,
  fetchSuperAdminLogs,
  type DatabaseMonitoring,
} from '@/services/superAdminService'

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  const units = ['KB', 'MB', 'GB', 'TB']
  let value = bytes / 1024
  let unit = units[0]
  for (let index = 1; value >= 1024 && index < units.length; index += 1) {
    value /= 1024
    unit = units[index]
  }
  return `${value.toFixed(1)} ${unit}`
}

export default function SuperAdminOperationsPage() {
  const location = useLocation()
  const section = location.pathname.split('/').filter(Boolean).at(-1) ?? 'overview'
  const [database, setDatabase] = useState<DatabaseMonitoring | null>(null)
  const [logs, setLogs] = useState<Array<Record<string, unknown>>>([])
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  async function load() {
    setLoading(true)
    setError(null)
    try {
      if (section === 'database') setDatabase(await fetchSuperAdminDatabase())
      if (section === 'logs' || section === 'security') {
        setLogs(await fetchSuperAdminLogs({ page: 1, per_page: 50 }))
      }
    } catch (cause) {
      setError(errorMessage(cause))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void load()
  }, [section])

  const title = section === 'database'
    ? 'Database monitoring'
    : section === 'logs'
      ? 'System logs'
      : section === 'security'
        ? 'Security center'
        : section === 'audit'
          ? 'Audit trail'
          : 'Administrators'

  return (
    <div className="space-y-6">
      <PageHeader
        title={title}
        description="Read-only operational information; all privileged actions are authorized by the backend."
        actions={<Button variant="outline" onClick={() => void load()} loading={loading}><RefreshCw className="h-4 w-4" />Refresh</Button>}
      />
      {error && <div role="alert" className="rounded-card border border-danger-200 bg-danger-50 p-4 text-sm text-danger-800">{error}</div>}

      {section === 'database' && database && (
        <>
          <section className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
            <StatCard label="Connection" value={database.connectionHealthy ? 'Healthy' : 'Unavailable'} icon={<Database className="h-4 w-4" />} />
            <StatCard label="Database size" value={formatBytes(database.databaseSizeBytes)} icon={<Database className="h-4 w-4" />} />
            <StatCard label="Tables" value={String(database.tableCount)} icon={<Database className="h-4 w-4" />} />
            <StatCard label="Backup status" value={database.backupStatus} icon={<ShieldCheck className="h-4 w-4" />} />
          </section>
          <Card>
            <CardHeader><CardTitle>Table statistics</CardTitle></CardHeader>
            <CardBody>
              {database.tables.length ? (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead><tr className="border-b border-ink-100 text-ink-500"><th className="py-3">Table</th><th>Estimated rows</th><th>Size</th></tr></thead>
                    <tbody>{database.tables.map((table) => (
                      <tr key={table.name} className="border-b border-ink-100"><td className="py-3 font-medium">{table.name}</td><td>{table.estimatedRows.toLocaleString()}</td><td>{formatBytes(table.sizeBytes)}</td></tr>
                    ))}</tbody>
                  </table>
                </div>
              ) : <p className="text-sm text-ink-500">Table statistics are unavailable.</p>}
            </CardBody>
          </Card>
        </>
      )}

      {(section === 'logs' || section === 'security') && (
        <Card>
          <CardHeader><CardTitle>{section === 'logs' ? 'Recent system events' : 'Security events'}</CardTitle></CardHeader>
          <CardBody>
            {logs.length ? (
              <div className="divide-y divide-ink-100">
                {logs.map((event) => (
                  <div key={String(event.eventId ?? event.id)} className="py-3">
                    <p className="text-sm font-medium text-ink">{String(event.description ?? event.action ?? 'Security event')}</p>
                    <p className="mt-1 text-xs text-ink-500">{String(event.category ?? 'security')} · {String(event.severity ?? 'INFO')} · {String(event.timestamp ?? event.created_at ?? '')}</p>
                  </div>
                ))}
              </div>
            ) : <p className="text-sm text-ink-500">No events have been recorded yet.</p>}
          </CardBody>
        </Card>
      )}

      {(section === 'audit' || section === 'administrators') && (
        <Card>
          <CardHeader><CardTitle>{title}</CardTitle></CardHeader>
          <CardBody>
            <p className="text-sm text-ink-500">
              This module is available through its protected Super Admin API. Use the platform API for full filtered data while the dedicated UI is completed.
            </p>
          </CardBody>
        </Card>
      )}
    </div>
  )
}
