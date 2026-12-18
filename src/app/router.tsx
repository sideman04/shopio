import { Component, lazy, Suspense } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import { BrandLoader } from '@/components/ui/BrandLoader'
import i18n from '@/i18n'

/* Layouts */
import { ProtectedRoute, RequireAuth } from '@/components/auth/ProtectedRoute'
import { StorefrontLayout } from '@/components/layouts/StorefrontLayout'
import { AuthLayout } from '@/components/layouts/AuthLayout'
import { CustomerLayout } from '@/components/layouts/CustomerLayout'
import { SellerLayout } from '@/components/layouts/SellerLayout'
import { AdminLayout } from '@/components/layouts/AdminLayout'
import { SuperAdminLayout } from '@/components/layouts/SuperAdminLayout'

/* Pages are fetched as their routes are visited and then cached by the worker. */
const HomePage = lazy(() => import('@/pages/storefront/HomePage'))
const NewsletterUnsubscribePage = lazy(() => import('@/pages/storefront/NewsletterUnsubscribePage'))
const ShopPage = lazy(() => import('@/pages/storefront/ShopPage'))
const CategoriesPage = lazy(() => import('@/pages/storefront/CategoriesPage'))
const CategoryDetailPage = lazy(() => import('@/pages/storefront/CategoryDetailPage'))
const ProductDetailPage = lazy(() => import('@/pages/storefront/ProductDetailPage'))
const SearchPage = lazy(() => import('@/pages/storefront/SearchPage'))
const StorePage = lazy(() => import('@/pages/storefront/StorePage'))
const FollowingFeedPage = lazy(() => import('@/pages/storefront/FollowingFeedPage'))
const WishlistPage = lazy(() => import('@/pages/storefront/WishlistPage'))
const ComparePage = lazy(() => import('@/pages/storefront/ComparePage'))
const CartPage = lazy(() => import('@/pages/storefront/CartPage'))
const CheckoutPage = lazy(() => import('@/pages/storefront/CheckoutPage'))
const OrderConfirmationPage = lazy(() => import('@/pages/storefront/OrderConfirmationPage'))
const PaymentPage = lazy(() => import('@/pages/storefront/PaymentPage'))
const AboutPage = lazy(() => import('@/pages/storefront/AboutPage'))
const ContactPage = lazy(() => import('@/pages/storefront/ContactPage'))
const LoginPage = lazy(() => import('@/pages/auth/LoginPage'))
const RegisterPage = lazy(() => import('@/pages/auth/RegisterPage'))
const ForgotPasswordPage = lazy(() => import('@/pages/auth/ForgotPasswordPage'))
const ResetPasswordPage = lazy(() => import('@/pages/auth/ResetPasswordPage'))
const VerifyEmailPage = lazy(() => import('@/pages/auth/VerifyEmailPage'))
const SellerVerifyEmailPage = lazy(() => import('@/pages/auth/SellerVerifyEmailPage'))
const EmailVerifiedPage = lazy(() => import('@/pages/auth/EmailVerifiedPage'))
const FaqPage = lazy(() => import('@/pages/legal/FaqPage'))
const ShippingReturnsPage = lazy(() => import('@/pages/legal/ShippingReturnsPage'))
const PrivacyPolicyPage = lazy(() => import('@/pages/legal/PrivacyPolicyPage'))
const CookiePolicyPage = lazy(() => import('@/pages/legal/CookiePolicyPage'))
const TermsPage = lazy(() => import('@/pages/legal/TermsPage'))
const NotFoundPage = lazy(() => import('@/pages/legal/NotFoundPage'))
const SellLandingPage = lazy(() => import('@/pages/seller/SellLandingPage'))
const SellerRegisterPage = lazy(() => import('@/pages/seller/SellerRegisterPage'))
const AccountOverviewPage = lazy(() => import('@/pages/customer/AccountOverviewPage'))
const AccountOrdersPage = lazy(() => import('@/pages/customer/AccountOrdersPage'))
const AccountOrderDetailPage = lazy(() => import('@/pages/customer/AccountOrderDetailPage'))
const AccountProfilePage = lazy(() => import('@/pages/customer/AccountProfilePage'))
const AccountAddressesPage = lazy(() => import('@/pages/customer/AccountAddressesPage'))
const AccountWishlistPage = lazy(() => import('@/pages/customer/AccountWishlistPage'))
const AccountReviewsPage = lazy(() => import('@/pages/customer/AccountReviewsPage'))
const AccountNotificationsPage = lazy(() => import('@/pages/customer/AccountNotificationsPage'))
const AccountSecurityPage = lazy(() => import('@/pages/customer/AccountSecurityPage'))
const AccountRewardsPage = lazy(() => import('@/pages/customer/AccountRewardsPage'))
const AccountReturnsPage = lazy(() => import('@/pages/customer/AccountReturnsPage'))
const AccountMessagesPage = lazy(() => import('@/pages/customer/AccountMessagesPage'))
const AccountFollowingPage = lazy(() => import('@/pages/customer/AccountFollowingPage'))
const SellerDashboardPage = lazy(() => import('@/pages/seller/SellerDashboardPage'))
const SellerProductsPage = lazy(() => import('@/pages/seller/SellerProductsPage'))
const SellerProductFormPage = lazy(() => import('@/pages/seller/SellerProductFormPage'))
const SellerBulkProductsPage = lazy(() => import('@/pages/seller/SellerBulkProductsPage'))
const SellerOrdersPage = lazy(() => import('@/pages/seller/SellerOrdersPage'))
const SellerOrderDetailPage = lazy(() => import('@/pages/seller/SellerOrderDetailPage'))
const SellerInventoryPage = lazy(() => import('@/pages/seller/SellerInventoryPage'))
const SellerAnalyticsPage = lazy(() => import('@/pages/seller/SellerAnalyticsPage'))
const SellerStorePage = lazy(() => import('@/pages/seller/SellerStorePage'))
const SellerPayoutsPage = lazy(() => import('@/pages/seller/SellerPayoutsPage'))
const SellerReviewsPage = lazy(() => import('@/pages/seller/SellerReviewsPage'))
const SellerMessagesPage = lazy(() => import('@/pages/seller/SellerMessagesPage'))
const SellerFollowersPage = lazy(() => import('@/pages/seller/SellerFollowersPage'))
const SellerSettingsPage = lazy(() => import('@/pages/seller/SellerSettingsPage'))
const AdminOverviewPage = lazy(() => import('@/pages/admin/AdminOverviewPage'))
const AdminUsersPage = lazy(() => import('@/pages/admin/AdminUsersPage'))
const AdminSellersPage = lazy(() => import('@/pages/admin/AdminSellersPage'))
const AdminProductsPage = lazy(() => import('@/pages/admin/AdminProductsPage'))
const AdminCategoriesPage = lazy(() => import('@/pages/admin/AdminCategoriesPage'))
const AdminOrdersPage = lazy(() => import('@/pages/admin/AdminOrdersPage'))
const AdminOrderDetailPage = lazy(() => import('@/pages/admin/AdminOrderDetailPage'))
const AdminTransactionsPage = lazy(() => import('@/pages/admin/AdminTransactionsPage'))
const AdminPromotionsPage = lazy(() => import('@/pages/admin/AdminPromotionsPage'))
const AdminReviewsPage = lazy(() => import('@/pages/admin/AdminReviewsPage'))
const AdminAnalyticsPage = lazy(() => import('@/pages/admin/AdminAnalyticsPage'))
const AdminBannersPage = lazy(() => import('@/pages/admin/AdminBannersPage'))
const AdminSettingsPage = lazy(() => import('@/pages/admin/AdminSettingsPage'))
const AdminActivityPage = lazy(() => import('@/pages/admin/AdminActivityPage'))
const AdminMonitoringPage = lazy(() => import('@/pages/admin/AdminMonitoringPage'))
const AdminRewardsPage = lazy(() => import('@/pages/admin/AdminRewardsPage'))
const AdminAnnouncementsPage = lazy(() => import('@/pages/admin/AdminAnnouncementsPage'))
const AdminNotificationManagementPage = lazy(() => import('@/pages/admin/AdminNotificationManagementPage'))
const SuperAdminOverviewPage = lazy(() => import('@/pages/super-admin/SuperAdminOverviewPage'))
const SuperAdminOperationsPage = lazy(() => import('@/pages/super-admin/SuperAdminOperationsPage'))

