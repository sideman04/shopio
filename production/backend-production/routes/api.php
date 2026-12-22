<?php

declare(strict_types=1);

/**
 * API route table.
 *
 * Paths are relative to the configured `API_PREFIX` (default `/api/v1`); the
 * kernel strips the prefix before dispatch. Middleware order is outermost-first:
 *   index 0  runs first  (auth)  …  last index runs just before the controller.
 *
 * Writes use the `mw.csrf` double-submit check for cookie sessions (a no-op for
 * bearer clients, which are not forgeable cross-site). Retryable money/order
 * operations additionally use `mw.idempotency`.
 */

use Shopio\Controllers\AdminController;
use Shopio\Controllers\AuthController;
use Shopio\Controllers\CartController;
use Shopio\Controllers\CatalogController;
use Shopio\Controllers\CronController;
use Shopio\Controllers\CustomerController;
use Shopio\Controllers\CookieConsentController;
use Shopio\Controllers\DocumentController;
use Shopio\Controllers\HealthController;
use Shopio\Controllers\MediaController;
use Shopio\Controllers\MarketplaceController;
use Shopio\Controllers\MonitoringController;
use Shopio\Controllers\NotificationCampaignController;
use Shopio\Controllers\OrderController;
use Shopio\Controllers\PaymentWebhookController;
use Shopio\Controllers\PlatformSettingsController;
use Shopio\Controllers\ProductDiscoveryController;
use Shopio\Controllers\RewardsController;
use Shopio\Controllers\SellerController;
use Shopio\Controllers\SellerFollowingController;
use Shopio\Controllers\SellerProductController;
use Shopio\Controllers\SeoController;
use Shopio\Controllers\SuperAdminController;
use Shopio\Controllers\UploadController;
use Shopio\Http\Router;

