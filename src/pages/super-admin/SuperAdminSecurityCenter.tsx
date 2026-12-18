import { useCallback, useEffect, useState } from 'react'
import {
  Badge,
  Button,
  Card,
  CardHeader,
  CardTitle,
  EmptyState,
  Input,
  Modal,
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
import { toast } from '@/context/uiStore'
import { formatDate } from '@/lib/utils'
import {
  createSecurityIpRule,
  deleteSecurityIpRule,
  fetchSecurityEvent,
  fetchSecurityEvents,
  fetchSecurityIpRules,
  fetchSecurityOverview,
  fetchSecurityRouteCoverage,
  fetchSecuritySettings,
  updateSecuritySettings,
  type SecurityEvent,
  type SecurityIpRule,
  type SecurityOverview,
  type SecurityRouteCoverage,
  type SecuritySettings,
} from '@/services/superAdminService'

const PAGE_SIZE = 20
const tabs = ['Overview', 'Events', 'IP protection', 'API coverage', 'Configuration'] as const
type Tab = (typeof tabs)[number]

function severityTone(severity: string): 'danger' | 'warning' | 'success' | 'neutral' {
  if (severity === 'CRITICAL' || severity === 'HIGH') return 'danger'
  if (severity === 'MEDIUM') return 'warning'
  if (severity === 'INFO') return 'success'
  return 'neutral'
}

function actionTone(action: string): 'danger' | 'warning' | 'success' | 'neutral' {
  if (action === 'BLOCKED' || action === 'AUTO_BLOCKED') return 'danger'
  if (action === 'RATE_LIMITED') return 'warning'
  return 'neutral'
}

export default function SuperAdminSecurityCenter() {
  const [tab, setTab] = useState<Tab>('Overview')
  const [overview, setOverview] = useState<SecurityOverview | null>(null)
  const [events, setEvents] = useState<SecurityEvent[]>([])
  const [eventTotal, setEventTotal] = useState(0)
  const [selectedEvent, setSelectedEvent] = useState<(SecurityEvent & {
    relatedEvents: Array<Record<string, unknown>>
    recentAccountEvents: Array<Record<string, unknown>>
    recentSessions: Array<Record<string, unknown>>
  }) | null>(null)
  const [rules, setRules] = useState<SecurityIpRule[]>([])
  const [coverage, setCoverage] = useState<SecurityRouteCoverage[]>([])
  const [settings, setSettings] = useState<SecuritySettings | null>(null)
  const [search, setSearch] = useState('')
  const [severity, setSeverity] = useState('all')
  const [action, setAction] = useState('all')
  const [page, setPage] = useState(1)
  const [ip, setIp] = useState('')
  const [ruleType, setRuleType] = useState<'BLOCK' | 'ALLOWLIST'>('BLOCK')
  const [reason, setReason] = useState('')
  const [durationMinutes, setDurationMinutes] = useState('60')
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const refresh = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      if (tab === 'Overview') {
        setOverview(await fetchSecurityOverview())
      } else if (tab === 'Events') {
        const result = await fetchSecurityEvents({
          q: search || undefined,
          severity: severity === 'all' ? undefined : severity,
          action: action === 'all' ? undefined : action,
          page,
          per_page: PAGE_SIZE,
        })
        setEvents(result.items)
        setEventTotal(result.total)
      } else if (tab === 'IP protection') {
        setRules(await fetchSecurityIpRules())
      } else if (tab === 'API coverage') {
        setCoverage(await fetchSecurityRouteCoverage())
      } else {
        setSettings(await fetchSecuritySettings())
      }
    } catch (cause) {
      setError(errorMessage(cause))
    } finally {
      setLoading(false)
    }
  }, [action, page, search, severity, tab])

  useEffect(() => {
    void refresh()
  }, [refresh])

  useEffect(() => {
    if (tab !== 'Overview' && tab !== 'Events') return
    const timer = window.setInterval(() => void refresh(), 30_000)
    return () => window.clearInterval(timer)
  }, [refresh, tab])

  useEffect(() => {
    setPage(1)
  }, [search, severity, action])

  async function addRule(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSaving(true)
    try {
      await createSecurityIpRule({
        ip,
        type: ruleType,
        reason,
        duration_minutes: durationMinutes ? Number(durationMinutes) : null,
      })
      toast.success('IP rule added', `${ip} was added to ${ruleType === 'BLOCK' ? 'the block list' : 'the allowlist'}.`)
      setIp('')
      setReason('')
      await refresh()
    } catch (cause) {
      toast.error('IP rule not added', errorMessage(cause))
    } finally {
      setSaving(false)
    }
  }

  async function removeRule(rule: SecurityIpRule) {
    setSaving(true)
    try {
      await deleteSecurityIpRule(rule.id)
      toast.success('IP rule removed', `The ${rule.rule_type.toLowerCase()} rule for ${rule.ip_address} was removed.`)
      await refresh()
    } catch (cause) {
      toast.error('IP rule not removed', errorMessage(cause))
    } finally {
      setSaving(false)
    }
  }

  async function openEvent(event: SecurityEvent) {
    try {
      setSelectedEvent(await fetchSecurityEvent(event.id))
    } catch (cause) {
      toast.error('Event details unavailable', errorMessage(cause))
    }
  }

  async function saveSettings(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!settings) return
    setSaving(true)
    try {
      setSettings(await updateSecuritySettings(settings))
      toast.success('Security settings saved', 'The monitoring configuration has been updated.')
    } catch (cause) {
      toast.error('Settings not saved', errorMessage(cause))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2" role="tablist" aria-label="Security center sections">
          {tabs.map((name) => (
            <button
              key={name}
              type="button"
              role="tab"
              aria-selected={tab === name}
              onClick={() => setTab(name)}
              className={`rounded-full px-4 py-2 text-sm font-medium transition ${
                tab === name ? 'bg-ink text-white' : 'bg-white text-ink-600 hover:bg-ink-50'
              }`}
            >
              {name}
            </button>
          ))}
        </div>
        <Button variant="outline" onClick={() => void refresh()} loading={loading}>Refresh</Button>
      </div>

      {error && <div role="alert" className="rounded-card border border-danger-200 bg-danger-50 p-4 text-sm text-danger-800">{error}</div>}

      {tab === 'Overview' && overview && (
        <>
          <section className="grid grid-cols-2 gap-3 xl:grid-cols-5">
            <StatCard label="Requests (24h)" value={overview.requests24h.toLocaleString()} />
            <StatCard label="Security events (24h)" value={overview.events24h.toLocaleString()} />
            <StatCard label="High severity (24h)" value={overview.highSeverity24h.toLocaleString()} />
            <StatCard label="Blocked requests (24h)" value={overview.blockedRequests24h.toLocaleString()} />
            <StatCard label="Active blocked IPs" value={overview.activeBlockedIps.toLocaleString()} />
          </section>
          <div className="grid gap-5 xl:grid-cols-2">
            <Card>
              <CardHeader><CardTitle>Event trend · 7 days</CardTitle></CardHeader>
              <div className="space-y-3 p-4">
                {overview.eventsByDay.length ? overview.eventsByDay.map((day) => {
                  const max = Math.max(1, ...overview.eventsByDay.map((item) => Number(item.events)))
                  return (
                    <div key={day.date} className="grid grid-cols-[7rem_1fr_3rem] items-center gap-3 text-sm">
                      <span className="text-ink-500">{day.date}</span>
                      <div className="h-2 overflow-hidden rounded-full bg-ink-100">
                        <div className="h-full rounded-full bg-gold-500" style={{ width: `${Math.max(3, (Number(day.events) / max) * 100)}%` }} />
                      </div>
                      <span className="text-right font-medium">{Number(day.events)}</span>
                    </div>
                  )
                }) : <EmptyState size="sm" title="No security events have been recorded." />}
              </div>
            </Card>
            <Card>
              <CardHeader><CardTitle>Recent threat sources</CardTitle></CardHeader>
              {overview.topSources.length ? (
                <Table>
                  <THead><TR><TH>Source IP</TH><TH>Events</TH><TH>Last seen</TH></TR></THead>
                  <TBody>{overview.topSources.map((source) => (
                    <TR key={source.ip_address}>
                      <TD className="font-mono">{source.ip_address}</TD>
                      <TD>{Number(source.count)}</TD>
                      <TD className="whitespace-nowrap">{formatDate(source.last_seen)}</TD>
                    </TR>
                  ))}</TBody>
                </Table>
              ) : <div className="p-5"><EmptyState size="sm" title="No recent threat sources." /></div>}
            </Card>
            <Card>
              <CardHeader><CardTitle>Most common signal categories · 24h</CardTitle></CardHeader>
              {overview.topCategories.length ? (
                <Table>
                  <THead><TR><TH>Category</TH><TH>Events</TH></TR></THead>
                  <TBody>{overview.topCategories.map((item) => (
                    <TR key={item.category}><TD>{item.category.replace(/_/g, ' ')}</TD><TD>{Number(item.count)}</TD></TR>
                  ))}</TBody>
                </Table>
              ) : <div className="p-5"><EmptyState size="sm" title="No event categories to report." /></div>}
            </Card>
          </div>
          <p className="text-xs text-ink-500">
            Detection rules produce investigation signals, not proof of compromise. Automatic IP blocking is off unless explicitly enabled.
            Overview and event data refresh every 30 seconds while this section is open.
          </p>
        </>
      )}

      {tab === 'Events' && (
        <Card>
          <CardHeader><CardTitle>Security event stream</CardTitle></CardHeader>
          <div className="grid gap-3 border-b border-ink-100 p-4 md:grid-cols-[1fr_12rem_12rem]">
            <Input aria-label="Search events" label="Search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="IP, endpoint, rule or request ID" />
            <Select
              aria-label="Filter by severity"
              label="Severity"
              value={severity}
              onChange={(event) => setSeverity(event.target.value)}
              options={[
                { label: 'All severities', value: 'all' },
                { label: 'Critical', value: 'CRITICAL' },
                { label: 'High', value: 'HIGH' },
                { label: 'Medium', value: 'MEDIUM' },
                { label: 'Low', value: 'LOW' },
              ]}
            />
            <Select
              aria-label="Filter by action"
              label="Action"
              value={action}
              onChange={(event) => setAction(event.target.value)}
              options={[
                { label: 'All actions', value: 'all' },
                { label: 'Allowed', value: 'ALLOWED' },
                { label: 'Blocked', value: 'BLOCKED' },
                { label: 'Auto-blocked', value: 'AUTO_BLOCKED' },
                { label: 'Rate limited', value: 'RATE_LIMITED' },
              ]}
            />
          </div>
          {events.length ? (
            <Table>
              <THead><TR><TH>Time</TH><TH>Signal</TH><TH>Severity</TH><TH>Confidence</TH><TH>Action</TH><TH>Source</TH><TH>Request</TH></TR></THead>
              <TBody>{events.map((event) => (
                <TR key={event.id}>
                  <TD className="whitespace-nowrap">{formatDate(event.timestamp)}</TD>
                  <TD>
                    <button type="button" className="text-left font-medium text-ink underline-offset-2 hover:underline" onClick={() => void openEvent(event)}>
                      <span className="block">{event.ruleCode.replace(/_/g, ' ')}</span>
                      <span className="block max-w-xs truncate text-xs text-ink-500">{event.method} {event.endpoint}</span>
                    </button>
                  </TD>
                  <TD><Badge tone={severityTone(event.severity)}>{event.severity}</Badge></TD>
                  <TD>{event.confidence}%</TD>
                  <TD><Badge tone={actionTone(event.action)}>{event.action.replace(/_/g, ' ')}</Badge></TD>
                  <TD className="font-mono">{event.ipAddress ?? '—'}</TD>
                  <TD className="font-mono text-xs">{event.requestId ?? '—'}</TD>
                </TR>
              ))}</TBody>
            </Table>
          ) : <div className="p-6"><EmptyState size="sm" title="No matching security events." /></div>}
          {eventTotal > PAGE_SIZE && (
            <div className="p-4">
              <Pagination page={page} totalPages={Math.ceil(eventTotal / PAGE_SIZE)} onPageChange={setPage} totalItems={eventTotal} pageSize={PAGE_SIZE} />
            </div>
          )}
        </Card>
      )}

      {tab === 'IP protection' && (
        <div className="space-y-5">
          <Card>
            <CardHeader><CardTitle>Add IP protection rule</CardTitle></CardHeader>
            <form className="grid gap-3 p-4 md:grid-cols-2 xl:grid-cols-5" onSubmit={(event) => void addRule(event)}>
              <Input label="IPv4 or IPv6 address" required value={ip} onChange={(event) => setIp(event.target.value)} placeholder="203.0.113.10" />
              <Select
                label="Rule"
                value={ruleType}
                onChange={(event) => setRuleType(event.target.value as 'BLOCK' | 'ALLOWLIST')}
                options={[{ label: 'Block', value: 'BLOCK' }, { label: 'Allowlist', value: 'ALLOWLIST' }]}
              />
              <Input label="Duration (minutes)" type="number" min={1} max={525600} required value={durationMinutes} onChange={(event) => setDurationMinutes(event.target.value)} hint="Up to 365 days" />
              <Input label="Reason" required minLength={3} maxLength={500} value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Incident or operational reason" />
              <div className="flex items-end"><Button type="submit" loading={saving}>Add rule</Button></div>
            </form>
            <p className="px-4 pb-4 text-xs text-ink-500">
              Address rules use the trusted-proxy-aware client IP. Allowlisting and blocking the same address at once is not permitted.
              Blocking your current network may lock you out; keep a separate Super Admin session available.
            </p>
          </Card>
          <Card>
            <CardHeader><CardTitle>Current and expired rules</CardTitle></CardHeader>
            {rules.length ? (
              <Table>
                <THead><TR><TH>Address</TH><TH>Rule</TH><TH>Reason</TH><TH>Status</TH><TH>Expires</TH><TH /></TR></THead>
                <TBody>{rules.map((rule) => (
                  <TR key={rule.id}>
                    <TD className="font-mono">{rule.ip_address}</TD>
                    <TD><Badge tone={rule.rule_type === 'BLOCK' ? 'danger' : 'success'}>{rule.rule_type}</Badge></TD>
                    <TD className="max-w-sm">{rule.reason}</TD>
                    <TD>{Boolean(Number(rule.active)) ? 'Active' : 'Expired'}</TD>
                    <TD className="whitespace-nowrap">{rule.expires_at ? formatDate(rule.expires_at) : 'Never'}</TD>
                    <TD className="text-right"><Button variant="outline" size="sm" loading={saving} onClick={() => void removeRule(rule)}>Remove</Button></TD>
                  </TR>
                ))}</TBody>
              </Table>
            ) : <div className="p-6"><EmptyState size="sm" title="No IP protection rules have been added." /></div>}
          </Card>
        </div>
      )}

      {tab === 'API coverage' && (
        <Card>
          <CardHeader><CardTitle>Registered API route coverage</CardTitle></CardHeader>
          <p className="px-4 pb-4 text-sm text-ink-500">
            The global monitor wraps all API routes, including not-found and method-not-allowed responses. Event counts below are security signals, not total traffic.
          </p>
          {coverage.length ? (
            <Table>
              <THead><TR><TH>Method</TH><TH>Endpoint</TH><TH>Authentication</TH><TH>Middleware</TH><TH>Requests · 7d</TH><TH>Errors</TH><TH>Signals</TH><TH>Last request</TH></TR></THead>
              <TBody>{coverage.map((route) => (
                <TR key={`${route.method}:${route.path}`}>
                  <TD><Badge tone="neutral">{route.method}</Badge></TD>
                  <TD className="font-mono text-xs">{route.path}</TD>
                  <TD>{route.authRequired ? 'Required' : 'Public / optional'}</TD>
                  <TD className="max-w-sm text-xs">{route.middleware.join(', ') || '—'}</TD>
                  <TD>{route.requests7d.toLocaleString()}</TD>
                  <TD>{route.errors7d.toLocaleString()}</TD>
                  <TD>{route.securityEvents7d}</TD>
                  <TD className="whitespace-nowrap">{route.lastRequest ? formatDate(route.lastRequest) : '—'}</TD>
                </TR>
              ))}</TBody>
            </Table>
          ) : <div className="p-6"><EmptyState size="sm" title="No routes are registered." /></div>}
        </Card>
      )}

      {tab === 'Configuration' && settings && (
        <Card>
          <CardHeader><CardTitle>Monitoring and response settings</CardTitle></CardHeader>
          <form className="space-y-5 p-5" onSubmit={(event) => void saveSettings(event)}>
            <label className="flex items-start gap-3 text-sm">
              <input type="checkbox" checked={settings.monitoring_enabled} onChange={(event) => setSettings({ ...settings, monitoring_enabled: event.target.checked })} />
              <span><span className="block font-medium">Enable security telemetry</span><span className="text-ink-500">Collect matched indicators and selected security-relevant response statuses.</span></span>
            </label>
            <label className="flex items-start gap-3 text-sm">
              <input type="checkbox" checked={settings.automatic_blocking_enabled} onChange={(event) => setSettings({ ...settings, automatic_blocking_enabled: event.target.checked })} />
              <span><span className="block font-medium">Enable automatic IP blocking</span><span className="text-ink-500">Disabled by default. Repeated high-confidence signals can block an address temporarily.</span></span>
            </label>
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              <Input label="Event threshold" type="number" min={3} max={100} value={settings.automatic_block_threshold} onChange={(event) => setSettings({ ...settings, automatic_block_threshold: Number(event.target.value) })} />
              <Input label="Detection window (minutes)" type="number" min={1} max={1440} value={settings.automatic_block_window_minutes} onChange={(event) => setSettings({ ...settings, automatic_block_window_minutes: Number(event.target.value) })} />
              <Input label="Block duration (minutes)" type="number" min={1} max={43200} value={settings.automatic_block_duration_minutes} onChange={(event) => setSettings({ ...settings, automatic_block_duration_minutes: Number(event.target.value) })} />
              <Input label="Minimum confidence" type="number" min={50} max={100} value={settings.automatic_block_confidence_threshold} onChange={(event) => setSettings({ ...settings, automatic_block_confidence_threshold: Number(event.target.value) })} />
              <Input label="Event retention (days)" type="number" min={7} max={3650} value={settings.event_retention_days} onChange={(event) => setSettings({ ...settings, event_retention_days: Number(event.target.value) })} />
            </div>
            <div className="flex justify-end"><Button type="submit" loading={saving}>Save configuration</Button></div>
          </form>
        </Card>
      )}

      <Modal open={selectedEvent !== null} onClose={() => setSelectedEvent(null)} title="Security event investigation">
        {selectedEvent && (
          <div className="max-h-[70vh] space-y-4 overflow-y-auto text-sm">
            <div className="grid grid-cols-2 gap-3">
              <p><span className="text-ink-500">Rule</span><br />{selectedEvent.ruleCode}</p>
              <p><span className="text-ink-500">Confidence</span><br />{selectedEvent.confidence}%</p>
              <p><span className="text-ink-500">Source</span><br /><span className="font-mono">{selectedEvent.ipAddress ?? '—'}</span></p>
              <p><span className="text-ink-500">Status</span><br />{selectedEvent.responseStatus} · {selectedEvent.action}</p>
              <p className="col-span-2"><span className="text-ink-500">Request</span><br /><span className="font-mono">{selectedEvent.method} {selectedEvent.endpoint}</span></p>
              <p className="col-span-2"><span className="text-ink-500">Account</span><br />{selectedEvent.actorName ?? 'Unauthenticated'}{selectedEvent.actorUserId ? ` · user ${selectedEvent.actorUserId}` : ''}</p>
              <p className="col-span-2"><span className="text-ink-500">User-Agent</span><br />{selectedEvent.userAgent ?? '—'}</p>
              <p className="col-span-2"><span className="text-ink-500">Observed query keys (values are not retained)</span><br />{selectedEvent.queryKeys.join(', ') || '—'}</p>
            </div>
            <div>
              <h3 className="mb-2 font-semibold">Detection details</h3>
              <pre className="overflow-x-auto rounded-lg bg-ink-50 p-3 text-xs">{JSON.stringify(selectedEvent.details, null, 2)}</pre>
            </div>
            <div>
              <h3 className="mb-2 font-semibold">Recent activity for this account</h3>
              {selectedEvent.recentAccountEvents.length ? (
                <ul className="space-y-2">{selectedEvent.recentAccountEvents.map((item) => (
                  <li key={String(item.id)}>{String(item.rule_code)} · {String(item.endpoint)} · {formatDate(String(item.created_at))}</li>
                ))}</ul>
              ) : <p className="text-ink-500">No other security events are associated with this account.</p>}
            </div>
            <div>
              <h3 className="mb-2 font-semibold">Related activity from this IP</h3>
              {selectedEvent.relatedEvents.length ? (
                <ul className="space-y-2">{selectedEvent.relatedEvents.map((item) => (
                  <li key={String(item.id)}>{String(item.rule_code)} · {String(item.endpoint)} · {formatDate(String(item.created_at))}</li>
                ))}</ul>
              ) : <p className="text-ink-500">No related events in the last seven days.</p>}
            </div>
            {selectedEvent.actorUserId !== null && (
              <div>
                <h3 className="mb-2 font-semibold">Recent account sessions</h3>
                {selectedEvent.recentSessions.length ? (
                  <ul className="space-y-2">{selectedEvent.recentSessions.map((session) => (
                    <li key={String(session.id)}>
                      <span className="font-mono">{String(session.ip_address ?? 'Unknown IP')}</span>
                      {' · '}{session.revoked_at ? 'Revoked' : 'Not revoked'}
                      {' · '}{formatDate(String(session.last_used_at ?? session.created_at))}
                    </li>
                  ))}</ul>
                ) : <p className="text-ink-500">No session records found for this account.</p>}
              </div>
            )}
            <p className="text-xs text-ink-500">Payload and query values are intentionally not stored to reduce exposure of credentials and personal data.</p>
          </div>
        )}
      </Modal>
    </div>
  )
}