class RouteErrorBoundary extends Component<
  { children: React.ReactNode },
  { error: Error | null }
> {
  state = { error: null as Error | null }

  static getDerivedStateFromError(error: Error) {
    return { error }
  }

  componentDidCatch(error: Error) {
    console.error('[RAGIZE] Route failed to load:', error)
  }

  render() {
    if (this.state.error) {
      return (
        <div role="alert" className="container-page py-16 text-center">
          <h1 className="text-lg font-semibold text-ink">{i18n.t('errors.pageLoadTitle')}</h1>
          <p className="mt-2 text-sm text-ink-500">
            {i18n.t('errors.pageLoadDescription')}
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-5 rounded-lg bg-ink px-4 py-2 text-sm font-semibold text-white"
          >
            {i18n.t('errors.retry')}
          </button>
        </div>
      )
    }

    return this.props.children
  }
}

const routePageKeys = new WeakMap<object, string>()
let nextRoutePageKey = 0

function renderPage(Page: React.LazyExoticComponent<React.ComponentType>) {
  let key = routePageKeys.get(Page)
  if (!key) {
    key = `route-page-${++nextRoutePageKey}`
    routePageKeys.set(Page, key)
  }

  return (
    <RouteErrorBoundary key={key}>
      <Suspense fallback={<BrandLoader label={i18n.t('common.labels.loadingPage')} />}>
        <Page />
      </Suspense>
    </RouteErrorBoundary>
  )
}

