import { useTranslation } from 'react-i18next'
import {
  Activity,
  BarChart3,
  Bell,
  FolderTree,
  Gift,
  Image,
  LayoutDashboard,
  Megaphone,
  Package,
  Receipt,
  Settings,
  ShieldCheck,
  Star,
  Store,
  Tag,
  Users,
} from 'lucide-react'
import { ProtectedRoute } from '@/components/auth/ProtectedRoute'
import { DashboardShell, type NavGroup } from './DashboardShell'
import { useAuthStore } from '@/context/authStore'
import { useCatalogStore } from '@/context/catalogStore'
import { usePeopleStore } from '@/context/peopleStore'
import { useOrderStore } from '@/context/orderStore'

const NAV = [
  {
    labelKey: 'platform',
    items: [
      { labelKey: 'overview', to: '/admin', icon: LayoutDashboard, end: true },
      { labelKey: 'analytics', to: '/admin/analytics', icon: BarChart3 },
      { labelKey: 'activity', to: '/admin/activity', icon: Activity },
      { labelKey: 'notifications', to: '/admin/notifications', icon: Bell },
    ],
  },
  {
    labelKey: 'people',
    items: [
      { labelKey: 'users', to: '/admin/users', icon: Users },
      { labelKey: 'sellers', to: '/admin/sellers', icon: Store },
    ],
  },
  {
    labelKey: 'catalog',
    items: [
      { labelKey: 'products', to: '/admin/products', icon: Package },
      { labelKey: 'categories', to: '/admin/categories', icon: FolderTree },
      { labelKey: 'reviews', to: '/admin/reviews', icon: Star },
    ],
  },
  {
    labelKey: 'commerce',
    items: [
      { labelKey: 'orders', to: '/admin/orders', icon: Receipt },
      { labelKey: 'transactions', to: '/admin/transactions', icon: ShieldCheck },
      { labelKey: 'promotions', to: '/admin/promotions', icon: Tag },
      { labelKey: 'rewards', to: '/admin/rewards', icon: Gift },
      { labelKey: 'banners', to: '/admin/banners', icon: Image },
      { labelKey: 'announcements', to: '/admin/announcements', icon: Megaphone },
    ],
  },
  {
    labelKey: 'configuration',
    items: [{ labelKey: 'settings', to: '/admin/settings', icon: Settings }],
  },
] as const

/** Admin console shell — wraps every `/admin/*` route. */
export function AdminLayout() {
  const { t } = useTranslation()
  const user = useAuthStore((s) => s.session?.user ?? null)
  const catalog = useCatalogStore()
  const sellers = usePeopleStore((s) => s.sellers)
  const orders = useOrderStore((s) => s.orders)

  const pendingProducts = catalog.products.filter((p) => p.status === 'pending_review').length
  const pendingSellers = sellers.filter((s) => s.verificationStatus === 'pending').length
  const reportedReviews = catalog.reviews.filter((r) => r.reported).length
  const openOrders = orders.filter((o) => o.status === 'pending' || o.status === 'processing').length

  const groups: NavGroup[] = NAV.map((group) => ({
    label: t(`admin.nav.${group.labelKey}`),
    items: group.items.map((item) => {
      const translated = { ...item, label: t(`admin.nav.${item.labelKey}`) }
      if (item.to === '/admin/sellers') return { ...translated, count: pendingSellers }
      if (item.to === '/admin/products') return { ...translated, count: pendingProducts }
      if (item.to === '/admin/reviews') return { ...translated, count: reportedReviews }
      if (item.to === '/admin/orders') return { ...translated, count: openOrders }
      return translated
    }),
  }))

  return (
    <ProtectedRoute role="admin">
      <DashboardShell roleLabel={t('admin.role')} navGroups={groups} notificationUserId={user?.id ?? 1} />
    </ProtectedRoute>
  )
}
