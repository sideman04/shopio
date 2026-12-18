import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Bell,
  Boxes,
  Check,
  ExternalLink,
  Package,
  Search,
  ShieldCheck,
  Star,
  Tag,
  Trash2,
  TrendingDown,
  type LucideIcon,
} from 'lucide-react'
import type { AppNotification } from '@/types'
import { Button, Card, CardBody, CardHeader, CardTitle, EmptyState, Input, PageHeader, Select } from '@/components/ui'
import { toast, useAuthStore, useNotificationsFor, useUnreadCount } from '@/context'
import { accountService } from '@/services'
import type { NotificationPreferences } from '@/services/accountService'
import { errorMessage } from '@/services/apiClient'
import { cn } from '@/lib/utils'
import { RelativeTime } from '@/components/RelativeTime'

function iconFor(type: string): LucideIcon {
  switch (type) {
    case 'order':
    case 'orders':
      return Package
    case 'promotion':
      return Tag
    case 'price':
      return TrendingDown
    case 'account':
    case 'security':
      return ShieldCheck
    case 'inventory':
      return Boxes
    case 'review':
      return Star
    default:
      return Bell
  }
}

const STATUS_OPTIONS = [
  { label: 'All notifications', value: 'all' },
  { label: 'Unread only', value: 'unread' },
  { label: 'Read only', value: 'read' },
]

const CATEGORY_OPTIONS = [
  { label: 'All categories', value: 'all' },
  { label: 'Orders', value: 'orders' },
  { label: 'Payments', value: 'payments' },
  { label: 'Messages', value: 'messages' },
  { label: 'Rewards', value: 'rewards' },
  { label: 'Referrals', value: 'referrals' },
  { label: 'Seller activities', value: 'seller_activities' },
  { label: 'Inventory alerts', value: 'inventory_alerts' },
  { label: 'Announcements', value: 'announcements' },
  { label: 'Security', value: 'security' },
]

const PREFERENCE_LABELS: Array<{ key: keyof NotificationPreferences; label: string }> = [
  { key: 'orders', label: 'Orders' },
  { key: 'payments', label: 'Payments' },
  { key: 'messages', label: 'Messages' },
  { key: 'rewards', label: 'Rewards' },
  { key: 'referrals', label: 'Referrals' },
  { key: 'seller_activities', label: 'Seller activities' },
  { key: 'inventory_alerts', label: 'Inventory alerts' },
  { key: 'announcements', label: 'Announcements' },
]

const DEFAULT_PREFERENCES: NotificationPreferences = {
  orders: true,
  payments: true,
  messages: true,
  rewards: true,
  referrals: true,
  seller_activities: true,
  inventory_alerts: true,
  announcements: true,
}