/**
 * Application routes.
 *
 * The tree is deliberately split into four shells — public storefront, auth,
 * and the three role dashboards — so navigation never leaks between roles.
 * Route guards are a client-side convenience only; the backend must authorise
 * every request.
 */
export function AppRoutes() {
  return (
    <Routes>
      {/* ----------------------------- Storefront ---------------------------- */}
      <Route element={<StorefrontLayout />}>
        <Route path="/" element={renderPage(HomePage)} />
        <Route path="/newsletter/unsubscribe" element={renderPage(NewsletterUnsubscribePage)} />
        <Route path="/shop" element={renderPage(ShopPage)} />
        <Route path="/categories" element={renderPage(CategoriesPage)} />
        <Route path="/categories/:slug" element={renderPage(CategoryDetailPage)} />
        <Route path="/product/:slug" element={renderPage(ProductDetailPage)} />
        <Route path="/search" element={renderPage(SearchPage)} />
        <Route path="/store/:slug" element={renderPage(StorePage)} />
        <Route
          path="/following"
          element={<ProtectedRoute role="customer">{renderPage(FollowingFeedPage)}</ProtectedRoute>}
        />
        <Route path="/wishlist" element={renderPage(WishlistPage)} />
        <Route path="/compare" element={renderPage(ComparePage)} />
        <Route path="/cart" element={renderPage(CartPage)} />
        <Route
          path="/checkout"
          element={<RequireAuth>{renderPage(CheckoutPage)}</RequireAuth>}
        />
        <Route path="/order-confirmation/:orderId" element={renderPage(OrderConfirmationPage)} />
        <Route
          path="/payment/:orderId"
          element={<RequireAuth>{renderPage(PaymentPage)}</RequireAuth>}
        />
        <Route path="/about" element={renderPage(AboutPage)} />
        <Route path="/contact" element={renderPage(ContactPage)} />

        <Route path="/faq" element={renderPage(FaqPage)} />
        <Route path="/shipping-returns" element={renderPage(ShippingReturnsPage)} />
        <Route path="/privacy-policy" element={renderPage(PrivacyPolicyPage)} />
        <Route path="/cookie-policy" element={renderPage(CookiePolicyPage)} />
        <Route path="/terms" element={renderPage(TermsPage)} />

        {/* Seller onboarding is public */}
        <Route path="/become-a-seller" element={renderPage(SellLandingPage)} />
        <Route path="/sell" element={renderPage(SellLandingPage)} />
        <Route path="/seller/register" element={renderPage(SellerRegisterPage)} />

        {/* Fallback */}
        <Route path="*" element={renderPage(NotFoundPage)} />
      </Route>

      {/* -------------------------------- Auth ------------------------------- */}
      <Route element={<AuthLayout />}>
        <Route path="/login" element={renderPage(LoginPage)} />
        <Route path="/register" element={renderPage(RegisterPage)} />
        <Route path="/verify-email" element={renderPage(VerifyEmailPage)} />
        <Route path="/seller/verify-email" element={renderPage(SellerVerifyEmailPage)} />
        <Route path="/email-verified" element={renderPage(EmailVerifiedPage)} />
        <Route path="/forgot-password" element={renderPage(ForgotPasswordPage)} />
        <Route path="/reset-password" element={renderPage(ResetPasswordPage)} />
      </Route>

      {/* ------------------------------ Customer ----------------------------- */}
      <Route path="/account" element={<CustomerLayout />}>
        <Route index element={renderPage(AccountOverviewPage)} />
        <Route path="orders" element={renderPage(AccountOrdersPage)} />
        <Route path="orders/:id" element={renderPage(AccountOrderDetailPage)} />
        <Route path="profile" element={renderPage(AccountProfilePage)} />
        <Route path="addresses" element={renderPage(AccountAddressesPage)} />
        <Route path="wishlist" element={renderPage(AccountWishlistPage)} />
        <Route path="reviews" element={renderPage(AccountReviewsPage)} />
        <Route path="notifications" element={renderPage(AccountNotificationsPage)} />
        <Route path="rewards" element={renderPage(AccountRewardsPage)} />
        <Route path="returns" element={renderPage(AccountReturnsPage)} />
        <Route path="messages" element={renderPage(AccountMessagesPage)} />
        <Route path="following" element={renderPage(AccountFollowingPage)} />
        <Route path="messages/:conversationId" element={renderPage(AccountMessagesPage)} />
        <Route path="security" element={renderPage(AccountSecurityPage)} />
      </Route>

      {/* ------------------------------- Seller ------------------------------ */}
      <Route path="/seller" element={<SellerLayout />}>
        <Route index element={renderPage(SellerDashboardPage)} />
        <Route path="dashboard" element={renderPage(SellerDashboardPage)} />
        <Route path="products" element={renderPage(SellerProductsPage)} />
        <Route path="products/bulk" element={renderPage(SellerBulkProductsPage)} />
        <Route path="products/new" element={renderPage(SellerProductFormPage)} />
        <Route path="products/:id/edit" element={renderPage(SellerProductFormPage)} />
        <Route path="orders" element={renderPage(SellerOrdersPage)} />
        <Route path="orders/:id" element={renderPage(SellerOrderDetailPage)} />
        <Route path="inventory" element={renderPage(SellerInventoryPage)} />
        <Route path="analytics" element={renderPage(SellerAnalyticsPage)} />
        <Route path="store" element={renderPage(SellerStorePage)} />
        <Route path="payouts" element={renderPage(SellerPayoutsPage)} />
        <Route path="reviews" element={renderPage(SellerReviewsPage)} />
        <Route path="messages" element={renderPage(SellerMessagesPage)} />
        <Route path="notifications" element={renderPage(AccountNotificationsPage)} />
        <Route path="followers" element={renderPage(SellerFollowersPage)} />
        <Route path="messages/:conversationId" element={renderPage(SellerMessagesPage)} />
        <Route path="verification" element={<Navigate to="/seller/settings?tab=verification" replace />} />
        <Route path="settings" element={renderPage(SellerSettingsPage)} />
      </Route>

      {/* -------------------------------- Admin ------------------------------ */}
      <Route path="/admin" element={<AdminLayout />}>
        <Route index element={renderPage(AdminOverviewPage)} />
        <Route path="users" element={renderPage(AdminUsersPage)} />
        <Route path="sellers" element={renderPage(AdminSellersPage)} />
        <Route path="products" element={renderPage(AdminProductsPage)} />
        <Route path="categories" element={renderPage(AdminCategoriesPage)} />
        <Route path="orders" element={renderPage(AdminOrdersPage)} />
        <Route path="orders/:id" element={renderPage(AdminOrderDetailPage)} />
        <Route path="transactions" element={renderPage(AdminTransactionsPage)} />
        <Route path="promotions" element={renderPage(AdminPromotionsPage)} />
        <Route path="reviews" element={renderPage(AdminReviewsPage)} />
        <Route path="analytics" element={renderPage(AdminAnalyticsPage)} />
        <Route path="banners" element={renderPage(AdminBannersPage)} />
        <Route path="settings" element={renderPage(AdminSettingsPage)} />
        <Route path="activity" element={renderPage(AdminActivityPage)} />
        <Route path="inbox" element={renderPage(AccountNotificationsPage)} />
        <Route path="monitoring" element={renderPage(AdminMonitoringPage)} />
        <Route path="rewards" element={renderPage(AdminRewardsPage)} />
        <Route path="newsletter" element={<Navigate to="/admin/announcements" replace />} />
        <Route path="announcements" element={renderPage(AdminAnnouncementsPage)} />
        <Route path="notifications" element={renderPage(AdminNotificationManagementPage)} />
      </Route>

      {/* ---------------------------- Super Admin ----------------------------- */}
      <Route path="/super-admin" element={<SuperAdminLayout />}>
        <Route index element={renderPage(SuperAdminOverviewPage)} />
        <Route path="monitoring" element={renderPage(AdminMonitoringPage)} />
        <Route path="logs" element={renderPage(SuperAdminOperationsPage)} />
        <Route path="database" element={renderPage(SuperAdminOperationsPage)} />
        <Route path="security" element={renderPage(SuperAdminOperationsPage)} />
        <Route path="audit" element={renderPage(SuperAdminOperationsPage)} />
        <Route path="administrators" element={renderPage(SuperAdminOperationsPage)} />
      </Route>
    </Routes>
  )
}
