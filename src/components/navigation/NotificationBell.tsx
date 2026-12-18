import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router-dom'
import { AnimatePresence, motion } from 'motion/react'
import {
  Bell,
  BellRing,
  CheckCheck,
  Gift,
  HeartHandshake,
  Megaphone,
  Package,
  RotateCcw,
  ShoppingBag,
  Star,
  Store,
  Truck,
  Wallet,
  type LucideIcon,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { useNotificationsFor, useUnreadCount } from '@/context/systemStore'
import { accountService } from '@/services'
import { toast } from '@/context/uiStore'
import { errorMessage } from '@/services/apiClient'
import type { AppNotification } from '@/types'
import { RelativeTime } from '@/components/RelativeTime'

/** Icon per notification category/type; gold chip for seller-follow product alerts. */
function notificationIcon(item: AppNotification): { icon: LucideIcon; gold: boolean } {
  const haystack = `${item.category} ${item.type}`.toLowerCase()
  if (haystack.includes('follow') || haystack.includes('product') || haystack.includes('seller_new'))
    return { icon: HeartHandshake, gold: true }
  if (haystack.includes('order') || haystack.includes('ship') || haystack.includes('deliver'))
    return { icon: haystack.includes('ship') || haystack.includes('deliver') ? Truck : Package, gold: false }
  if (haystack.includes('return') || haystack.includes('refund')) return { icon: RotateCcw, gold: false }
  if (haystack.includes('reward') || haystack.includes('point') || haystack.includes('referral') || haystack.includes('wallet') || haystack.includes('withdraw'))
    return { icon: haystack.includes('reward') || haystack.includes('point') ? Gift : Wallet, gold: true }
  if (haystack.includes('review') || haystack.includes('rating')) return { icon: Star, gold: false }
  if (haystack.includes('announce') || haystack.includes('campaign') || haystack.includes('broadcast') || haystack.includes('promo'))
    return { icon: Megaphone, gold: false }
  if (haystack.includes('seller') || haystack.includes('store')) return { icon: Store, gold: false }
  if (haystack.includes('shop') || haystack.includes('cart')) return { icon: ShoppingBag, gold: false }
  return { icon: Bell, gold: false }
}

/**
 * Rich notification bell shared by the storefront header and every dashboard.
 *
 * Behaviour: unread gold badge, recent-notification panel with category icons,
 * per-item mark-as-read on open, "mark all read", empty state and a
 * view-all link. All data/marking goes through the existing account service
 * endpoints — no mock data, no email. `poll` refreshes in the background
 * (storefront); dashboards that already poll in their shell pass false.
 */
export function NotificationBell({
  userId,
  notificationsHref,
  poll = false,
  className,
}: {
  userId: number
  notificationsHref: string
  poll?: boolean
  className?: string
}) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const [panelTop, setPanelTop] = useState(0)
  const [markingAll, setMarkingAll] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const notifications = useNotificationsFor(userId)
  const unread = useUnreadCount(userId)
  const recent = notifications.slice(0, 5)

  useEffect(() => {
    if (!open) return
    const onClick = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onClick)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onClick)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  useEffect(() => {
    if (!poll || userId <= 0) return
    const tick = () => {
      if (document.visibilityState !== 'visible') return
      void accountService.pollNotifications(userId).catch(() => undefined)
    }
    const timer = window.setInterval(tick, 45_000)
    document.addEventListener('visibilitychange', tick)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [poll, userId])

  if (userId <= 0) return null

  const openItem = (item: AppNotification) => {
    setOpen(false)
    if (!item.readAt) void accountService.markNotificationRead(item.id).catch(() => undefined)
    navigate(item.targetUrl || notificationsHref)
  }

  const markAll = async () => {
    if (markingAll || unread === 0) return
    setMarkingAll(true)
    try {
      await accountService.markAllNotificationsRead()
    } catch (error) {
      toast.error(t('dashboard.notifications'), errorMessage(error))
    } finally {
      setMarkingAll(false)
    }
  }

  return (
    <div ref={ref} className={cn('relative inline-block', className)}>
      <button
        type="button"
        onClick={(event) => {
          if (!open) setPanelTop(event.currentTarget.getBoundingClientRect().bottom + 8)
          setOpen((value) => !value)
        }}
        aria-label={`${t('dashboard.notifications')}${unread > 0 ? ` (${unread})` : ''}`}
        aria-expanded={open}
        aria-haspopup="true"
        className="relative inline-flex h-10 w-10 items-center justify-center rounded-lg text-ink transition hover:bg-ink-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink/70"
      >
        {unread > 0 ? <BellRing className="h-5 w-5" /> : <Bell className="h-5 w-5" />}
        {unread > 0 && (
          <motion.span
            key={unread}
            aria-hidden="true"
            initial={{ scale: 0.6, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ type: 'spring', stiffness: 500, damping: 24 }}
            className="absolute right-0.5 top-0.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-gold-500 px-1 text-[10px] font-bold text-ink ring-2 ring-white"
          >
            {unread > 99 ? '99+' : unread}
          </motion.span>
        )}
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            role="menu"
            aria-label={t('dashboard.notifications')}
            initial={{ opacity: 0, y: -4, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.98 }}
            transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
            style={{ '--notification-panel-top': `${panelTop}px` } as CSSProperties}
            className="fixed left-1/2 top-[var(--notification-panel-top)] z-50 flex max-h-[min(70dvh,28rem)] w-[calc(100vw-2rem)] max-w-[22rem] -translate-x-1/2 flex-col overflow-hidden rounded-card border border-ink-200 bg-white shadow-dropdown sm:absolute sm:left-auto sm:right-0 sm:top-[calc(100%+0.5rem)] sm:mt-0 sm:w-[22rem] sm:max-w-none sm:translate-x-0"
          >
            <div className="flex items-center justify-between gap-3 border-b border-ink-200 px-4 py-3">
              <p className="text-sm font-semibold text-ink">
                {t('dashboard.notifications')}
                {unread > 0 && <span className="ml-2 text-xs font-medium text-gold-700">({unread})</span>}
              </p>
              {unread > 0 && (
                <button
                  type="button"
                  onClick={() => void markAll()}
                  disabled={markingAll}
                  className="inline-flex items-center gap-1 text-xs font-medium text-ink-600 transition hover:text-ink disabled:opacity-50"
                >
                  <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  {t('dashboard.markAllRead', { defaultValue: 'Mark all read' })}
                </button>
              )}
            </div>

            <div className="nice-scroll flex-1 overflow-y-auto">
              {recent.length === 0 ? (
                <div className="px-4 py-10 text-center">
                  <span className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-gold-50 text-gold-700">
                    <Bell className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <p className="text-sm font-medium text-ink">{t('dashboard.noNotifications', { defaultValue: 'No notifications yet' })}</p>
                  <p className="mt-1 text-xs text-ink-500">
                    {t('dashboard.noNotificationsHint', { defaultValue: 'Order updates, seller news and offers will appear here.' })}
                  </p>
                </div>
              ) : (
                <ul className="divide-y divide-ink-100">
                  {recent.map((item) => {
                    const { icon: Icon, gold } = notificationIcon(item)
                    const unreadItem = !item.readAt
                    return (
                      <li key={item.id}>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => openItem(item)}
                          className={cn(
                            'flex w-full items-start gap-3 px-4 py-3 text-left transition hover:bg-ink-50 focus-visible:outline-none focus-visible:bg-ink-50',
                            unreadItem && 'bg-gold-50/60',
                          )}
                        >
                          <span
                            className={cn(
                              'flex h-9 w-9 shrink-0 items-center justify-center rounded-lg',
                              gold ? 'bg-gold-100 text-gold-700' : 'bg-ink-50 text-ink-600',
                            )}
                          >
                            <Icon className="h-4 w-4" aria-hidden="true" />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="flex items-center gap-2">
                              <span className="truncate text-sm font-medium text-ink">{item.title}</span>
                              {unreadItem && <span className="unread-dot" aria-label={t('dashboard.unread', { defaultValue: 'Unread' })} />}
                            </span>
                            <span className="mt-0.5 line-clamp-2 text-xs leading-relaxed text-ink-500">{item.message}</span>
                            <RelativeTime value={item.createdAt} className="mt-1 block text-[11px] text-ink-400" />
                          </span>
                        </button>
                      </li>
                    )
                  })}
                </ul>
              )}
            </div>

            <Link
              to={notificationsHref}
              onClick={() => setOpen(false)}
              className="border-t border-ink-200 bg-ink-50/60 px-4 py-2.5 text-center text-sm font-medium text-ink transition hover:bg-ink-100"
            >
              {t('dashboard.viewAllNotifications')}
            </Link>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
