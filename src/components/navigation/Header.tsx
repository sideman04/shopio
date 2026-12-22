import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, NavLink, useLocation } from 'react-router-dom'
import { AnimatePresence, motion } from 'motion/react'
import {
  ChevronDown,
  Heart,
  HeartHandshake,
  Home,
  LayoutDashboard,
  LayoutGrid,
  LogOut,
  Menu,
  Package,
  Search,
  ShoppingCart,
  Store,
  Truck,
  User,
  X,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import type { Category } from '@/types'
import { Button } from '@/components/ui/Button'
import { Drawer } from '@/components/ui/Drawer'
import { Dropdown } from '@/components/ui/Dropdown'
import { Avatar } from '@/components/ui/Avatar'
import { Logo } from './Logo'
import { NotificationBell } from './NotificationBell'
import { SearchBar } from './SearchBar'
import { useCartCount } from '@/context/cartStore'
import { useWishlistCount } from '@/context/wishlistStore'
import { homeRouteForRole, useActiveRole, useAuthStore, useIsAuthenticated } from '@/context/authStore'
import { toast } from '@/context/uiStore'
import { useCategories } from '@/context/catalogStore'
import { LanguageSwitcher } from '@/components/i18n/LanguageSwitcher'
import { ThemeSelector } from '@/components/navigation/ThemeSelector'
import { errorMessage } from '@/services/apiClient'

const NAV = [
  { key: 'home', to: '/' },
  { key: 'shop', to: '/shop' },
  { key: 'categories', to: '/categories' },
  { key: 'about', to: '/about' },
  { key: 'contact', to: '/contact' },
] as const

const MOBILE_NAV = [
  { key: 'home', to: '/', icon: Home },
  { key: 'shop', to: '/shop', icon: Store },
  { key: 'categories', to: '/categories', icon: LayoutGrid },
  { key: 'wishlist', to: '/wishlist', icon: Heart },
  { key: 'cart', to: '/cart', icon: ShoppingCart },
] as const

function MobileCategoryGroup({ category, categories, depth = 0 }: {
  category: Category
  categories: Category[]
  depth?: number
}) {
  const children = categories.filter((candidate) => candidate.parentId === category.id)
  return (
    <details className="group">
      <summary
        className="flex cursor-pointer list-none items-center justify-between rounded-lg px-3 py-2 text-sm text-ink-600 hover:bg-ink-50 hover:text-ink"
        style={{ paddingLeft: `${12 + depth * 12}px` }}
      >
        <Link to={`/categories/${category.slug}`} onClick={(event) => event.stopPropagation()}>
          {category.name}
        </Link>
        {children.length > 0 && <ChevronDown className="h-4 w-4 transition-transform group-open:rotate-180" />}
      </summary>
      {children.length > 0 && (
        <div className="ml-2 border-l border-ink-200 pl-1">
          {children.map((child) => (
            <MobileCategoryGroup key={child.id} category={child} categories={categories} depth={depth + 1} />
          ))}
        </div>
      )}
    </details>
  )
}

/**
 * Storefront header.
 *
 * On large screens the navigation, inline search and account actions share one
 * row. Below `lg` the links collapse into a drawer and the search moves into a
 * toggleable row so nothing overflows.
 */
export function Header() {
  const { t } = useTranslation()
  const [mobileOpen, setMobileOpen] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  const [scrolled, setScrolled] = useState(false)
  const cartCount = useCartCount()
  const wishlistCount = useWishlistCount()
  const authenticated = useIsAuthenticated()
  const user = useAuthStore((s) => s.session?.user ?? null)
  const role = useActiveRole()
  const logout = useAuthStore((s) => s.logout)
  const categories = useCategories()
  const location = useLocation()

  const hasSeller = Boolean(user?.roles.includes('seller'))
  const ordersRoute =
    role === 'admin' ? '/admin/orders' : role === 'seller' ? '/seller/orders' : '/account/orders'
  const notificationsHref =
    role === 'admin' ? '/admin/inbox' : role === 'seller' ? '/seller/notifications' : '/account/notifications'

  // Close transient UI whenever the route changes.
  useEffect(() => {
    setMobileOpen(false)
    setSearchOpen(false)
  }, [location.pathname, location.search])

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  const handleLogout = async () => {
    try {
      await logout()
      toast.success(t('common.toasts.signedOutTitle'), t('common.toasts.signedOutDescription'))
    } catch (error) {
      toast.error('Could not sign out', errorMessage(error))
    }
  }

  return (
    <>
      {/* Announcement strip */}
      <div className="bg-ink text-white">
        <div className="container-page flex h-9 items-center justify-center gap-2 text-xs">
          <Truck className="h-3.5 w-3.5 shrink-0 text-gold-400" aria-hidden="true" />
          <span className="truncate">{t('nav.freeDelivery')}</span>
        </div>
      </div>

      <motion.header
        className={cn(
          'sticky top-0 z-50 border-b bg-white',
          scrolled ? 'border-ink-200' : 'border-transparent',
        )}
        animate={{ boxShadow: scrolled ? '0 4px 16px -12px rgba(17, 17, 17, 0.28)' : '0 0 0 rgba(17, 17, 17, 0)' }}
        transition={{ duration: 0.22, ease: 'easeOut' }}
      >
        <div className="container-page">
          <div className="flex h-16 items-center gap-3 lg:h-[72px]">
            {/* Mobile menu trigger */}
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label={t('nav.openMenu')}
              className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-ink transition hover:bg-ink-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink/70 lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>

            <Logo />

            {/* Desktop navigation */}
            <nav aria-label={t('common.aria.mainNavigation')} className="ml-6 hidden items-center gap-1 lg:flex">
              {NAV.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.to === '/'}
                  className={({ isActive }) =>
                    cn(
                      'relative rounded-lg px-3 py-2 text-sm font-medium transition-colors after:absolute after:inset-x-3 after:bottom-1 after:h-0.5 after:rounded-full after:bg-gold-500 after:opacity-0 after:transition-opacity',
                      isActive ? 'text-ink after:opacity-100' : 'text-ink-600 hover:bg-ink-50 hover:text-ink',
                    )
                  }
                >
                  {t(`nav.${item.key}`)}
                </NavLink>
              ))}
              {authenticated && user?.roles.includes('customer') && (
                <NavLink
                  to="/following"
                  className={({ isActive }) =>
                    cn(
                      'rounded-lg px-3 py-2 text-sm font-medium transition-colors',
                      isActive ? 'text-ink' : 'text-ink-600 hover:bg-ink-50 hover:text-ink',
                    )
                  }
                >
                  {t('nav.following')}
                </NavLink>
              )}
            </nav>

            {/* Desktop search */}
            <div className="ml-auto hidden max-w-md flex-1 md:block">
              <SearchBar size="sm" />
            </div>

            {/* Actions */}
            <div className={cn('flex items-center gap-0.5 md:gap-1', 'ml-auto md:ml-2')}>
              <button
                type="button"
                onClick={() => setSearchOpen((v) => !v)}
                aria-label={searchOpen ? t('nav.closeSearch') : t('nav.openSearch')}
                aria-expanded={searchOpen}
                className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-ink transition hover:bg-ink-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink/70 md:hidden"
              >
                {searchOpen ? <X className="h-5 w-5" /> : <Search className="h-5 w-5" />}
              </button>

              <span className="hidden sm:inline-flex">
                <LanguageSwitcher variant="compact" />
              </span>
              <span className="hidden sm:inline-flex">
                <ThemeSelector />
              </span>

              {authenticated && user && (
                <NotificationBell userId={user.id} notificationsHref={notificationsHref} poll />
              )}

              {/* Account */}
              <Dropdown
                label={t('nav.accountMenu')}
                align="right"
                trigger={
                  <span className="inline-flex h-10 items-center gap-2 rounded-lg px-2 text-ink transition hover:bg-ink-100">
                    {authenticated && user ? (
                      <Avatar name={user.fullName} src={user.avatarUrl} size="sm" />
                    ) : (
                      <User className="h-5 w-5" />
                    )}
                    <span className="hidden text-sm font-medium lg:inline">
                      {authenticated && user ? user.fullName.split(' ')[0] : t('nav.account')}
                    </span>
                    <ChevronDown className="hidden h-3.5 w-3.5 text-ink-400 lg:inline" />
                  </span>
                }
                items={
                  authenticated
                    ? [
                        { label: t('nav.dashboard'), to: homeRouteForRole(role), icon: <LayoutDashboard className="h-4 w-4" /> },
                        { label: t('nav.myOrders'), to: ordersRoute, icon: <Package className="h-4 w-4" /> },
                        { label: t('nav.wishlist'), to: '/wishlist', icon: <Heart className="h-4 w-4" /> },
                        ...(user?.roles.includes('customer')
                          ? [{ label: t('nav.following'), to: '/following', icon: <HeartHandshake className="h-4 w-4" /> }]
                          : []),
                        hasSeller
                          ? { label: t('nav.sellerDashboard'), to: '/seller/dashboard', icon: <Store className="h-4 w-4" />, divider: true }
                          : { label: t('nav.becomeSeller'), to: '/seller/register', icon: <Store className="h-4 w-4" />, divider: true },
                        { label: t('nav.signOut'), onClick: handleLogout, icon: <LogOut className="h-4 w-4" />, tone: 'danger' as const, divider: true },
                      ]
                    : [
                        { label: t('nav.signIn'), to: '/login', icon: <User className="h-4 w-4" /> },
                        { label: t('nav.createAccount'), to: '/register' },
                        { label: t('footer.sellOn'), to: '/become-a-seller', icon: <Store className="h-4 w-4" />, divider: true },
                      ]
                }
              />

              {/* Wishlist */}
              <Link
                to="/wishlist"
                aria-label={t('nav.wishlistCount', { count: wishlistCount })}
                className="relative hidden h-10 w-10 items-center justify-center rounded-lg text-ink transition hover:bg-ink-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink/70 md:inline-flex"
              >
                <Heart className="h-5 w-5" />
                {wishlistCount > 0 && <CountBadge count={wishlistCount} />}
              </Link>

              {/* Cart */}
              <Link
                to="/cart"
                aria-label={t('nav.cartCount', { count: cartCount })}
                className="relative hidden h-10 w-10 items-center justify-center rounded-lg text-ink transition hover:bg-ink-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink/70 md:inline-flex"
              >
                <ShoppingCart className="h-5 w-5" />
                {cartCount > 0 && <CountBadge count={cartCount} />}
              </Link>

              {/* Sell Now — the seller entry point */}
              <Button to="/become-a-seller" variant="gold" size="sm" className="ml-1 hidden lg:inline-flex">
                <Store className="h-4 w-4" />
                {t('nav.sell')}
              </Button>
            </div>
          </div>

          {/* Collapsible mobile search row */}
          <AnimatePresence initial={false}>
            {searchOpen && (
              <motion.div
                className="pb-3 md:hidden"
                initial={{ opacity: 0, height: 0, y: -4 }}
                animate={{ opacity: 1, height: 'auto', y: 0 }}
                exit={{ opacity: 0, height: 0, y: -4 }}
                transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
              >
                <SearchBar autoFocus onSubmitted={() => setSearchOpen(false)} />
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </motion.header>

      {/* Mobile navigation drawer */}
      <Drawer open={mobileOpen} onClose={() => setMobileOpen(false)} title={t('nav.menu')} side="left" width="sm">
        <div className="mb-4 flex items-center gap-3 border-b border-ink-200 pb-4">
          <Logo className="shrink-0" />
          {authenticated && user ? (
            <div className="flex min-w-0 items-center gap-2.5">
              <Avatar name={user.fullName} src={user.avatarUrl} size="sm" />
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-ink">{user.fullName}</p>
                <p className="truncate text-xs text-ink-500">{user.email}</p>
              </div>
            </div>
          ) : (
            <p className="text-sm text-ink-500">{t('nav.account')}</p>
          )}
        </div>
        <nav aria-label={t('common.aria.mobileNavigation')} className="flex flex-col gap-1">
          {NAV.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === '/'}
              className={({ isActive }) =>
                cn(
                  'rounded-lg px-3 py-3 text-base font-medium transition-colors',
                  isActive ? 'bg-ink-50 text-ink' : 'text-ink-700 hover:bg-ink-50',
                )
              }
            >
              {t(`nav.${item.key}`)}
            </NavLink>
          ))}
          {authenticated && user?.roles.includes('customer') && (
            <NavLink
              to="/following"
              className={({ isActive }) =>
                cn(
                  'rounded-lg px-3 py-3 text-base font-medium transition-colors',
                  isActive ? 'bg-ink-50 text-ink' : 'text-ink-700 hover:bg-ink-50',
                )
              }
            >
              {t('nav.following')}
            </NavLink>
          )}
        </nav>

        <div className="mt-5 border-t border-ink-200 pt-4">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-400">{t('language.menuLabel')}</p>
          <LanguageSwitcher align="left" />
        </div>

        <div className="mt-5 border-t border-ink-200 pt-4">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-400">{t('theme.selectTheme')}</p>
          <ThemeSelector showLabel align="left" />
        </div>

        <div className="mt-6 border-t border-ink-200 pt-5">
          <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-ink-400">{t('nav.shopByCategory')}</p>
          <div className="flex flex-col gap-1">
            {categories.filter((category) => category.parentId === null).map((category) => {
              return <MobileCategoryGroup key={category.id} category={category} categories={categories} />
            })}
          </div>
        </div>

        <div className="mt-6 space-y-2 border-t border-ink-200 pt-5">
          <Button to="/sell" fullWidth>
            <Store className="h-4 w-4" />
            {t('nav.sell')}
          </Button>
          {authenticated ? (
            <>
              {user?.roles.includes('customer') && (
                <Button to="/following" variant="outline" fullWidth>
                  {t('nav.following')}
                </Button>
              )}
              <Button to={homeRouteForRole(role)} variant="outline" fullWidth>
                {t('nav.myAccount')}
              </Button>
              <Button
                variant="ghost"
                fullWidth
                onClick={() => {
                  handleLogout()
                  setMobileOpen(false)
                }}
              >
                {t('nav.signOut')}
              </Button>
            </>
          ) : (
            <div className="grid grid-cols-2 gap-2">
              <Button to="/login" variant="outline" fullWidth>
                {t('nav.signIn')}
              </Button>
              <Button to="/register" variant="secondary" fullWidth>
                {t('nav.register')}
              </Button>
            </div>
          )}
        </div>
      </Drawer>

      <nav
        aria-label={t('common.aria.mobileNavigation')}
        className="fixed inset-x-0 bottom-0 z-40 border-t border-ink-200 bg-white/95 px-1 pb-[env(safe-area-inset-bottom)] shadow-[0_-8px_24px_rgba(17,17,17,0.08)] backdrop-blur md:hidden"
      >
        <div className="mx-auto grid max-w-lg grid-cols-5">
          {MOBILE_NAV.map((item) => {
            const Icon = item.icon
            const count = item.key === 'wishlist' ? wishlistCount : item.key === 'cart' ? cartCount : 0
            const label =
              item.key === 'wishlist'
                ? t('nav.wishlistCount', { count })
                : item.key === 'cart'
                  ? t('nav.cartCount', { count })
                  : t(`nav.${item.key}`)

            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                aria-label={label}
                className={({ isActive }) =>
                  cn(
                    'flex min-h-16 flex-col items-center justify-center gap-1 px-1 pt-1 text-[10px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ink/70',
                    isActive ? 'text-gold-700' : 'text-ink-500 hover:text-ink',
                  )
                }
              >
                <span className="relative">
                  <Icon className="h-5 w-5" aria-hidden="true" />
                  {count > 0 && <CountBadge count={count} />}
                </span>
                <span className="truncate">{t(`nav.${item.key}`)}</span>
              </NavLink>
            )
          })}
        </div>
      </nav>
    </>
  )
}

function CountBadge({ count }: { count: number }) {
  return (
    <motion.span
      aria-hidden="true"
      className="absolute -right-0.5 -top-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-ink px-1 text-[11px] font-semibold text-white"
      key={count}
      initial={{ scale: 0.7, opacity: 0 }}
      animate={{ scale: 1, opacity: 1 }}
      transition={{ type: 'spring', stiffness: 440, damping: 26 }}
    >
      {count > 99 ? '99+' : count}
    </motion.span>
  )
}
