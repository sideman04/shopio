import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Bell, Megaphone, RefreshCw, Send, Settings2 } from 'lucide-react'
import { Badge, Button, Card, CardBody, CardHeader, CardTitle, Input, PageHeader, Select, Textarea } from '@/components/ui'
import { adminService } from '@/services'
import type {
  NotificationCampaign,
  NotificationCampaignAudience,
  NotificationCategory,
  NotificationProcessingLog,
} from '@/services/adminService'
import { errorMessage } from '@/services/apiClient'
import type { User } from '@/types'

const AUDIENCE_OPTIONS = [
  { label: 'All buyers and sellers', value: 'all' },
  { label: 'Buyers / customers only', value: 'customers' },
  { label: 'Sellers only', value: 'sellers' },
  { label: 'Administrators only', value: 'admins' },
  { label: 'Selected users', value: 'selected' },
]

function formatTime(value: string | null): string {
  if (!value) return '—'
  const parsed = new Date(value.replace(' ', 'T') + (value.endsWith('Z') ? '' : 'Z'))
  return Number.isNaN(parsed.getTime()) ? value : parsed.toLocaleString()
}

function tone(status: NotificationCampaign['status']): 'neutral' | 'info' | 'success' | 'warning' | 'danger' {
  if (status === 'published') return 'success'
  if (status === 'publishing') return 'info'
  if (status === 'scheduled') return 'warning'
  if (status === 'failed') return 'danger'
  return 'neutral'
}