/** Shared inbox for customer, seller and administrator dashboards. */
export default function AccountNotificationsPage() {
  const user = useAuthStore((state) => state.session?.user)
  const cached = useNotificationsFor(user?.id)
  const unreadCount = useUnreadCount(user?.id)
  const [notifications, setNotifications] = useState<AppNotification[]>([])
  const [status, setStatus] = useState<'all' | 'read' | 'unread'>('all')
  const [category, setCategory] = useState('all')
  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [total, setTotal] = useState(0)
  const [totalPages, setTotalPages] = useState(1)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [preferences, setPreferences] = useState<NotificationPreferences>(DEFAULT_PREFERENCES)
  const [preferencesLoaded, setPreferencesLoaded] = useState(false)

  const refresh = useCallback(async () => {
    if (!user) return
    setLoading(true)
    try {
      const result = await accountService.fetchNotificationPage({
        page,
        perPage: 20,
        status,
        category: category === 'all' ? undefined : category,
        search,
      })
      setNotifications(result.items)
      setTotal(result.total)
      setTotalPages(Math.max(1, result.totalPages))
      setLoadError(null)
    } catch (error) {
      setLoadError(errorMessage(error))
    } finally {
      setLoading(false)
    }
  }, [category, page, search, status, user])

  useEffect(() => {
    void refresh()
  }, [refresh])

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setPage(1)
      setSearch(searchInput.trim())
    }, 250)
    return () => window.clearTimeout(timer)
  }, [searchInput])

  useEffect(() => {
    if (!user) return
    let active = true
    void accountService.fetchNotificationPreferences()
      .then((value) => {
        if (active) setPreferences(value)
      })
      .catch((error: unknown) => toast.error('Could not load preferences', errorMessage(error)))
      .finally(() => {
        if (active) setPreferencesLoaded(true)
      })
    return () => {
      active = false
    }
  }, [user])

  const changePreference = async (key: keyof NotificationPreferences, checked: boolean) => {
    const previous = preferences
    const updated = { ...preferences, [key]: checked }
    setPreferences(updated)
    try {
      setPreferences(await accountService.updateNotificationPreferences({ [key]: checked }))
      toast.success('Preferences saved', 'Your in-app notification settings were updated.')
    } catch (error) {
      setPreferences(previous)
      toast.error('Could not save preferences', errorMessage(error))
    }
  }

  const handleMarkRead = async (notification: AppNotification) => {
    try {
      await accountService.markNotificationRead(notification.id)
      setNotifications((items) => items.map((item) =>
        item.id === notification.id ? { ...item, readAt: new Date().toISOString() } : item,
      ))
    } catch (error) {
      toast.error('Could not mark as read', errorMessage(error))
    }
  }

  const handleMarkAllRead = async () => {
    try {
      await accountService.markAllNotificationsRead()
      setNotifications((items) => items.map((item) => item.readAt ? item : { ...item, readAt: new Date().toISOString() }))
      toast.success('All caught up', 'Every notification has been marked as read.')
    } catch (error) {
      toast.error('Could not update notifications', errorMessage(error))
    }
  }

  const handleDelete = async (notification: AppNotification) => {
    try {
      await accountService.deleteNotification(notification.id)
      setNotifications((items) => items.filter((item) => item.id !== notification.id))
      setTotal((value) => Math.max(0, value - 1))
    } catch (error) {
      toast.error('Could not delete notification', errorMessage(error))
    }
  }

  const handleClearRead = async () => {
    if (!window.confirm('Clear all read notifications? This cannot be undone.')) return
    try {
      const deleted = await accountService.clearReadNotifications()
      await refresh()
      toast.success('Read notifications cleared', `${deleted} notification${deleted === 1 ? '' : 's'} removed.`)
    } catch (error) {
      toast.error('Could not clear notifications', errorMessage(error))
    }
  }

  const emptyDescription = useMemo(() => {
    if (search) return 'Try a different search term.'
    if (status === 'unread') return 'You have read everything in this category.'
    return 'When something happens on your account, you will see it here.'
  }, [search, status])

  return (
    <div className="space-y-6">
      <PageHeader
        title="Notifications"
        description="Order updates, messages, rewards and account alerts."
        actions={
          <>
            <Button variant="outline" onClick={handleClearRead} disabled={loading || total === 0}>
              <Trash2 className="h-4 w-4" /> Clear read
            </Button>
            <Button variant="outline" onClick={handleMarkAllRead} disabled={unreadCount === 0}>
              <Check className="h-4 w-4" /> Mark all as read
            </Button>
          </>
        }
      />

      <Card>
        <CardBody className="grid gap-3 p-4 md:grid-cols-[1fr_auto_auto]">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
            <Input
              aria-label="Search notifications"
              className="pl-9"
              placeholder="Search notifications"
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
            />
          </div>
          <Select
            aria-label="Filter notifications by status"
            className="md:w-44"
            options={STATUS_OPTIONS}
            value={status}
            onChange={(event) => {
              setPage(1)
              setStatus(event.target.value as typeof status)
            }}
          />
          <Select
            aria-label="Filter notifications by category"
            className="md:w-52"
            options={CATEGORY_OPTIONS}
            value={category}
            onChange={(event) => {
              setPage(1)
              setCategory(event.target.value)
            }}
          />
        </CardBody>
      </Card>

      {loadError ? (
        <Card><CardBody className="p-6 text-sm text-danger-700">{loadError}</CardBody></Card>
      ) : loading ? (
        <Card><CardBody className="p-6 text-sm text-ink-500">Loading notifications…</CardBody></Card>
      ) : notifications.length === 0 ? (
        <EmptyState
          icon={<Bell className="h-5 w-5" />}
          title={search || status !== 'all' || category !== 'all' ? 'No matching notifications' : 'No notifications'}
          description={emptyDescription}
          action={search || status !== 'all' || category !== 'all'
            ? { label: 'Clear filters', onClick: () => { setSearchInput(''); setSearch(''); setStatus('all'); setCategory('all') } }
            : { label: 'Browse products', to: '/shop' }}
        />
      ) : (
        <>
          <Card>
            <ul className="divide-y divide-ink-100">
              {notifications.map((notification) => {
                const Icon = iconFor(notification.type)
                const unread = !notification.readAt
                return (
                  <li
                    key={notification.id}
                    className={cn('flex flex-col gap-3 p-4 sm:flex-row sm:items-start sm:gap-4', unread && 'bg-sand-50/50')}
                  >
                    <span
                      className={cn(
                        'flex h-10 w-10 shrink-0 items-center justify-center rounded-full',
                        unread ? 'bg-ink text-white' : 'bg-ink-100 text-ink-400',
                      )}
                      aria-hidden="true"
                    >
                      <Icon className="h-4 w-4" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start gap-2">
                        <p className={cn('text-sm', unread ? 'font-semibold text-ink' : 'text-ink-600')}>
                          {notification.title}
                        </p>
                        {unread && <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-ink" aria-label="Unread" />}
                      </div>
                      <p className="mt-0.5 whitespace-pre-wrap text-sm text-ink-500">{notification.message}</p>
                      <p className="mt-1 text-xs text-ink-400">
                        <RelativeTime value={notification.createdAt} /> · {notification.category.replace(/_/g, ' ')}
                      </p>
                    </div>
                    <div className="flex shrink-0 flex-wrap items-center gap-1.5 sm:justify-end">
                      {unread && (
                        <Button variant="ghost" size="sm" onClick={() => void handleMarkRead(notification)}>
                          Mark read
                        </Button>
                      )}
                      {notification.targetUrl && (
                        <Button variant="outline" size="sm" to={notification.targetUrl}>
                          <ExternalLink className="h-3.5 w-3.5" /> Open
                        </Button>
                      )}
                      <Button
                        variant="ghost"
                        size="sm"
                        aria-label={`Delete ${notification.title}`}
                        onClick={() => void handleDelete(notification)}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </li>
                )
              })}
            </ul>
          </Card>
          <div           className="flex flex-wrap items-center justify-between gap-3 text-sm text-ink-500">
            <span>{total} notification{total === 1 ? '' : 's'}</span>
            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((value) => value - 1)}>
                Previous
              </Button>
              <span>Page {page} of {totalPages}</span>
              <Button variant="outline" size="sm" disabled={page >= totalPages} onClick={() => setPage((value) => value + 1)}>
                Next
              </Button>
            </div>
          </div>
        </>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Notification preferences</CardTitle>
          <p className="text-sm text-ink-500">Choose which optional in-app updates you receive.</p>
        </CardHeader>
        <CardBody className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {PREFERENCE_LABELS.map(({ key, label }) => (
            <label key={key} className="flex items-center gap-3 rounded-lg border border-ink-100 p-3 text-sm text-ink-700">
              <input
                type="checkbox"
                className="h-4 w-4 accent-ink"
                checked={preferences[key]}
                disabled={!preferencesLoaded}
                onChange={(event) => void changePreference(key, event.target.checked)}
              />
              {label}
            </label>
          ))}
          <p className="text-xs text-ink-400 sm:col-span-2 lg:col-span-4">
            Essential account and security alerts remain enabled.
          </p>
        </CardBody>
      </Card>

      <p className="text-xs text-ink-500">
        Notifications are delivered inside RAGIZE and kept in your account.
        {cached.length > 0 ? ` ${unreadCount} unread.` : ''}
      </p>
    </div>
  )
}
