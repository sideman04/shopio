import { useTranslation } from 'react-i18next'
import {
  Bell,
  Heart,
  HeartHandshake,
  LayoutDashboard,
  MapPin,
  MessageSquare,
  Package,
  RotateCcw,
  ShieldCheck,
  Star,
  Trophy,
} from 'lucide-react'
import { ProtectedRoute } from '@/components/auth/ProtectedRoute'
import { DashboardShell, type NavGroup } from './DashboardShell'
import { useAuthStore } from '@/context/authStore'
import { useWishlistCount } from '@/context/wishlistStore'
import { useCustomerOrders } from '@/context/orderStore'
import { useUnreadCount } from '@/context/systemStore'

const NAV = [
  {
    labelKey: 'shopping',
    items: [
      { labelKey: 'overview', to: '/account', icon: LayoutDashboard, end: true },
      { labelKey: 'myOrders', to: '/account/orders', icon: Package },
      { labelKey: 'wishlist', to: '/account/wishlist', icon: Heart },
      { labelKey: 'following', to: '/account/following', icon: HeartHandshake },
      { labelKey: 'myReviews', to: '/account/reviews', icon: Star },
      { labelKey: 'rewards', to: '/account/rewards', icon: Trophy },
      { labelKey: 'returns', to: '/account/returns', icon: RotateCcw },
      { labelKey: 'messages', to: '/account/messages', icon: MessageSquare },
    ],
  },
  {
    labelKey: 'account',
    items: [
      { labelKey: 'profile', to: '/account/profile', icon: ShieldCheck },
      { labelKey: 'addresses', to: '/account/addresses', icon: MapPin },
      { labelKey: 'notifications', to: '/account/notifications', icon: Bell },
      { labelKey: 'security', to: '/account/security', icon: MessageSquare },
    ],
  },
] as const

/** Customer dashboard shell — wraps every `/account/*` route. */
export function CustomerLayout() {
  const { t } = useTranslation()
  const user = useAuthStore((s) => s.session?.user ?? null)
  const orders = useCustomerOrders(user?.id)
  const wishlistCount = useWishlistCount()
  const unreadNotifications = useUnreadCount(user?.id)

  const groups: NavGroup[] = NAV.map((group) => ({
    label: t(`account.navigation.${group.labelKey}`),
    items: group.items.map((item) => {
      const translated = { ...item, label: t(`account.navigation.${item.labelKey}`) }
      if (item.to === '/account/orders') return { ...translated, count: orders.length }
      if (item.to === '/account/wishlist') return { ...translated, count: wishlistCount }
      if (item.to === '/account/notifications') {
        return { ...translated, count: unreadNotifications }
      }
      return translated
    }),
  }))

  return (
    <ProtectedRoute role="customer">
      <DashboardShell roleLabel={t('account.role')} navGroups={groups} notificationUserId={user?.id ?? 0} />
    </ProtectedRoute>
  )
}
