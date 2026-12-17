import {
  Activity,
  Database,
  Gauge,
  LayoutDashboard,
  ScrollText,
  ShieldCheck,
  Users,
} from 'lucide-react'
import { ProtectedRoute } from '@/components/auth/ProtectedRoute'
import { DashboardShell, type NavGroup } from './DashboardShell'
import { useAuthStore } from '@/context/authStore'

const NAV: NavGroup[] = [
  {
    label: 'Overview',
    items: [
      { label: 'Dashboard', to: '/super-admin', icon: LayoutDashboard, end: true },
    ],
  },
  {
    label: 'System operations',
    items: [
      { label: 'System monitoring', to: '/super-admin/monitoring', icon: Gauge },
      { label: 'System logs', to: '/super-admin/logs', icon: ScrollText },
      { label: 'Database', to: '/super-admin/database', icon: Database },
    ],
  },
  {
    label: 'Security',
    items: [
      { label: 'Security center', to: '/super-admin/security', icon: ShieldCheck },
      { label: 'Audit trail', to: '/super-admin/audit', icon: Activity },
    ],
  },
  {
    label: 'Administration',
    items: [
      { label: 'Administrators', to: '/super-admin/administrators', icon: Users },
    ],
  },
]

export function SuperAdminLayout() {
  const user = useAuthStore((state) => state.session?.user ?? null)
  return (
    <ProtectedRoute role="super_admin">
      <DashboardShell
        roleLabel="Super Administrator"
        navGroups={NAV}
        notificationUserId={user?.id ?? 1}
      />
    </ProtectedRoute>
  )
}