return static function (Router $r): void {
    // --- Middleware shorthand -------------------------------------------------
    $auth = ['mw.auth'];
    $authCsrf = ['mw.auth', 'mw.csrf'];
    $seller = ['mw.auth', 'mw.role.seller', 'mw.csrf'];
    $approvedSeller = ['mw.auth', 'mw.role.seller', 'mw.seller.approved'];
    $approvedSellerWrite = ['mw.auth', 'mw.role.seller', 'mw.seller.approved', 'mw.csrf'];
    $admin = ['mw.auth', 'mw.role.admin', 'mw.csrf'];
    $superAdmin = ['mw.auth', 'mw.role.super_admin', 'mw.csrf'];
    $write = ['mw.ratelimit.write'];

    // --- Health / infrastructure ---------------------------------------------
    $r->get('/health', [HealthController::class, 'show']);
    $r->get('/seo/sitemap.xml', [SeoController::class, 'sitemap']);
    $r->get('/media/{path:.*}', [MediaController::class, 'show']);
    $r->post('/internal/maintenance', [CronController::class, 'run']);
    $r->post('/webhooks/payments/{provider}', [PaymentWebhookController::class, 'handle']);

    // --- Authentication -------------------------------------------------------
    $r->post('/auth/register', [AuthController::class, 'register'], ['mw.ratelimit.register']);
    $r->post('/auth/login', [AuthController::class, 'login'], ['mw.ratelimit.login']);
    $r->post('/auth/logout', [AuthController::class, 'logout'], $authCsrf);
    $r->get('/auth/me', [AuthController::class, 'me'], $auth);
    $r->post('/auth/forgot-password', [AuthController::class, 'forgotPassword'], ['mw.ratelimit.password']);
    $r->post('/auth/reset-password', [AuthController::class, 'resetPassword'], ['mw.ratelimit.password']);
    $r->post('/auth/verify-email', [AuthController::class, 'verifyEmail'], ['mw.ratelimit.password']);
    $r->post('/auth/resend-verification', [AuthController::class, 'resendVerification'], ['mw.ratelimit.password']);
    $r->post('/auth/change-password', [AuthController::class, 'changePassword'], array_merge($authCsrf, ['mw.ratelimit.password']));
    $r->post('/auth/delete-account', [AuthController::class, 'deleteAccount'], array_merge($authCsrf, ['mw.ratelimit.password']));
    $r->post('/auth/phone/verify', [AuthController::class, 'requestPhoneVerification'], $authCsrf);
    $r->post('/auth/phone/confirm', [AuthController::class, 'verifyPhone'], $authCsrf);

    // --- Privacy preferences -------------------------------------------------
    $r->post('/cookie-consents', [CookieConsentController::class, 'save'], [
        'mw.auth.optional',
        'mw.ratelimit.write',
    ]);

    // --- Public catalogue and personalization --------------------------------
    $r->post('/behavior/events', [ProductDiscoveryController::class, 'track'], ['mw.auth.optional', 'mw.ratelimit.write']);
    $r->get('/products/recommended', [ProductDiscoveryController::class, 'recommended'], ['mw.auth.optional']);
    $r->get('/products/trending', [ProductDiscoveryController::class, 'trending']);
    $r->get('/products/new-arrivals', [ProductDiscoveryController::class, 'newArrivals']);
    $r->get('/products/best-sellers', [ProductDiscoveryController::class, 'bestSellers']);
    $r->get('/products/recently-viewed', [ProductDiscoveryController::class, 'recentlyViewed'], ['mw.auth.optional']);
    $r->get('/products/{id}/frequently-bought-together', [ProductDiscoveryController::class, 'frequentlyBoughtTogether']);
    $r->get('/products/{id}/similar', [ProductDiscoveryController::class, 'similar']);
    $r->get('/customer/preferences', [ProductDiscoveryController::class, 'preferences'], $auth);
    $r->get('/customer/recommendations', [ProductDiscoveryController::class, 'recommendations'], $auth);
    $r->delete('/customer/preferences/history', [ProductDiscoveryController::class, 'clearPreferences'], $authCsrf);
    $r->get('/products', [CatalogController::class, 'products']);
    $r->get('/products/{slug}', [CatalogController::class, 'product']);
    $r->get('/products/{slug}/reviews', [CatalogController::class, 'productReviews']);
    $r->get('/categories', [CatalogController::class, 'categories']);
    $r->get('/categories/{path:.*}', [CatalogController::class, 'category']);
    $r->get('/banners', [CatalogController::class, 'banners']);
    $r->get('/storefront/settings', [PlatformSettingsController::class, 'storefront']);
    $r->get('/stores/{slug}', [CatalogController::class, 'store'], ['mw.auth.optional']);
    $r->get('/sellers/{id}/followers/count', [SellerFollowingController::class, 'count']);
    $r->get('/customers/following/feed', [SellerFollowingController::class, 'buyerFollowingFeed'], $auth);
    $r->get('/countries', [CatalogController::class, 'countries']);
    $r->get('/regions', [CatalogController::class, 'regions']);
    $r->get('/cities', [CatalogController::class, 'cities']);
    $r->get('/cities/{id}', [CatalogController::class, 'city']);

    // --- Cart -----------------------------------------------------------------
    $r->get('/cart', [CartController::class, 'show'], $auth);
    $r->post('/cart/items', [CartController::class, 'addItem'], array_merge($authCsrf, $write));
    $r->patch('/cart/items/{id}', [CartController::class, 'updateItem'], array_merge($authCsrf, $write));
    $r->put('/cart/items/{id}', [CartController::class, 'updateItem'], array_merge($authCsrf, $write));
    $r->delete('/cart/items/{id}', [CartController::class, 'removeItem'], array_merge($authCsrf, $write));
    $r->delete('/cart', [CartController::class, 'clear'], array_merge($authCsrf, $write));

    // --- Orders & checkout ----------------------------------------------------
    $r->get('/orders', [OrderController::class, 'index'], $auth);
    $r->post('/orders', [OrderController::class, 'store'], array_merge($authCsrf, ['mw.ratelimit.checkout', 'mw.idempotency']));
    $r->get('/orders/{id}', [OrderController::class, 'show'], $auth);
    $r->post('/payments/harakapay/collect', [OrderController::class, 'collectHarakaPay'], array_merge($authCsrf, $write, ['mw.ratelimit.checkout', 'mw.idempotency']));
    $r->get('/payments/{id}', [OrderController::class, 'paymentStatus'], $auth);
    $r->post('/orders/{id}/cancel', [OrderController::class, 'cancel'], array_merge($authCsrf, $write));
    $r->post('/orders/{id}/payments', [OrderController::class, 'pay'], array_merge($authCsrf, $write, ['mw.idempotency']));
    $r->get('/orders/{id}/refunds', [OrderController::class, 'refunds'], $auth);
    $r->post('/orders/{id}/refunds', [OrderController::class, 'requestRefund'], array_merge($authCsrf, $write, ['mw.idempotency']));
    $r->get('/orders/{id}/invoice', [DocumentController::class, 'customerInvoice'], $auth);
    $r->get('/orders/{id}/receipt', [DocumentController::class, 'customerReceipt'], $auth);
    $r->get('/orders/{id}/packing-slip', [DocumentController::class, 'customerPackingSlip'], $auth);
    $r->post('/orders/{id}/returns', [MarketplaceController::class, 'createReturn'], array_merge($authCsrf, $write));
    $r->get('/customer/returns', [MarketplaceController::class, 'customerReturns'], $auth);
    $r->get('/customer/returns/{id}', [MarketplaceController::class, 'customerReturn'], $auth);
    $r->get('/customer/conversations', [MarketplaceController::class, 'conversations'], $auth);
    $r->post('/conversations', [MarketplaceController::class, 'createConversation'], array_merge($authCsrf, $write));
    $r->get('/conversations/{id}', [MarketplaceController::class, 'conversation'], $auth);
    $r->post('/conversations/{id}/messages', [MarketplaceController::class, 'sendMessage'], array_merge($authCsrf, $write));
    $r->post('/conversations/{id}/messages/{messageId}/report', [MarketplaceController::class, 'reportMessage'], array_merge($authCsrf, $write));
    $r->patch('/conversations/{id}/status', [MarketplaceController::class, 'setConversationStatus'], array_merge($authCsrf, $write));

    // --- Customer account -----------------------------------------------------
    $r->get('/customers/profile', [CustomerController::class, 'profile'], $auth);
    $r->get('/customers/following', [SellerFollowingController::class, 'buyerFollowing'], $auth);
    $r->get('/customers/following/count', [SellerFollowingController::class, 'buyerFollowingCount'], $auth);
    $r->patch('/customers/profile', [CustomerController::class, 'updateProfile'], $authCsrf);
    $r->get('/customers/addresses', [CustomerController::class, 'addresses'], $auth);
    $r->post('/customers/addresses', [CustomerController::class, 'createAddress'], $authCsrf);
    $r->patch('/customers/addresses/{id}', [CustomerController::class, 'updateAddress'], $authCsrf);
    $r->delete('/customers/addresses/{id}', [CustomerController::class, 'deleteAddress'], $authCsrf);
    $r->get('/customers/rewards/wallet', [RewardsController::class, 'wallet'], $auth);
    $r->get('/customers/rewards/quote', [RewardsController::class, 'quote'], $auth);
    $r->post('/customers/rewards/redeem', [RewardsController::class, 'redeem'], array_merge($authCsrf, $write));
    $r->get('/customers/rewards/referrals', [RewardsController::class, 'referralOverview'], $auth);
    $r->get('/customers/rewards/conversions', [RewardsController::class, 'conversions'], $auth);
    $r->post('/customers/rewards/conversions', [RewardsController::class, 'createConversion'], array_merge($authCsrf, $write, ['mw.idempotency']));
    $r->get('/customers/notifications', [CustomerController::class, 'notifications'], $auth);
    $r->get('/customers/notifications/unread-count', [CustomerController::class, 'unreadNotificationCount'], $auth);
    $r->post('/customers/notifications/read-all', [CustomerController::class, 'readAllNotifications'], $authCsrf);
    $r->post('/customers/notifications/{id}/read', [CustomerController::class, 'readNotification'], $authCsrf);
    $r->delete('/customers/notifications/read', [CustomerController::class, 'clearReadNotifications'], $authCsrf);
    $r->delete('/customers/notifications/{id}', [CustomerController::class, 'deleteNotification'], $authCsrf);
    $r->get('/customers/notification-preferences', [CustomerController::class, 'notificationPreferences'], $auth);
    $r->patch('/customers/notification-preferences', [CustomerController::class, 'updateNotificationPreferences'], $authCsrf);
    $r->get('/customers/sessions', [CustomerController::class, 'sessions'], $auth);
    $r->post('/customers/sessions/revoke-others', [CustomerController::class, 'revokeOtherSessions'], $authCsrf);
    $r->delete('/customers/sessions/{id}', [CustomerController::class, 'revokeSession'], $authCsrf);
    $r->get('/customers/login-activity', [CustomerController::class, 'loginActivity'], $auth);
    $r->get('/customers/wishlist', [CustomerController::class, 'wishlist'], $auth);
    $r->post('/customers/wishlist', [CustomerController::class, 'addToWishlist'], $authCsrf);
    $r->delete('/customers/wishlist/{productId}', [CustomerController::class, 'removeFromWishlist'], $authCsrf);
    $r->put('/customers/wishlist/{productId}/alerts', [CustomerController::class, 'updateWishlistAlerts'], $authCsrf);
    $r->post('/coupons/validate', [CustomerController::class, 'validateCoupon'], $authCsrf);

    // --- Reviews & support ----------------------------------------------------
    $r->get('/products/{id}/review-eligibility', [CustomerController::class, 'reviewEligibility'], $auth);
    $r->post('/products/{id}/reviews', [CustomerController::class, 'createReview'], array_merge($authCsrf, $write));
    $r->patch('/reviews/{id}', [CustomerController::class, 'updateReview'], array_merge($authCsrf, $write));
    $r->delete('/reviews/{id}', [CustomerController::class, 'deleteReview'], array_merge($authCsrf, $write));
    $r->post('/reviews/{id}/report', [CustomerController::class, 'reportReview'], array_merge($authCsrf, $write));
    $r->post('/reviews/{id}/helpful', [CustomerController::class, 'voteReview'], array_merge($authCsrf, $write));
    $r->delete('/reviews/{id}/helpful', [CustomerController::class, 'removeReviewVote'], array_merge($authCsrf, $write));
    $r->post('/support', [CustomerController::class, 'submitSupport'], ['mw.auth.optional', 'mw.ratelimit.support']);
    $r->post('/newsletter/subscribe', [CustomerController::class, 'subscribeNewsletter'], ['mw.auth.optional', 'mw.ratelimit.support']);
    $r->post('/newsletter/unsubscribe', [CustomerController::class, 'unsubscribeNewsletter'], ['mw.ratelimit.support']);

    // --- Uploads --------------------------------------------------------------
    $r->post('/uploads/images', [UploadController::class, 'image'], array_merge($authCsrf, ['mw.ratelimit.upload']));
    $r->post('/uploads/documents', [UploadController::class, 'document'], array_merge($authCsrf, ['mw.ratelimit.upload']));

    // --- Seller: onboarding + workspace --------------------------------------
    // Registration is open to any authenticated customer (role grants happen server-side).
    $r->post('/sellers/register', [SellerController::class, 'register'], array_merge($authCsrf, $write));
    $r->get('/sellers/{id}/follow', [SellerFollowingController::class, 'status'], $auth);
    $r->post('/sellers/{id}/follow', [SellerFollowingController::class, 'follow'], array_merge($authCsrf, $write));
    $r->delete('/sellers/{id}/follow', [SellerFollowingController::class, 'unfollow'], array_merge($authCsrf, $write));
    $r->get('/sellers/followers', [SellerFollowingController::class, 'sellerFollowers'], $approvedSeller);
    $r->get('/sellers/store', [SellerController::class, 'store'], ['mw.auth', 'mw.role.seller']);
    $r->patch('/sellers/store', [SellerController::class, 'updateStore'], $seller);
    $r->get('/sellers/documents', [SellerController::class, 'documents'], ['mw.auth', 'mw.role.seller']);
    $r->post('/sellers/documents', [SellerController::class, 'uploadDocument'], $seller);
    $r->delete('/sellers/documents/{id}', [SellerController::class, 'deleteDocument'], $seller);
    $r->get('/sellers/documents/{id}/file', [SellerController::class, 'downloadDocument'], ['mw.auth', 'mw.role.seller']);
    $r->get('/sellers/preferences', [SellerController::class, 'preferences'], ['mw.auth', 'mw.role.seller']);
    $r->patch('/sellers/preferences', [SellerController::class, 'updatePreferences'], $seller);
    $r->get('/sellers/dashboard', [SellerController::class, 'dashboard'], $approvedSeller);
    $r->get('/sellers/analytics', [SellerController::class, 'analytics'], $approvedSeller);
    $r->get('/sellers/orders', [SellerController::class, 'orders'], $approvedSeller);
    $r->get('/sellers/orders/{id}', [SellerController::class, 'order'], $approvedSeller);
    $r->get('/sellers/orders/{id}/invoice', [DocumentController::class, 'sellerInvoice'], $approvedSeller);
    $r->get('/sellers/orders/{id}/packing-slip', [DocumentController::class, 'sellerPackingSlip'], $approvedSeller);
    $r->get('/sellers/reports/sales', [DocumentController::class, 'sellerSalesReport'], $approvedSeller);
    $r->get('/sellers/payouts/{id}/statement', [DocumentController::class, 'sellerPayoutStatement'], $approvedSeller);
    $r->patch('/sellers/orders/{id}/items/{itemId}', [SellerController::class, 'fulfillItem'], $approvedSellerWrite);
    $r->get('/sellers/payouts/summary', [SellerController::class, 'payoutSummary'], $approvedSeller);
    $r->get('/sellers/payouts', [SellerController::class, 'payouts'], $approvedSeller);
    $r->post('/sellers/payouts', [SellerController::class, 'requestPayout'], array_merge($approvedSellerWrite, ['mw.idempotency']));
    $r->get('/sellers/reviews', [SellerController::class, 'reviews'], $approvedSeller);
    $r->post('/sellers/reviews/{id}/reply', [SellerController::class, 'replyToReview'], $approvedSellerWrite);
    $r->get('/sellers/conversations', [MarketplaceController::class, 'conversations'], $approvedSeller);

    // --- Seller: catalogue & inventory ---------------------------------------
    $r->post('/sellers/products/bulk', [SellerProductController::class, 'bulkCreate'], array_merge($approvedSellerWrite, ['mw.ratelimit.upload', 'mw.idempotency']));
    $r->get('/sellers/products', [SellerProductController::class, 'index'], $approvedSeller);
    $r->post('/sellers/products', [SellerProductController::class, 'store'], array_merge($approvedSellerWrite, ['mw.idempotency']));
    $r->get('/sellers/products/{id}', [SellerProductController::class, 'show'], $approvedSeller);
    $r->patch('/sellers/products/{id}', [SellerProductController::class, 'update'], $approvedSellerWrite);
    $r->delete('/sellers/products/{id}', [SellerProductController::class, 'destroy'], $approvedSellerWrite);
    $r->post('/sellers/products/{id}/submit', [SellerProductController::class, 'submit'], $approvedSellerWrite);
    $r->post('/sellers/products/{id}/images', [SellerProductController::class, 'attachImage'], $approvedSellerWrite);
    $r->delete('/sellers/products/{id}/images/{imageId}', [SellerProductController::class, 'deleteImage'], $approvedSellerWrite);
    $r->post('/sellers/products/{id}/variants', [SellerProductController::class, 'createVariant'], $approvedSellerWrite);
    $r->put('/sellers/products/{id}/options', [SellerProductController::class, 'setOptions'], $approvedSellerWrite);
    $r->patch('/sellers/variants/{variantId}', [SellerProductController::class, 'updateVariant'], $approvedSellerWrite);
    $r->delete('/sellers/variants/{variantId}', [SellerProductController::class, 'deleteVariant'], $approvedSellerWrite);
    $r->get('/sellers/inventory', [SellerProductController::class, 'inventory'], $approvedSeller);
    $r->post('/sellers/inventory/adjust', [SellerProductController::class, 'adjustInventory'], $approvedSellerWrite);
    $r->patch('/sellers/inventory/threshold', [SellerProductController::class, 'setThreshold'], $approvedSellerWrite);

    // --- Admin ----------------------------------------------------------------
    $r->get('/admin/overview', [AdminController::class, 'overview'], ['mw.auth', 'mw.role.admin']);
    $r->get('/admin/newsletter', [AdminController::class, 'newsletter'], ['mw.auth', 'mw.role.admin']);
    $r->post('/admin/newsletter/campaigns', [AdminController::class, 'createNewsletterCampaign'], $admin);
    $r->get('/admin/announcements', [AdminController::class, 'announcements'], ['mw.auth', 'mw.role.admin']);
    $r->get('/admin/announcements/{id}', [AdminController::class, 'announcement'], ['mw.auth', 'mw.role.admin']);
    $r->post('/admin/announcements/preview', [AdminController::class, 'previewAnnouncement'], array_merge($admin, $write));
    $r->post(
        '/admin/announcements',
        [AdminController::class, 'createAnnouncement'],
        array_merge($admin, $write, ['mw.idempotency']),
    );
    $r->get('/admin/monitoring', [MonitoringController::class, 'show'], ['mw.auth', 'mw.role.super_admin']);
    $r->get('/admin/analytics', [AdminController::class, 'analytics'], ['mw.auth', 'mw.role.admin']);
    $r->post('/admin/rewards/adjust', [RewardsController::class, 'adjust'], $admin);
    $r->get('/admin/rewards/settings', [RewardsController::class, 'adminSettings'], ['mw.auth', 'mw.role.admin']);
    $r->put('/admin/rewards/settings', [RewardsController::class, 'updateAdminSettings'], $admin);
    $r->get('/admin/rewards/referrals', [RewardsController::class, 'adminReferrals'], ['mw.auth', 'mw.role.admin']);
    $r->get('/admin/rewards/referrals/{id}', [RewardsController::class, 'adminReferral'], ['mw.auth', 'mw.role.admin']);
    $r->patch('/admin/rewards/referrals/{id}', [RewardsController::class, 'reviewReferral'], $admin);
    $r->get('/admin/rewards/conversions', [RewardsController::class, 'adminConversions'], ['mw.auth', 'mw.role.admin']);
    $r->patch('/admin/rewards/conversions/{id}', [RewardsController::class, 'decideConversion'], $admin);
    $r->get('/admin/rewards/statistics', [RewardsController::class, 'adminStatistics'], ['mw.auth', 'mw.role.admin']);
    $r->get('/admin/rewards/export', [RewardsController::class, 'exportAdminReport'], ['mw.auth', 'mw.role.admin']);
    $r->get('/admin/users', [AdminController::class, 'users'], ['mw.auth', 'mw.role.admin']);
    $r->patch('/admin/users/{id}/status', [AdminController::class, 'updateUserStatus'], $admin);
    $r->delete('/admin/users/{id}', [AdminController::class, 'deleteUser'], $admin);
    $r->put('/admin/users/{id}/roles', [AdminController::class, 'updateUserRoles'], $admin);
    $r->get('/admin/sellers', [AdminController::class, 'sellers'], ['mw.auth', 'mw.role.admin']);
    $r->get('/admin/sellers/{id}/documents', [AdminController::class, 'sellerDocuments'], ['mw.auth', 'mw.role.admin']);
    $r->get('/admin/sellers/{id}/documents/{documentId}/file', [AdminController::class, 'downloadSellerDocument'], ['mw.auth', 'mw.role.admin']);
    $r->patch('/admin/sellers/{id}', [AdminController::class, 'verifySeller'], $admin);
    $r->delete('/admin/sellers/{id}', [AdminController::class, 'deleteSeller'], $admin);
    $r->get('/admin/products', [AdminController::class, 'products'], ['mw.auth', 'mw.role.admin']);
    $r->patch('/admin/products/{id}', [AdminController::class, 'moderateProduct'], $admin);
    $r->get('/admin/categories', [AdminController::class, 'categories'], ['mw.auth', 'mw.role.admin']);
    $r->post('/admin/categories', [AdminController::class, 'createCategory'], $admin);
    $r->patch('/admin/categories/{id}', [AdminController::class, 'updateCategory'], $admin);
    $r->delete('/admin/categories/{id}', [AdminController::class, 'deleteCategory'], $admin);
    $r->get('/admin/orders', [AdminController::class, 'orders'], ['mw.auth', 'mw.role.admin']);
    $r->get('/admin/orders/{id}', [AdminController::class, 'order'], ['mw.auth', 'mw.role.admin']);
    $r->get('/admin/orders/{id}/invoice', [DocumentController::class, 'adminInvoice'], ['mw.auth', 'mw.role.admin']);
    $r->get('/admin/orders/{id}/receipt', [DocumentController::class, 'adminReceipt'], ['mw.auth', 'mw.role.admin']);
    $r->get('/admin/orders/{id}/packing-slip', [DocumentController::class, 'adminPackingSlip'], ['mw.auth', 'mw.role.admin']);
    $r->get('/admin/orders/{id}/sellers/{sellerId}/invoice', [DocumentController::class, 'adminSellerInvoice'], ['mw.auth', 'mw.role.admin']);
    $r->get('/admin/reports/financial', [DocumentController::class, 'adminFinancialReport'], ['mw.auth', 'mw.role.admin']);
    $r->patch('/admin/orders/{id}/status', [AdminController::class, 'updateOrderStatus'], $admin);
    $r->post('/admin/orders/{id}/notes', [AdminController::class, 'addOrderNote'], $admin);
    $r->patch('/admin/orders/{id}/items/{itemId}', [AdminController::class, 'fulfillOrderItem'], $admin);
    $r->post('/admin/orders/{id}/refunds', [AdminController::class, 'createOrderRefund'], $admin);
    $r->get('/admin/transactions', [AdminController::class, 'transactions'], ['mw.auth', 'mw.role.admin']);
    $r->get('/admin/payments', [AdminController::class, 'payments'], ['mw.auth', 'mw.role.admin']);
    $r->get('/admin/payments/harakapay/balance', [AdminController::class, 'harakaPayBalance'], ['mw.auth', 'mw.role.admin']);
    $r->get('/admin/payments/{id}', [AdminController::class, 'payment'], ['mw.auth', 'mw.role.admin']);
    $r->get('/admin/promotions', [AdminController::class, 'promotions'], ['mw.auth', 'mw.role.admin']);
    $r->post('/admin/promotions', [AdminController::class, 'createPromotion'], $admin);
    $r->patch('/admin/promotions/{id}', [AdminController::class, 'updatePromotion'], $admin);
    $r->delete('/admin/promotions/{id}', [AdminController::class, 'deletePromotion'], $admin);
    $r->get('/admin/reviews', [AdminController::class, 'reviews'], ['mw.auth', 'mw.role.admin']);
    $r->get('/admin/reviews/reports', [AdminController::class, 'reviewReports'], ['mw.auth', 'mw.role.admin']);
    $r->patch('/admin/reviews/reports/{id}', [AdminController::class, 'resolveReport'], $admin);
    $r->post('/admin/reviews/{id}/reply', [AdminController::class, 'replyReview'], $admin);
    $r->patch('/admin/reviews/{id}', [AdminController::class, 'moderateReview'], $admin);
    $r->get('/admin/banners', [AdminController::class, 'banners'], ['mw.auth', 'mw.role.admin']);
    $r->post('/admin/banners', [AdminController::class, 'createBanner'], $admin);
    $r->patch('/admin/banners/{id}', [AdminController::class, 'updateBanner'], $admin);
    $r->delete('/admin/banners/{id}', [AdminController::class, 'deleteBanner'], $admin);
    $r->get('/admin/settings', [AdminController::class, 'settings'], ['mw.auth', 'mw.role.admin']);
    $r->patch('/admin/settings', [AdminController::class, 'updateSettings'], $admin);
    $r->get('/admin/activity', [AdminController::class, 'activity'], ['mw.auth', 'mw.role.admin']);
    $r->get('/admin/notification-campaigns', [NotificationCampaignController::class, 'index'], ['mw.auth', 'mw.role.admin']);
    $r->post('/admin/notification-campaigns/estimate', [NotificationCampaignController::class, 'estimate'], $admin);
    $r->post('/admin/notification-campaigns', [NotificationCampaignController::class, 'create'], $admin);
    $r->get('/admin/notification-campaigns/statistics', [NotificationCampaignController::class, 'statistics'], ['mw.auth', 'mw.role.admin']);
    $r->get('/admin/notification-campaigns/delivery-logs', [NotificationCampaignController::class, 'deliveryLogs'], ['mw.auth', 'mw.role.admin']);
    $r->get('/admin/notification-campaigns/{id}', [NotificationCampaignController::class, 'detail'], ['mw.auth', 'mw.role.admin']);
    $r->post('/admin/notification-campaigns/{id}/cancel', [NotificationCampaignController::class, 'cancel'], $admin);
    $r->get('/admin/notification-processing-logs', [NotificationCampaignController::class, 'processingLogs'], ['mw.auth', 'mw.role.admin']);
    $r->get('/admin/notification-categories', [NotificationCampaignController::class, 'categories'], ['mw.auth', 'mw.role.admin']);
    $r->patch('/admin/notification-categories/{key}', [NotificationCampaignController::class, 'updateCategory'], $admin);
    $r->get('/admin/refunds', [AdminController::class, 'refunds'], ['mw.auth', 'mw.role.admin']);
    $r->patch('/admin/refunds/{id}', [AdminController::class, 'decideRefund'], $admin);
    $r->get('/admin/payouts', [AdminController::class, 'payouts'], ['mw.auth', 'mw.role.admin']);
    $r->patch('/admin/payouts/{id}', [AdminController::class, 'decidePayout'], $admin);
    $r->get('/admin/support', [AdminController::class, 'supportMessages'], ['mw.auth', 'mw.role.admin']);
    $r->patch('/admin/support/{id}', [AdminController::class, 'updateSupportMessage'], $admin);

    // --- Super Admin Control Center -----------------------------------------
    $r->get('/super-admin/overview', [SuperAdminController::class, 'overview'], ['mw.auth', 'mw.role.super_admin']);
    $r->get('/super-admin/logs', [SuperAdminController::class, 'logs'], ['mw.auth', 'mw.role.super_admin']);
    $r->get('/super-admin/security', [SuperAdminController::class, 'security'], ['mw.auth', 'mw.role.super_admin']);
    $r->get('/super-admin/security/overview', [SuperAdminController::class, 'securityOverview'], ['mw.auth', 'mw.role.super_admin']);
    $r->get('/super-admin/security/events', [SuperAdminController::class, 'securityEvents'], ['mw.auth', 'mw.role.super_admin']);
    $r->get('/super-admin/security/events/{id}', [SuperAdminController::class, 'securityEvent'], ['mw.auth', 'mw.role.super_admin']);
    $r->get('/super-admin/security/ip-rules', [SuperAdminController::class, 'securityIpRules'], ['mw.auth', 'mw.role.super_admin']);
    $r->post('/super-admin/security/ip-rules', [SuperAdminController::class, 'createSecurityIpRule'], $superAdmin);
    $r->delete('/super-admin/security/ip-rules/{id}', [SuperAdminController::class, 'deleteSecurityIpRule'], $superAdmin);
    $r->get('/super-admin/security/coverage', [SuperAdminController::class, 'securityCoverage'], ['mw.auth', 'mw.role.super_admin']);
    $r->get('/super-admin/security/settings', [SuperAdminController::class, 'securitySettings'], ['mw.auth', 'mw.role.super_admin']);
    $r->put('/super-admin/security/settings', [SuperAdminController::class, 'updateSecuritySettings'], $superAdmin);
    $r->get('/super-admin/database', [SuperAdminController::class, 'database'], ['mw.auth', 'mw.role.super_admin']);
    $r->get('/super-admin/database/backup', [SuperAdminController::class, 'databaseBackup'], ['mw.auth', 'mw.role.super_admin']);
    $r->get('/super-admin/administrators', [SuperAdminController::class, 'administrators'], ['mw.auth', 'mw.role.super_admin']);
    $r->put('/super-admin/administrators/{id}/roles', [SuperAdminController::class, 'updateAdministratorRoles'], $superAdmin);
    $r->get('/super-admin/monitoring', [MonitoringController::class, 'show'], ['mw.auth', 'mw.role.super_admin']);
    $r->get('/super-admin/audit', [SuperAdminController::class, 'audit'], ['mw.auth', 'mw.role.super_admin']);
    $r->get('/admin/returns', [MarketplaceController::class, 'adminReturns'], ['mw.auth', 'mw.role.admin']);
    $r->get('/admin/returns/{id}', [MarketplaceController::class, 'adminReturn'], ['mw.auth', 'mw.role.admin']);
    $r->patch('/admin/returns/{id}', [MarketplaceController::class, 'decideReturn'], $admin);
    $r->get('/admin/conversations', [MarketplaceController::class, 'conversations'], ['mw.auth', 'mw.role.admin']);
};
