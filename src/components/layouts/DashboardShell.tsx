import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import {
  Bell,
  ChevronDown,
  ExternalLink,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  type LucideIcon,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { Drawer } from '@/components/ui/Drawer'
import { Dropdown } from '@/components/ui/Dropdown'
import { Avatar } from '@/components/ui/Avatar'
import { Badge } from '@/components/ui/Badge'
import { Toaster } from '@/components/ui/Toaster'
import { SearchBar } from '@/components/navigation/SearchBar'
import { Logo } from '@/components/navigation/Logo'
import { NotificationBell } from '@/components/navigation/NotificationBell'
import { CookieSettingsButton } from '@/components/privacy/CookieSettingsButton'
import { homeRouteForRole, useActiveRole, useAuthStore } from '@/context/authStore'
import { toast } from '@/context/uiStore'
import { LanguageSwitcher } from '@/components/i18n/LanguageSwitcher'
import { ThemeSelector } from '@/components/navigation/ThemeSelector'
import { PageTransition } from './PageTransition'
import { errorMessage } from '@/services/apiClient'
import { accountService } from '@/services'

export interface NavItem {
  label: string
  to: string
  icon: LucideIcon
  end?: boolean
  /** Live count rendered as a badge. */
  count?: number
}

export interface NavGroup {
  label?: string
  items: NavItem[]
}

interface DashboardShellProps {
  /** Short role label shown above the nav, e.g. "Seller centre". */
  roleLabel: string
  navGroups: NavGroup[]
  /** Notification user id for the bell. */
  notificationUserId: number
  children?: React.ReactNode
}

const SIDEBAR_STORAGE_KEY = 'ragize.sidebarCollapsed'

function readCollapsedPreference(): boolean {
  try {
    return window.localStorage.getItem(SIDEBAR_STORAGE_KEY) === 'true'
  } catch {
    return false
  }
}

/**
 * Shared chrome for the customer, seller and admin areas.
 *
 * Desktop (`lg+`): persistent sidebar with the official Ragize logo, role
 * identity, grouped navigation and a collapse toggle (icon rail) whose
 * preference is remembered. The gold bar marks the active item and counts
 * render as gold badges. Below `lg`: compact sticky top bar with logo,
 * hamburger, notification bell and account menu, plus a left drawer.
 * Provides the notification bell, account menu and storefront link so all
 * three dashboards behave identically.
 */
export function DashboardShell({ roleLabel, navGroups, notificationUserId, children }: DashboardShellProps) {
  const { t } = useTranslation()
  const [mobileNavOpen, setMobileNavOpen] = useState(false)
  const [collapsed, setCollapsed] = useState<boolean>(() =>
    typeof window === 'undefined' ? false : readCollapsedPreference(),
  )
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const user = useAuthStore((s) => s.session?.user ?? null)
  const logout = useAuthStore((s) => s.logout)
  const role = useActiveRole()
  const notificationsHref =
    role === 'seller' ? '/seller/notifications' : role === 'admin' ? '/admin/inbox' : '/account/notifications'

  const visibleNav = navGroups
    .map((group) => ({ ...group, items: group.items.filter(Boolean) }))
    .filter((group) => group.items.length > 0)

  useEffect(() => {
    setMobileNavOpen(false)
  }, [pathname])

  useEffect(() => {
    try {
      window.localStorage.setItem(SIDEBAR_STORAGE_KEY, String(collapsed))
    } catch {
      // Storage unavailable (private mode): collapse simply won't persist.
    }
  }, [collapsed])

  useEffect(() => {
    if (!user || notificationUserId <= 0) return
    const poll = () => {
      if (document.visibilityState !== 'visible') return
      void accountService.pollNotifications(notificationUserId).catch((error: unknown) => {
        console.warn('[notifications] Unable to refresh in-app notifications.', error)
      })
    }
    const timer = window.setInterval(poll, 45_000)
    document.addEventListener('visibilitychange', poll)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', poll)
    }
  }, [notificationUserId, user])

  const handleLogout = async () => {
    try {
      await logout()
      toast.success(t('common.toasts.signedOutTitle'), t('common.toasts.signedOutDescription'))
      navigate('/')
    } catch (error) {
      toast.error('Could not sign out', errorMessage(error))
    }
  }

  /** Navigation list. `rail` = collapsed desktop icon rail (labels hidden). */
  const renderNav = (rail: boolean) => (
    <nav aria-label={t('dashboard.navigationLabel', { role: roleLabel })} className="space-y-5">
      {visibleNav.map((group, index) => (
        <div key={group.label ?? index}>
          {group.label && !rail && (
            <p className="mb-2 px-3 text-[11px] font-semibold uppercase tracking-wider text-ink-400">{group.label}</p>
          )}
          {group.label && rail && <div className="mx-3 mb-2 h-px bg-ink-100" aria-hidden="true" />}
          <ul className="space-y-0.5">
            {group.items.map((item) => (
              <li key={item.to}>
                <NavLink
                  to={item.to}
                  end={item.end}
                  title={rail ? item.label : undefined}
                  aria-label={rail ? item.label : undefined}
                  className={({ isActive }) =>
                    cn(
                      'dashboard-nav-link relative flex items-center rounded-lg text-sm font-medium transition-colors',
                      rail ? 'h-11 w-11 justify-center px-0' : 'gap-3 px-3 py-2.5',
                      isActive
                        ? 'bg-ink text-white shadow-card'
                        : 'text-ink-600 hover:bg-ink-100 hover:text-ink',
                    )
                  }
                >
                  {({ isActive }) => (
                    <>
                      {/* Gold active indicator */}
                      <span
                        aria-hidden="true"
                        className={cn(
                          'absolute left-0 top-1/2 h-5 w-1 -translate-y-1/2 rounded-r-full bg-gold-500 transition-opacity',
                          isActive ? 'opacity-100' : 'opacity-0',
                        )}
                      />
                      <item.icon className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
                      {!rail && <span className="flex-1 truncate">{item.label}</span>}
                      {!rail && item.count != null && item.count > 0 && (
                        <span className="rounded-full bg-gold-500 px-1.5 py-0.5 text-[11px] font-bold leading-none text-ink">
                          {item.count > 99 ? '99+' : item.count}
                        </span>
                      )}
                      {rail && item.count != null && item.count > 0 && (
                        <span
                          aria-hidden="true"
                          className="absolute right-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-gold-500 px-0.5 text-[9px] font-bold leading-none text-ink"
                        >
                          {item.count > 99 ? '99' : item.count}
                        </span>
                      )}
                    </>
                  )}
                </NavLink>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  )

  const sidebarFooterLink =
    'flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-ink-600 transition-colors hover:bg-ink-100 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink/70'

  return (
    <div className="min-h-screen bg-ink-50/60">
      <a
        href="#dashboard-main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-[100] focus:rounded-lg focus:bg-ink focus:px-4 focus:py-2 focus:text-sm focus:text-white"
      >
        {t('dashboard.skipToContent')}
      </a>

      {/* Desktop sidebar — collapsible to an icon rail */}
      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-40 hidden flex-col border-r border-ink-200 bg-white transition-[width] duration-200 ease-brand lg:flex',
          collapsed ? 'w-[84px]' : 'w-64',
        )}
      >
        <div
          className={cn(
            'flex h-[68px] shrink-0 items-center border-b border-ink-200',
            collapsed ? 'justify-center px-2' : 'px-5',
          )}
        >
          <Logo />
        </div>

        <div className={cn('border-b border-ink-200', collapsed ? 'px-2 py-3' : 'px-5 py-3')}>
          {collapsed ? (
            <div className="flex justify-center" title={user?.fullName ?? roleLabel}>
              <Avatar name={user?.fullName ?? t('dashboard.guest')} src={user?.avatarUrl} size="sm" />
            </div>
          ) : (
            <>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-gold-700">{roleLabel}</p>
              {user && <p className="mt-0.5 truncate text-sm font-medium text-ink">{user.fullName}</p>}
              {user && <p className="truncate text-xs text-ink-500">{user.email}</p>}
            </>
          )}
        </div>

        <div className={cn('nice-scroll flex-1 overflow-y-auto py-4', collapsed ? 'px-2.5' : 'px-3')}>{renderNav(collapsed)}</div>

        <div className={cn('shrink-0 border-t border-ink-200 py-2', collapsed ? 'px-2.5' : 'px-3')}>
          <button
            type="button"
            onClick={() => setCollapsed((v) => !v)}
            aria-expanded={!collapsed}
            aria-label={collapsed ? t('dashboard.expandSidebar') : t('dashboard.collapseSidebar')}
            title={collapsed ? t('dashboard.expandSidebar') : t('dashboard.collapseSidebar')}
            className={cn(sidebarFooterLink, 'w-full', collapsed && 'justify-center px-0')}
          >
            {collapsed ? (
              <PanelLeftOpen className="h-[18px] w-[18px]" aria-hidden="true" />
            ) : (
              <>
                <PanelLeftClose className="h-[18px] w-[18px]" aria-hidden="true" />
                <span className="flex-1 text-left">{t('dashboard.collapseSidebar')}</span>
              </>
            )}
          </button>
          {!collapsed && (
            <>
              <CookieSettingsButton className={cn(sidebarFooterLink, 'mb-0.5 w-full')} />
              <Link to="/" className={sidebarFooterLink}>
                <ExternalLink className="h-[18px] w-[18px]" aria-hidden="true" />
                {t('dashboard.viewStorefront')}
              </Link>
            </>
          )}
          {collapsed && (
            <Link to="/" className={cn(sidebarFooterLink, 'justify-center px-0')} aria-label={t('dashboard.viewStorefront')} title={t('dashboard.viewStorefront')}>
              <ExternalLink className="h-[18px] w-[18px]" aria-hidden="true" />
            </Link>
          )}
        </div>
      </aside>

      <div className={cn('transition-[padding] duration-200 ease-brand', collapsed ? 'lg:pl-[84px]' : 'lg:pl-64')}>
        {/* Top bar */}
        <header className="sticky top-0 z-30 border-b border-ink-200 bg-white/95 shadow-header backdrop-blur">
          <div className="flex h-[68px] items-center gap-1.5 px-3 sm:gap-3 sm:px-5">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label={t('dashboard.openNavigation')}
              aria-expanded={mobileNavOpen}
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-ink transition hover:bg-ink-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink/70 lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>

            {/* Official logo in the mobile/tablet top bar (sidebar hidden below lg) */}
            <div className="shrink-0 lg:hidden">
              <Logo />
            </div>

            <div className="hidden min-w-0 flex-1 md:block">
              <div className="max-w-md">
                <SearchBar size="sm" />
              </div>
              <span className="sr-only">{roleLabel}</span>
            </div>

            <div className="ml-auto flex items-center gap-0.5 sm:gap-1">
              <Link
                to="/"
                className="mr-1 hidden items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-ink-600 transition hover:bg-ink-100 hover:text-ink xl:inline-flex"
              >
                <ExternalLink className="h-4 w-4" aria-hidden="true" />
                {t('dashboard.storefront')}
              </Link>

              <LanguageSwitcher variant="compact" />
              <ThemeSelector />

              <NotificationBell userId={notificationUserId} notificationsHref={notificationsHref} />

              {/* Account */}
              <Dropdown
                label={t('dashboard.accountMenu')}
                align="right"
                menuClassName="w-64"
                trigger={
                  <span className="inline-flex h-11 items-center gap-2 rounded-lg px-1.5 text-ink transition hover:bg-ink-100 sm:h-10">
                    <Avatar name={user?.fullName ?? t('dashboard.guest')} src={user?.avatarUrl} size="sm" />
                    <span className="hidden max-w-[10rem] truncate text-sm font-medium lg:inline">
                      {user?.fullName?.split(' ')[0] ?? t('dashboard.guest')}
                    </span>
                    <ChevronDown className="hidden h-3.5 w-3.5 text-ink-400 lg:inline" />
                  </span>
                }
                items={[
                  { label: t('nav.myAccount'), to: homeRouteForRole(role) },
                  { label: t('dashboard.storefront'), to: '/' },
                  { label: t('dashboard.notifications'), to: notificationsHref, icon: <Bell className="h-4 w-4" /> },
                  ...(role === 'seller'
                    ? [{ label: t('dashboard.storeSettings'), to: '/seller/settings', icon: <Settings className="h-4 w-4" /> }]
                    : []),
                  ...(role === 'admin'
                    ? [{ label: t('dashboard.platformSettings'), to: '/admin/settings', icon: <Settings className="h-4 w-4" /> }]
                    : []),
                  { label: t('dashboard.signOut'), onClick: handleLogout, icon: <LogOut className="h-4 w-4" />, tone: 'danger' as const, divider: true },
                ]}
              />
            </div>
          </div>
        </header>

        <main id="dashboard-main" className="mx-auto w-full max-w-[1440px] px-3 py-4 sm:px-6 sm:py-5 lg:py-7">
          <PageTransition>{children ?? <Outlet />}</PageTransition>
        </main>
      </div>

      {/* Mobile navigation drawer */}
      <Drawer open={mobileNavOpen} onClose={() => setMobileNavOpen(false)} title={roleLabel} side="left" width="sm">
        <div className="mb-4 flex items-center gap-3 border-b border-ink-200 pb-4">
          <Logo className="shrink-0" />
          {user && (
            <div className="flex min-w-0 items-center gap-3">
              <Avatar name={user.fullName} src={user.avatarUrl} size="md" />
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-ink">{user.fullName}</p>
                <p className="truncate text-xs text-ink-500">{user.email}</p>
              </div>
            </div>
          )}
        </div>
        {renderNav(false)}
        <div className="mt-6 border-t border-ink-200 pt-4">
          <div className="mb-3">
            <p className="mb-2 px-3 text-xs font-semibold uppercase tracking-wide text-ink-400">
              {t('theme.selectTheme')}
            </p>
            <ThemeSelector showLabel align="left" />
          </div>
          <CookieSettingsButton className={cn(sidebarFooterLink, 'mb-1 w-full')} />
          <Link to="/" className={sidebarFooterLink}>
            <ExternalLink className="h-[18px] w-[18px]" aria-hidden="true" />
            {t('dashboard.viewStorefront')}
          </Link>
        </div>
        <div className="mt-4">
          <Badge tone="neutral">{t('dashboard.signedIn')}</Badge>
        </div>
      </Drawer>

      <Toaster />
    </div>
  )
}
