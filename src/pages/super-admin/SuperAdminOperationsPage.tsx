import { useEffect, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { Database, Download, RefreshCw, ShieldCheck } from 'lucide-react'
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  CardTitle,
  EmptyState,
  Input,
  Modal,
  PageHeader,
  Pagination,
  Select,
  StatCard,
  Table,
  TBody,
  TD,
  TH,
  THead,
  TR,
} from '@/components/ui'
import { errorMessage } from '@/services/apiClient'
import { downloadDocument } from '@/services/documentService'
import { toast } from '@/context/uiStore'
import SuperAdminSecurityCenter from './SuperAdminSecurityCenter'
import {
  fetchSuperAdminDatabase,
  fetchSuperAdminLogs,
  fetchSuperAdminAudit,
  fetchSuperAdminAdministrators,
  updateSuperAdminAdministratorRoles,
  type DatabaseMonitoring,
  type SuperAdminAuditEvent,
  type SuperAdminAdministrator,
} from '@/services/superAdminService'
import { formatDate } from '@/lib/utils'

const PAGE_SIZE = 20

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
  const [audit, setAudit] = useState<SuperAdminAuditEvent[]>([])
  const [administrators, setAdministrators] = useState<SuperAdminAdministrator[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('all')
  const [severity, setSeverity] = useState('all')
  const [roleEditor, setRoleEditor] = useState<SuperAdminAdministrator | null>(null)
  const [roleSelection, setRoleSelection] = useState<string[]>([])
  const [savingRoles, setSavingRoles] = useState(false)
  const [creatingBackup, setCreatingBackup] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    setPage(1)
  }, [section, search, category, severity])

  async function load() {
    setLoading(true)
    setError(null)
    try {
      if (section === 'database') setDatabase(await fetchSuperAdminDatabase())
      if (section === 'logs') {
        const result = await fetchSuperAdminLogs({
          category: category === 'all' ? undefined : category,
          severity: severity === 'all' ? undefined : severity,
          page,
          per_page: PAGE_SIZE,
        })
        setLogs(result.items)
        setTotal(result.total)
      }
      if (section === 'audit') {
        const result = await fetchSuperAdminAudit({ q: search || undefined, page, per_page: PAGE_SIZE })
        setAudit(result.items)
        setTotal(result.total)
      }
      if (section === 'administrators') {
        const result = await fetchSuperAdminAdministrators({ q: search || undefined, page, per_page: PAGE_SIZE })
        setAdministrators(result.items)
        setTotal(result.total)
      }
    } catch (cause) {
      setError(errorMessage(cause))
    } finally {
      setLoading(false)
    }
  }

  async function downloadDatabaseBackup() {
    setCreatingBackup(true)
    try {
      await downloadDocument('/super-admin/database/backup', 'shopio-database-backup.sql')
      toast.success('Backup downloaded', 'The database backup was generated and downloaded.')
      await load()
    } catch (cause) {
      toast.error('Backup failed', errorMessage(cause))
    } finally {
      setCreatingBackup(false)
    }
  }

  useEffect(() => {
    void load()
  }, [section, page, search, category, severity])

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
        description="Protected operational telemetry and security response controls; privileged actions are authorized and audited by the backend."
        actions={(
          <div className="flex flex-wrap gap-2">
            {section === 'database' && (
              <Button onClick={() => void downloadDatabaseBackup()} loading={creatingBackup}>
                <Download className="h-4 w-4" />Download backup
              </Button>
            )}
            <Button variant="outline" onClick={() => void load()} loading={loading}>
              <RefreshCw className="h-4 w-4" />Refresh
            </Button>
          </div>
        )}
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

      {section === 'logs' && (
        <Card>
          <CardHeader><CardTitle>Recent system events</CardTitle></CardHeader>
          <div className="flex flex-wrap gap-3 border-b border-ink-100 p-4">
            <Select
              aria-label="Log category"
              value={category}
              onChange={(event) => setCategory(event.target.value)}
              options={[
                { label: 'All categories', value: 'all' },
                { label: 'Security', value: 'security' },
                { label: 'Authentication', value: 'auth' },
                { label: 'Admin', value: 'admin' },
                { label: 'Payments', value: 'payment' },
                { label: 'Products', value: 'product' },
              ]}
              className="w-44"
            />
            <Select
              aria-label="Log severity"
              value={severity}
              onChange={(event) => setSeverity(event.target.value)}
              options={[
                { label: 'All severities', value: 'all' },
                { label: 'Info', value: 'INFO' },
                { label: 'Warning', value: 'WARNING' },
                { label: 'Error', value: 'ERROR' },
                { label: 'Critical', value: 'CRITICAL' },
              ]}
              className="w-44"
            />
          </div>
          {logs.length ? (
            <Table>
              <THead><TR><TH>Time</TH><TH>Category</TH><TH>Severity</TH><TH>Event</TH><TH>Actor</TH><TH>IP</TH></TR></THead>
              <TBody>{logs.map((event) => (
                <TR key={String(event.eventId ?? event.id)}>
                  <TD className="whitespace-nowrap">{formatDate(String(event.timestamp ?? event.created_at ?? ''))}</TD>
                  <TD>{String(event.category ?? '—')}</TD>
                  <TD><Badge tone={event.severity === 'CRITICAL' || event.severity === 'ERROR' ? 'danger' : event.severity === 'WARNING' ? 'warning' : 'neutral'}>{String(event.severity ?? 'INFO')}</Badge></TD>
                  <TD className="max-w-md">{String(event.description ?? 'System event')}</TD>
                  <TD>{String(event.actorName ?? event.actorName ?? 'System')}</TD>
                  <TD className="whitespace-nowrap">{String(event.ipAddress ?? '—')}</TD>
                </TR>
              ))}</TBody>
            </Table>
          ) : <div className="p-6"><EmptyState size="sm" title="No system events have been recorded yet." /></div>}
          {total > PAGE_SIZE && <div className="p-4"><Pagination page={page} totalPages={Math.ceil(total / PAGE_SIZE)} onPageChange={setPage} totalItems={total} pageSize={PAGE_SIZE} /></div>}
        </Card>
      )}

      {section === 'security' && <SuperAdminSecurityCenter />}

      {section === 'audit' && (
        <Card>
          <CardHeader><CardTitle>Audit trail</CardTitle></CardHeader>
          <div className="border-b border-ink-100 p-4">
            <Input label="Search audit activity" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Action, entity or actor" />
          </div>
          {audit.length ? (
            <Table>
              <THead><TR><TH>Time</TH><TH>Actor</TH><TH>Action</TH><TH>Entity</TH><TH>IP address</TH></TR></THead>
              <TBody>{audit.map((event) => (
                <TR key={event.id}>
                  <TD className="whitespace-nowrap">{formatDate(event.timestamp)}</TD>
                  <TD>{event.actorName ?? event.actorEmail ?? 'System'}</TD>
                  <TD className="font-medium text-ink">{event.action}</TD>
                  <TD>{event.entityType}{event.entityId != null ? ` #${event.entityId}` : ''}</TD>
                  <TD className="whitespace-nowrap">{event.ipAddress ?? '—'}</TD>
                </TR>
              ))}</TBody>
            </Table>
          ) : <div className="p-6"><EmptyState size="sm" title="No audit activity has been recorded yet." /></div>}
          {total > PAGE_SIZE && <div className="p-4"><Pagination page={page} totalPages={Math.ceil(total / PAGE_SIZE)} onPageChange={setPage} totalItems={total} pageSize={PAGE_SIZE} /></div>}
        </Card>
      )}

      {section === 'administrators' && (
        <Card>
          <CardHeader><CardTitle>Administrators</CardTitle></CardHeader>
          <div className="border-b border-ink-100 p-4">
            <Input label="Search administrators" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Name or email" />
          </div>
          {administrators.length ? (
            <Table>
              <THead><TR><TH>Administrator</TH><TH>Status</TH><TH>Roles</TH><TH>Last login</TH><TH className="text-right">Actions</TH></TR></THead>
              <TBody>{administrators.map((administrator) => (
                <TR key={administrator.id}>
                  <TD><p className="font-medium text-ink">{administrator.fullName}</p><p className="text-xs text-ink-500">{administrator.email}</p></TD>
                  <TD><Badge tone={administrator.status === 'active' ? 'success' : 'neutral'}>{administrator.status}</Badge></TD>
                  <TD>{administrator.roles.join(', ')}</TD>
                  <TD className="whitespace-nowrap">{administrator.lastLoginAt ? formatDate(administrator.lastLoginAt) : 'Never'}</TD>
                  <TD className="text-right"><Button size="sm" variant="outline" onClick={() => { setRoleEditor(administrator); setRoleSelection(administrator.roles) }}>Manage roles</Button></TD>
                </TR>
              ))}</TBody>
            </Table>
          ) : <div className="p-6"><EmptyState size="sm" title="No administrators found." /></div>}
          {total > PAGE_SIZE && <div className="p-4"><Pagination page={page} totalPages={Math.ceil(total / PAGE_SIZE)} onPageChange={setPage} totalItems={total} pageSize={PAGE_SIZE} /></div>}
          <Modal open={roleEditor !== null} onClose={() => setRoleEditor(null)} title="Manage administrator roles">
            <div className="space-y-3">
              {['customer', 'seller', 'admin', 'super_admin'].map((role) => (
                <label key={role} className="flex items-center gap-3 rounded-card border border-ink-100 px-3 py-3 text-sm">
                  <input type="checkbox" checked={roleSelection.includes(role)} onChange={(event) => setRoleSelection((current) => event.target.checked ? [...current, role] : current.filter((item) => item !== role))} />
                  {role}
                </label>
              ))}
              <div className="flex justify-end gap-2">
                <Button variant="outline" onClick={() => setRoleEditor(null)}>Cancel</Button>
                <Button loading={savingRoles} onClick={async () => {
                  if (!roleEditor) return
                  setSavingRoles(true)
                  try {
                    await updateSuperAdminAdministratorRoles(roleEditor.id, roleSelection)
                    toast.success('Roles updated', `${roleEditor.fullName}'s roles were updated.`)
                    setRoleEditor(null)
                    await load()
                  } catch (cause) {
                    toast.error('Roles not updated', errorMessage(cause))
                  } finally {
                    setSavingRoles(false)
                  }
                }}>Save roles</Button>
              </div>
            </div>
          </Modal>
        </Card>
      )}
    </div>
  )
}