export default function AdminNotificationManagementPage() {
  const [campaigns, setCampaigns] = useState<NotificationCampaign[]>([])
  const [categories, setCategories] = useState<NotificationCategory[]>([])
  const [logs, setLogs] = useState<NotificationProcessingLog[]>([])
  const [users, setUsers] = useState<User[]>([])
  const [statistics, setStatistics] = useState<Record<string, number>>({})
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [feedback, setFeedback] = useState<string | null>(null)
  const [title, setTitle] = useState('')
  const [message, setMessage] = useState('')
  const [targetUrl, setTargetUrl] = useState('')
  const [audience, setAudience] = useState<NotificationCampaignAudience>('all')
  const [selectedIds, setSelectedIds] = useState<number[]>([])
  const [userSearch, setUserSearch] = useState('')
  const [scheduleAt, setScheduleAt] = useState('')
  const [estimatedRecipients, setEstimatedRecipients] = useState<number | null>(null)
  const [estimateError, setEstimateError] = useState<string | null>(null)
  const [savingCategory, setSavingCategory] = useState<string | null>(null)
  const requestKey = useRef(crypto.randomUUID())
  const estimateSequence = useRef(0)

  const refresh = useCallback(async () => {
    try {
      const [nextCampaigns, nextStats, nextCategories, nextLogs, nextUsers] = await Promise.all([
        adminService.fetchNotificationCampaigns(),
        adminService.fetchNotificationCampaignStatistics(),
        adminService.fetchNotificationCategories(),
        adminService.fetchNotificationProcessingLogs(),
        adminService.fetchUsers({ page: 1, pageSize: 100 }),
      ])
      setCampaigns(nextCampaigns)
      setStatistics(nextStats)
      setCategories(nextCategories)
      setLogs(nextLogs)
      setUsers(nextUsers.items)
      setLoadError(null)
    } catch (error) {
      setLoadError(errorMessage(error))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

  const activeCampaigns = campaigns.some((campaign) =>
    campaign.status === 'scheduled' || campaign.status === 'publishing',
  )
  useEffect(() => {
    if (!activeCampaigns) return
    const timer = window.setInterval(() => void refresh(), 15_000)
    return () => window.clearInterval(timer)
  }, [activeCampaigns, refresh])

  useEffect(() => {
    const sequence = ++estimateSequence.current
    const timer = window.setTimeout(() => {
      void adminService.estimateNotificationRecipients(audience, selectedIds)
        .then((count) => {
          if (estimateSequence.current === sequence) {
            setEstimatedRecipients(count)
            setEstimateError(null)
          }
        })
        .catch((error: unknown) => {
          if (estimateSequence.current === sequence) setEstimateError(errorMessage(error))
        })
    }, 200)
    return () => window.clearTimeout(timer)
  }, [audience, selectedIds])

  const eligibleUsers = useMemo(() => users.filter((user) =>
    user.status === 'active'
    && ['customer', 'seller', 'admin'].some((role) => user.roles.includes(role as User['roles'][number]))
    && `${user.fullName} ${user.email} ${user.id}`.toLowerCase().includes(userSearch.trim().toLowerCase()),
  ), [userSearch, users])

  const publish = async () => {
    setBusy(true)
    setFeedback(null)
    try {
      const created = await adminService.createNotificationCampaign({
        title: title.trim(),
        message: message.trim(),
        target_url: targetUrl.trim() || null,
        target_type: audience,
        scheduled_at: scheduleAt ? new Date(scheduleAt).toISOString() : null,
        user_ids: audience === 'selected' ? selectedIds : undefined,
        request_key: requestKey.current,
      })
      requestKey.current = crypto.randomUUID()
      setTitle('')
      setMessage('')
      setTargetUrl('')
      setScheduleAt('')
      setSelectedIds([])
      setFeedback(created.status === 'scheduled'
        ? `Campaign scheduled for ${formatTime(created.scheduledAt)}.`
        : 'Campaign published and delivery has started.')
      await refresh()
    } catch (error) {
      setLoadError(errorMessage(error))
    } finally {
      setBusy(false)
    }
  }

  const cancel = async (campaign: NotificationCampaign) => {
    try {
      const cancelled = await adminService.cancelNotificationCampaign(campaign.id)
      if (!cancelled) {
        setFeedback('This campaign has already started and cannot be cancelled.')
        return
      }
      setFeedback('Scheduled campaign cancelled.')
      await refresh()
    } catch (error) {
      setLoadError(errorMessage(error))
    }
  }

  const saveCategory = async (category: NotificationCategory) => {
    setSavingCategory(category.categoryKey)
    try {
      await adminService.updateNotificationCategory(category.categoryKey, {
        enabled: category.enabled,
        retention_days: category.retentionDays,
      })
      setFeedback(`${category.label} settings saved.`)
    } catch (error) {
      setLoadError(errorMessage(error))
      await refresh()
    } finally {
      setSavingCategory(null)
    }
  }

  const canPublish = title.trim().length >= 2
    && message.trim().length > 0
    && (audience !== 'selected' || selectedIds.length > 0)
    && estimatedRecipients !== null
    && estimatedRecipients > 0

  return (
    <div className="space-y-6">
      <PageHeader
        title="In-app notification broadcasts"
        description="Compose announcements for Ragize inboxes. No email or SMTP delivery is used."
        actions={
          <Button variant="outline" onClick={() => void refresh()} disabled={loading}>
            <RefreshCw className="h-4 w-4" /> Refresh
          </Button>
        }
      />

      {loadError && <p role="alert" className="rounded-lg bg-danger-50 p-3 text-sm text-danger-700">{loadError}</p>}
      {feedback && <p role="status" className="rounded-lg bg-success-50 p-3 text-sm text-success-700">{feedback}</p>}

      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5" aria-label="Campaign delivery statistics">
        {[
          ['Campaigns', statistics.campaigns ?? campaigns.length],
          ['Sent', statistics.sent ?? 0],
          ['Read', statistics.read ?? 0],
          ['Unread', statistics.unread ?? 0],
          ['Failed', statistics.failed ?? 0],
        ].map(([label, value]) => (
          <Card key={label}><CardBody className="p-4">
            <p className="text-sm text-ink-500">{label}</p>
            <p className="mt-1 text-2xl font-semibold text-ink">{value}</p>
          </CardBody></Card>
        ))}
      </section>

      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <Megaphone className="h-5 w-5 text-ink-500" />
            <CardTitle>Compose announcement</CardTitle>
          </div>
          <p className="text-sm text-ink-500">The preview below is the content users will see in their notification center.</p>
        </CardHeader>
        <CardBody className="grid gap-5 lg:grid-cols-[minmax(0,1.3fr)_minmax(18rem,0.7fr)]">
          <div className="space-y-4">
            <Input label="Announcement title" required maxLength={180} value={title} onChange={(event) => setTitle(event.target.value)} />
            <Textarea label="Announcement message" required rows={5} maxLength={5000} value={message} onChange={(event) => setMessage(event.target.value)} />
            <Input
              label="Destination URL (optional)"
              placeholder="/shop or /account/orders"
              value={targetUrl}
              onChange={(event) => setTargetUrl(event.target.value)}
            />
            <Select
              label="Recipients"
              options={AUDIENCE_OPTIONS}
              value={audience}
              onChange={(event) => setAudience(event.target.value as NotificationCampaignAudience)}
            />
            {audience === 'selected' && (
              <div className="space-y-2">
                <Input label="Find a user" value={userSearch} onChange={(event) => setUserSearch(event.target.value)} />
                <label className="block text-sm font-medium text-ink-700" htmlFor="notification-recipient-users">
                  Select individual users
                </label>
                <select
                  id="notification-recipient-users"
                  multiple
                  size={6}
                  value={selectedIds.map(String)}
                  onChange={(event) => setSelectedIds(Array.from(event.target.selectedOptions, (option) => Number(option.value)))}
                  className="w-full rounded-lg border border-ink-200 bg-white p-2 text-sm"
                >
                  {eligibleUsers.map((user) => (
                    <option key={user.id} value={user.id}>
                      {user.fullName} · {user.roles.join(', ')} · #{user.id}
                    </option>
                  ))}
                </select>
                <p className="text-xs text-ink-500">Only active accounts are selectable. Search matches name, email or user ID.</p>
              </div>
            )}
            <Input
              label="Schedule for later (optional)"
              type="datetime-local"
              value={scheduleAt}
              onChange={(event) => setScheduleAt(event.target.value)}
            />
            <div className="flex flex-wrap items-center gap-3">
              <Button onClick={() => void publish()} disabled={!canPublish || busy}>
                <Send className="h-4 w-4" /> {busy ? 'Publishing…' : scheduleAt ? 'Schedule campaign' : 'Publish now'}
              </Button>
              <span className="text-sm text-ink-500">
                Estimated recipients: {estimateError ? 'Unavailable' : estimatedRecipients ?? 'Loading…'}
              </span>
            </div>
            {estimateError && <p role="alert" className="text-sm text-danger-700">{estimateError}</p>}
          </div>

          <div className="rounded-card border border-ink-200 bg-ink-50/60 p-4">
            <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-ink">
              <Bell className="h-4 w-4" /> Preview
            </div>
            <div className="rounded-lg border border-ink-100 bg-white p-4 shadow-sm">
              <p className="text-sm font-semibold text-ink">{title.trim() || 'Announcement title'}</p>
              <p className="mt-2 whitespace-pre-wrap text-sm text-ink-600">{message.trim() || 'Your announcement message appears here.'}</p>
              {targetUrl.trim() && <p className="mt-3 truncate text-xs text-ink-400">{targetUrl.trim()}</p>}
              <p className="mt-3 text-xs text-ink-400">Just now · Announcement</p>
            </div>
            <p className="mt-3 text-xs text-ink-500">Messages are stored and delivered in the existing user notification inbox.</p>
          </div>
        </CardBody>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Campaign history</CardTitle>
          <p className="text-sm text-ink-500">Sent, read, unread and failed delivery counts per campaign.</p>
        </CardHeader>
        <CardBody className="overflow-x-auto p-0">
          {loading && campaigns.length === 0 ? (
            <p className="p-5 text-sm text-ink-500">Loading campaigns…</p>
          ) : campaigns.length === 0 ? (
            <p className="p-5 text-sm text-ink-500">No notification campaigns yet.</p>
          ) : (
            <table className="w-full min-w-[780px] text-left text-sm">
              <thead className="bg-ink-50 text-xs uppercase text-ink-500">
                <tr>
                  <th className="px-4 py-3">Campaign</th><th className="px-4 py-3">Audience</th>
                  <th className="px-4 py-3">Status</th><th className="px-4 py-3">Sent / recipients</th>
                  <th className="px-4 py-3">Read / unread</th><th className="px-4 py-3">Schedule</th><th className="px-4 py-3">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink-100">
                {campaigns.map((campaign) => (
                  <tr key={campaign.id}>
                    <td className="max-w-64 px-4 py-3">
                      <p className="truncate font-medium text-ink">{campaign.title}</p>
                      <p className="mt-1 truncate text-xs text-ink-400">{campaign.message}</p>
                    </td>
                    <td className="px-4 py-3 capitalize">{campaign.targetType}</td>
                    <td className="px-4 py-3"><Badge tone={tone(campaign.status)}>{campaign.status.replace(/_/g, ' ')}</Badge></td>
                    <td className="px-4 py-3">{campaign.sentCount} / {campaign.recipientCount}{campaign.failedCount > 0 ? ` · ${campaign.failedCount} failed` : ''}</td>
                    <td className="px-4 py-3">{campaign.readCount} / {campaign.unreadCount}</td>
                    <td className="px-4 py-3">{formatTime(campaign.scheduledAt ?? campaign.publishedAt)}</td>
                    <td className="px-4 py-3">
                      {campaign.status === 'scheduled' && (
                        <Button variant="ghost" size="sm" onClick={() => void cancel(campaign)}>Cancel</Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </CardBody>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2"><Settings2 className="h-5 w-5 text-ink-500" /><CardTitle>Category and retention settings</CardTitle></div>
          </CardHeader>
          <CardBody className="space-y-3">
            {categories.map((category) => (
              <div key={category.categoryKey} className="flex flex-wrap items-center gap-3 border-b border-ink-100 pb-3 last:border-0">
                <label className="flex min-w-40 flex-1 items-center gap-2 text-sm text-ink-700">
                  <input
                    type="checkbox"
                    checked={category.enabled}
                    disabled={category.essential || savingCategory === category.categoryKey}
                    onChange={(event) => setCategories((items) => items.map((item) =>
                      item.categoryKey === category.categoryKey ? { ...item, enabled: event.target.checked } : item,
                    ))}
                    className="h-4 w-4 accent-ink"
                  />
                  {category.label}{category.essential ? ' · essential' : ''}
                </label>
                <label className="flex items-center gap-2 text-xs text-ink-500">
                  Retention days
                  <input
                    type="number"
                    min={1}
                    max={3650}
                    value={category.retentionDays}
                    onChange={(event) => setCategories((items) => items.map((item) =>
                      item.categoryKey === category.categoryKey ? { ...item, retentionDays: Number(event.target.value) } : item,
                    ))}
                    className="w-24 rounded-md border border-ink-200 px-2 py-1 text-sm text-ink"
                  />
                </label>
                <Button size="sm" variant="outline" disabled={savingCategory === category.categoryKey} onClick={() => void saveCategory(category)}>
                  Save
                </Button>
              </div>
            ))}
          </CardBody>
        </Card>

        <Card>
          <CardHeader><CardTitle>Processing logs</CardTitle><p className="text-sm text-ink-500">Recent notification creation, preference skips and delivery failures.</p></CardHeader>
          <CardBody className="max-h-[28rem] space-y-3 overflow-y-auto">
            {logs.length === 0 ? <p className="text-sm text-ink-500">No notification processing logs yet.</p> : logs.map((log) => (
              <div key={log.id} className="border-b border-ink-100 pb-3 last:border-0">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-medium text-ink">{log.eventType} · {log.category.replace(/_/g, ' ')}</p>
                  <Badge tone={log.status === 'failed' ? 'danger' : log.status === 'skipped' ? 'warning' : 'success'}>{log.status}</Badge>
                </div>
                <p className="mt-1 break-words text-xs text-ink-500">{log.details || log.eventKey || 'Delivered'}</p>
                <p className="mt-1 text-xs text-ink-400">{formatTime(log.createdAt)}</p>
              </div>
            ))}
          </CardBody>
        </Card>
      </div>
    </div>
  )
}
