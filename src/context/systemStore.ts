import { create } from 'zustand'
import { useShallow } from 'zustand/react/shallow'
import type { ActivityLog, AppNotification, SupportMessage } from '@/types'

/**
 * System cache — notifications, support inbox and the admin audit feed.
 * Every collection is hydrated from the API by the service layer.
 */

interface SystemState {
  notifications: AppNotification[]
  unreadCounts: Record<number, number>
  supportMessages: SupportMessage[]
  activity: ActivityLog[]

  setNotifications: (notifications: AppNotification[]) => void
  setUnreadCount: (userId: number, count: number) => void
  setSupportMessages: (messages: SupportMessage[]) => void
  setActivity: (activity: ActivityLog[]) => void
  upsertNotification: (notification: AppNotification) => void
  upsertSupport: (message: SupportMessage) => void

  markRead: (id: number) => void
  markAllRead: (userId?: number) => void
  deleteNotification: (id: number) => void

  setSupportStatus: (id: number, status: SupportMessage['status']) => void
}

function upsertById<T extends { id: number }>(items: T[], next: T): T[] {
  const index = items.findIndex((item) => item.id === next.id)
  if (index === -1) return [next, ...items]
  const copy = [...items]
  copy[index] = next
  return copy
}

export const useSystemStore = create<SystemState>((set, get) => ({
  notifications: [],
  unreadCounts: {},
  supportMessages: [],
  activity: [],

  setNotifications(notifications) {
    set({ notifications })
  },

  setUnreadCount(userId, count) {
    set({ unreadCounts: { ...get().unreadCounts, [userId]: Math.max(0, count) } })
  },

  setSupportMessages(supportMessages) {
    set({ supportMessages })
  },

  setActivity(activity) {
    set({ activity })
  },

  upsertNotification(notification) {
    set({ notifications: upsertById(get().notifications, notification) })
  },

  upsertSupport(message) {
    set({ supportMessages: upsertById(get().supportMessages, message) })
  },

  markRead(id) {
    const state = get()
    const notification = state.notifications.find((item) => item.id === id)
    if (!notification || notification.readAt) return
    set({
      notifications: state.notifications.map((item) =>
        item.id === id ? { ...item, readAt: new Date().toISOString() } : item,
      ),
      unreadCounts: {
        ...state.unreadCounts,
        [notification.userId]: Math.max(0, (state.unreadCounts[notification.userId] ?? 1) - 1),
      },
    })
  },

  markAllRead(userId) {
    const state = get()
    const unreadCounts = { ...state.unreadCounts }
    if (userId === undefined) {
      for (const notification of state.notifications) unreadCounts[notification.userId] = 0
    } else {
      unreadCounts[userId] = 0
    }
    set({
      unreadCounts,
      notifications: get().notifications.map((notification) =>
        userId === undefined || notification.userId === userId
          ? { ...notification, readAt: new Date().toISOString() }
          : notification,
      ),
    })
  },

  deleteNotification(id) {
    set({ notifications: get().notifications.filter((notification) => notification.id !== id) })
  },

  setSupportStatus(id, status) {
    set({
      supportMessages: get().supportMessages.map((message) =>
        message.id === id ? { ...message, status } : message,
      ),
    })
  },
}))

export function useNotificationsFor(userId: number | null | undefined) {
  return useSystemStore(
    useShallow((s) => (userId == null ? [] : s.notifications.filter((n) => n.userId === userId))),
  )
}

export function useUnreadCount(userId: number | null | undefined) {
  return useSystemStore((s) =>
    userId == null
      ? 0
      : s.unreadCounts[userId] ?? s.notifications.filter((n) => n.userId === userId && !n.readAt).length,
  )
}
