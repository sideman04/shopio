import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useLocation } from 'react-router-dom'
import {
  BarChart3,
  Boxes,
  LayoutDashboard,
  MessageSquare,
  Package,
  PlusCircle,
  Settings,
  ShoppingBag,
  Star,
  Store,
  UsersRound,
  Wallet,
} from 'lucide-react'
import { ProtectedRoute } from '@/components/auth/ProtectedRoute'
import { DashboardShell, type NavGroup } from './DashboardShell'
import { useAuthStore } from '@/context/authStore'
import { useSellerProducts } from '@/context/catalogStore'
import { useSellerOrders } from '@/context/orderStore'
import { usePeopleStore } from '@/context/peopleStore'
import { useCatalogStore } from '@/context/catalogStore'
import { sellerService } from '@/services'
import type { Seller } from '@/types'
import SellerApplicationPendingPage from '@/pages/seller/SellerApplicationPendingPage'

const NAV = [
  {
    labelKey: 'overview',
    items: [
      { labelKey: 'dashboard', to: '/seller/dashboard', icon: LayoutDashboard, end: true },
      { labelKey: 'analytics', to: '/seller/analytics', icon: BarChart3 },
    ],
  },
  {
    labelKey: 'catalog',
    items: [
      { labelKey: 'products', to: '/seller/products', icon: ShoppingBag },
    { label: 'Bulk add products', to: '/seller/products/bulk', icon: PlusCircle },
    { labelKey: 'addProduct', to: '/seller/products/new', icon: PlusCircle },
      { labelKey: 'inventory', to: '/seller/inventory', icon: Boxes },
    ],
  },
  {
    labelKey: 'sales',
    items: [
      { labelKey: 'orders', to: '/seller/orders', icon: Package },
      { labelKey: 'payouts', to: '/seller/payouts', icon: Wallet },
      { labelKey: 'reviews', to: '/seller/reviews', icon: Star },
      { labelKey: 'followers', to: '/seller/followers', icon: UsersRound },
    ],
  },
  {
    labelKey: 'store',
    items: [
      { labelKey: 'storeProfile', to: '/seller/store', icon: Store },
      { labelKey: 'settings', to: '/seller/settings', icon: Settings },
      { labelKey: 'messages', to: '/seller/messages', icon: MessageSquare },
    ],
  },
] as const

/** Seller centre shell — wraps every `/seller/*` route except onboarding/registration. */
export function SellerLayout() {
  const { t } = useTranslation()
  const location = useLocation()
  const user = useAuthStore((s) => s.session?.user ?? null)
  const [seller, setSeller] = useState<Seller | null>(null)
  const [sellerLoading, setSellerLoading] = useState(true)
  const sellerId = user?.sellerId ?? usePeopleStore.getState().sellers[0]?.id ?? 1
  const products = useSellerProducts(sellerId)
  const orders = useSellerOrders(sellerId)
  const catalog = useCatalogStore()

  const lowStock = products
    .flatMap((p) => p.variants)
    .filter((v) => v.stock <= v.lowStockThreshold).length

  const pendingOrders = orders.filter((o) => o.status === 'pending' || o.status === 'processing').length

  useEffect(() => {
    if (!user?.sellerId) {
      setSellerLoading(false)
      return
    }

    let active = true
    setSellerLoading(true)
    void sellerService
      .fetchStore()
      .then((store) => {
        if (active) setSeller(store)
      })
      .catch(() => {
        if (active) setSeller(null)
      })
      .finally(() => {
        if (active) setSellerLoading(false)
      })

    return () => {
      active = false
    }
  }, [user?.sellerId])

  const groups: NavGroup[] = NAV.map((group) => ({
    label: t(`seller.nav.${group.labelKey}`),
    items: group.items.map((item) => {
      const translated = {
        ...item,
        label: 'label' in item ? item.label : t(`seller.nav.${item.labelKey}`),
      }
      if (item.to === '/seller/products') return { ...translated, count: products.length }
      if (item.to === '/seller/orders') return { ...translated, count: pendingOrders }
      if (item.to === '/seller/inventory') return { ...translated, count: lowStock }
      if (item.to === '/seller/reviews') {
        return { ...translated, count: catalog.reviews.filter((r) => r.reported).length }
      }
      return translated
    }),
  }))

  return (
    <ProtectedRoute role="seller">
      {sellerLoading ? (
        <div className="mx-auto max-w-3xl px-4 py-20 text-center text-sm text-ink-500">{t('seller.applicationLoading')}</div>
      ) : seller?.verificationStatus !== 'approved' &&
        location.pathname !== '/seller/settings' &&
        location.pathname !== '/seller/verification' ? (
        <SellerApplicationPendingPage seller={seller} />
      ) : (
        <DashboardShell roleLabel={t('seller.role')} navGroups={groups} notificationUserId={user?.id ?? 0} />
      )}
    </ProtectedRoute>
  )
}
