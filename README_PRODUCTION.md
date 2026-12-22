# Ragize Production Deployment

Production origin: `https://ragize.com`

The backend API accepts both canonical `/api/v1/...` paths and the compatible bare `/api/...` alias. The React build uses `https://ragize.com/api`, which is normalized by the PHP kernel.

## cPanel Layout

Upload `production/frontend-dist/` into `public_html/`.

Run `npm run build` from the repository root before deployment. It regenerates the production frontend in `dist/` and synchronizes the upload package at `production/frontend-dist/`.

Upload `production/backend-production/` outside `public_html` when possible, for example:

```text
home/<account>/ragize-backend/
public_html/
  index.html
  assets/
  manifest.json
  sw.js
  api/  (contents of backend/public/)
```

When copying only the contents of `backend-production/public/` into `public_html/api/`, set the PHP environment variable `RAGIZE_BACKEND_ROOT` to the absolute path of the backend package (for example `/home/ACCOUNT/ragize-backend`). On Apache/cPanel, you can uncomment and edit the `SetEnv RAGIZE_BACKEND_ROOT` example in `production/deployment/backend.htaccess`. The front controller uses this path to load the application and Composer dependencies. Alternatively, point the API document root directly at `backend-production/public/` if your host allows it. Never copy `.env` into a public directory.

If the backend must remain under `public_html`, keep `.env`, logs, and private uploads inaccessible from the web. The included backend `.htaccess` blocks sensitive extensions and directory listing; it is defense in depth, not a substitute for keeping secrets outside the document root.

Copy `production/deployment/frontend.htaccess` to `public_html/.htaccess`.
Copy `production/deployment/backend.htaccess` to `public_html/api/.htaccess`.

## Database

1. Create a MySQL/MariaDB database and restricted database user in cPanel.
2. Import `production/database/production.sql` into that database for a fresh install.
3. For an existing database, back it up and apply only the migrations under `production/database/migrations/` in numbered order.
4. Never run `0001` onward after they are already applied.
5. Configure `production/backend-production/.env` from `production/deployment/env.backend.example`. Keep this file outside `public_html`.

Required PHP: PHP 8.3 or later. Required extensions: `pdo_mysql`, `mbstring`, `fileinfo`, `openssl`, `json`, `curl`, `intl` when available, `gd` for complete PhpSpreadsheet compatibility, and `random_bytes` support from core PHP.

Composer/vendor dependencies are included in `production/backend-production/vendor/`; Composer execution is not required on cPanel. The document-generation bundle requires the included Dompdf and PhpSpreadsheet packages and must not be deployed as the old backend-only vendor directory.

## Category Hierarchy

The public `GET /api/v1/categories` endpoint returns active root categories only. Pass `parent_id` to retrieve only that active category's direct children. Category detail routes accept hierarchy paths such as `/categories/fashion/men`; detail responses include direct children and a root-to-category breadcrumb. Legacy single-slug links remain resolvable and are canonicalized by the storefront.

`GET /api/v1/products?category=<slug>` returns products assigned directly to that category. Add `include_descendants=1` to also include active descendant-category products. Both modes retain the public active-product and approved-seller visibility rules.

The hierarchy uses the existing `categories.parent_id`; this feature adds no category records, rewrites, or product reassignment migration. Migration `0023_hierarchical_categories.sql` supplies the child-navigation indexes and self-parent guard for databases that have not applied it. Check migration state first and never apply it twice.

## Document Generation Installation

The production backend includes branded server-side PDF generation for payment receipts, customer and seller invoices, packing slips, payout statements, and financial reports, plus XLSX exports. Generated PDFs use the RAGIZE logo from `backend-production/public/logo.png`; keep that asset with the deployed backend.

### 1. Install PHP extensions

In cPanel, select PHP 8.3 or PHP 8.4 under **MultiPHP Manager** or **Select PHP Version**. Enable:

- `pdo_mysql`
- `mbstring`
- `fileinfo`
- `openssl`
- `gd`
- `zip`
- `xml`
- `intl` where available

Restart the PHP application or selector after changing extensions.

`gd` is required for rendering the official PNG logo in document PDFs and is important for complete spreadsheet/image compatibility.

### 2. Deploy backend dependencies

Upload the complete contents of `production/backend-production/` to the production backend directory, preserving `vendor/` and `composer.lock`.

The package must contain:

```text
app/Services/DocumentService.php
app/Controllers/DocumentController.php
routes/api.php
vendor/dompdf/
vendor/phpoffice/phpspreadsheet/
composer.lock
```

Do not upload `.env` or `storage/logs/` through public web paths.

If Composer is available on cPanel or via SSH, you can install dependencies inside the backend package instead:

```bash
cd /home/ACCOUNT/ragize-backend
composer install --no-dev --optimize-autoloader
```

For a source checkout, regenerate the production vendor directory with:

```bash
cd ragize_backend
composer install --no-dev --ignore-platform-req=ext-gd --optimize-autoloader
```

Remove `--ignore-platform-req=ext-gd` after `gd` is enabled on the server. It is only for a temporary local build whose deployed host already provides the required extension.

### 3. Verify document routes

Sign in through the live site, then test:

- Customer: open an owned order and select **Invoice** or **Packing slip**.
- Customer: select **Payment receipt** on an order with a successful payment.
- Seller: open an owned order and select **Invoice** or **Packing slip**.
- Seller invoices contain only that seller's items, commission, earnings, and payout allocations.
- Seller: open Analytics and download **Excel** or **PDF**.
- Seller: open Payouts and download a payout statement.
- Admin: open an order and select its customer invoice, packing slip, payment receipt, or a seller-specific invoice.
- Admin: open Analytics and download **Excel** or **PDF**.

Log out and attempt a second account's order URL. It must return HTTP 403 or 404, never a document.

Verify generated filenames, PDF opening in a browser/Adobe Reader, XLSX opening in Excel or LibreOffice, mobile download behavior, and UTF-8 text rendering.

## Platform Feature Release

This release adds document generation, consent-aware product discovery, universal camera/image upload, loyalty rewards, product comparison, smart wishlist sharing, direct bulk product entry, and voucher database support.

### Database migrations

Apply the existing migrations first, then apply:

```bash
0009_product_discovery.sql
0010_loyalty_rewards.sql
0011_marketplace_feature_tables.sql
0012_email_notification_outbox.sql
0013_returns_messaging_reviews_rewards.sql
0014_seller_following.sql
0015_following_feed_indexes.sql
0016_referrals_rewards_management.sql
0017_in_app_notification_system.sql
0018_super_admin_control_center.sql
0019_harakapay_payment_enforcement.sql
0020_security_monitoring_center.sql
0021_persistent_auth_sessions.sql
0022_api_performance_monitoring.sql
0023_hierarchical_categories.sql
0024_admin_checkout_settings.sql
0025_admin_default_carrier_shipments.sql
0026_admin_payout_schedule.sql
0027_abandoned_cart_reminders.sql
```

For a new database, importing `production/database/production.sql` includes all required fresh-install tables. Do not reapply migrations already recorded in `schema_migrations`.

Migration `0010` creates the reward rules, tiers, account balances, point ledger, campaigns, and redemption reservations. Migration `0011` creates wishlist alert preferences, vouchers, voucher redemption history, bulk import jobs, and image upload metrics.

Migration `0013` creates the customer-seller conversation tables along with returns and review features. Apply migrations in order only when their versions are not already present in `schema_migrations`; the production SQL dump includes these tables for fresh installs.

Migration `0014` adds persistent buyer-to-seller follows. It is included in the fresh-install SQL dump; apply it to existing databases after `0013`. See `ragize_backend/docs/seller-following.md` for the protected endpoints, privacy rules, and response contract.

Migration `0016` extends the existing rewards wallet with referral attribution, reward approval and points-to-money conversion requests. See `ragize_backend/docs/referrals-rewards.md` for endpoint contracts, rollout steps and payout processing boundaries.

Migration `0024` adds an order-level tax-inclusive snapshot and updates `v_order_totals`; apply it to existing databases before deploying the matching checkout code. Admin settings now control checkout shipping thresholds/fees and VAT, new-seller commission defaults, minimum payouts, and transactional email switches. The current catalogue and payment gateway support TZS only.

Migrations `0025`–`0027` add per-order-item shipment records, scheduled payout release dates, and cart activity tracking for reminder idempotency. Apply them to existing databases before deploying the related backend code. The `/api/v1/internal/maintenance` job releases scheduled payout requests and queues eligible abandoned-cart reminders; schedule it regularly and configure `CRON_TOKEN`. Payouts still require admin review, and reminders require the email setting plus a working mail transport. Fresh databases receive these schema changes from `production/database/production.sql`.

The public `GET /api/v1/storefront/settings` endpoint exposes only storefront-safe branding, support, shipping/tax, payment availability, country, timezone, and maintenance settings. Checkout offers mobile money only when HarakaPay is enabled with a server-side API key and the method is enabled in admin settings.

### Security monitoring and response

Apply `production/database/migrations/0020_security_monitoring_center.sql` to existing installations before deploying the security-center backend. Fresh installations using `production/database/production.sql` already include the event, IP-rule, and configuration tables.

The shared API boundary records conservative attack indicators (including SQL injection, XSS, traversal, command injection, SSRF, XXE, and executable-upload filename patterns) and selected security-relevant HTTP responses. These are heuristic indicators, not exploit proof or comprehensive detection. It uses `Request::clientIp()` and the configured `TRUSTED_PROXIES`; never populate that setting with untrusted networks. The monitor records request metadata and parameter names only: request bodies and query values are deliberately not retained. Endpoint request/error counts are aggregated in hourly buckets and retained for the configured period; repeated generic response signals are sampled per source/rule/minute to avoid event floods, while aggregate request/error counts continue to accrue. Unmatched endpoints are grouped together to avoid storing arbitrary paths. Existing authentication, authorization, CSRF, body-size checks, and route rate limits remain the security boundaries.

The Super Admin security center provides event investigation, IP block/allowlist rules, response summaries, endpoint/middleware coverage, and monitored settings. Each protected configuration change is written to the audit trail. Manual IP blocks default to a one-hour expiry; automatic blocking is disabled by default and requires repeated high-confidence signals. Detection signals can be false positives and are not proof that an endpoint was exploited. Review alerts and verify the source address before taking action.

Protected endpoints are `GET /api/v1/super-admin/security/overview`, `GET /security/events`, `GET /security/events/{id}`, `GET|POST /security/ip-rules`, `DELETE /security/ip-rules/{id}`, `GET /security/coverage`, and `GET|PUT /security/settings` (all paths are under `/api/v1/super-admin`). They require an authenticated `super_admin`; writes also retain the existing CSRF protection.

The `event_retention_days` setting is applied by the existing token-authenticated `/api/v1/internal/maintenance` job. Keep that scheduled job enabled. Automatic blocking does not replace account/session authorization and should remain disabled unless the operator has reviewed the thresholds and tested the impact in their environment.

This is in-application heuristic monitoring, not a third-party threat-intelligence feed, WAF, or proof that the marketplace is secure against every attack.

### Document generation

Customer, seller, and admin PDF document endpoints use database-derived order records and server-side Dompdf/PhpSpreadsheet generation.

Key endpoints:

```text
GET  /api/v1/orders/{id}/invoice
GET  /api/v1/orders/{id}/receipt
GET  /api/v1/orders/{id}/packing-slip
GET  /api/v1/sellers/orders/{id}/invoice
GET  /api/v1/sellers/orders/{id}/packing-slip
GET  /api/v1/sellers/reports/sales?format=xlsx|pdf
GET  /api/v1/sellers/payouts/{id}/statement
GET  /api/v1/admin/orders/{id}/invoice
GET  /api/v1/admin/orders/{id}/receipt
GET  /api/v1/admin/orders/{id}/packing-slip
GET  /api/v1/admin/orders/{id}/sellers/{sellerId}/invoice
GET  /api/v1/admin/reports/financial?format=xlsx|pdf
```

Documents require authentication and role/ownership checks. PDF preview uses a Blob URL and iframe, while downloads stream through a secure response with `Content-Disposition`.

Verify invoice totals against `v_order_totals`, order items, and order adjustments. Never use frontend-submitted prices or totals as financial truth.

### Dynamic product discovery

The homepage now uses live discovery endpoints rather than fixed catalogue ordering:

```text
POST /api/v1/behavior/events
GET  /api/v1/products/recommended
GET  /api/v1/products/trending
GET  /api/v1/products/new-arrivals
GET  /api/v1/products/best-sellers
GET  /api/v1/products/recently-viewed
GET  /api/v1/products/{id}/similar
GET  /api/v1/products/{id}/frequently-bought-together
GET  /api/v1/customer/preferences
GET  /api/v1/customer/recommendations
DELETE /api/v1/customer/preferences/history
```

The public eligibility rules continue to exclude inactive, deleted, unapproved, and unavailable catalogue records. Anonymous tracking requires both a consent record and the appropriate analytics/personalization category. Consent withdrawal discards queued browser events and disables personalized ranking.

Apply migration `0009_product_discovery.sql` before enabling discovery. It creates behavior events, category preferences, and recommendation cache tables.

### Camera and image upload

The reusable `UniversalImagePicker` uses explicit user activation and `navigator.mediaDevices.getUserMedia()` with rear-camera preference. It also provides a mobile/file capture fallback and gallery selection. Captured images are emitted as WebP before using the existing authenticated upload endpoint.

The shared `ImageUpload` and `MultiImageUpload` components provide camera access wherever they are used, including seller products, store profile, admin images, seller documents, and other existing image fields.

Server-side upload validation remains authoritative:

- Detects actual MIME type with `finfo`.
- Enforces configured upload size limits.
- Validates image dimensions and file content.
- Generates server-controlled filenames.
- Stores files outside public document roots.
- Blocks public access to verification documents.
- Records successful camera/gallery/document upload metrics.

Use HTTPS for camera access. Browser permissions may differ by device and browser; local HTTP is not a reliable production camera environment.

### Loyalty and rewards

Customer wallet and redemption endpoints:

```text
GET  /api/v1/customers/rewards/wallet
GET  /api/v1/customers/rewards/quote?order_total=...
POST /api/v1/customers/rewards/redeem
POST /api/v1/admin/rewards/adjust
```

The point ledger is the accounting source of truth. Orders can earn points only after a verified `payment.succeeded` webhook. Refund and cancellation paths reverse eligible earned points and redemption records where applicable. Reward account updates and unique source references prevent repeat award issuance through normal application transactions.

Bronze, Silver, Gold, and Platinum tiers are seeded by migration `0010`. Tier qualification uses qualifying purchase points; redeemed discounts do not purchase tier status.

Reward rules are database-configurable, while the current admin UI exposes audited manual balance adjustments. A full rule/campaign/tier editor and scheduled point-expiry worker are follow-up operational features, not hidden frontend controls.

### Wishlist, comparison and bulk import

- `PUT /api/v1/customers/wishlist/{productId}/alerts` stores price-drop/back-in-stock preferences.
- Wishlist sharing uses the native browser share API or a copied safe URL.
- Product comparison supports up to four live catalogue records.
- Seller bulk import provides:

```text
GET  /api/v1/sellers/products/bulk/template
POST /api/v1/sellers/products/bulk/preview
POST /api/v1/sellers/products/bulk/{id}/confirm
```

Bulk preview identifies required-field errors and duplicate SKUs. Confirmed rows are inserted with existing `pending_review` moderation behavior and must not appear as public active products until approved.

### Admin analytics

The existing `/api/v1/admin/analytics` response includes database-derived discovery and advanced operational values for:

- Rewards issued and redeemed.
- Outstanding reward liabilities.
- Active loyalty members and tier distribution.
- Bulk import progress/statistics.
- Camera/gallery upload metrics.
- Active vouchers and voucher redemption count.

### Feature smoke tests

1. Open a customer order and generate/print its invoice and packing slip.
2. Download a seller PDF and XLSX report.
3. Open an admin order and financial report.
4. Test recommendation and discovery endpoints with optional cookies rejected and accepted.
5. Clear personalization history and verify general discovery is restored.
6. Open seller Add Product on HTTPS and start camera access explicitly.
7. Test gallery fallback on browsers without camera APIs.
8. Open customer Rewards and confirm values match ledger transactions.
9. Complete a paid order and verify one reward award source reference.
10. Cancel/refund the order and verify reward reversal.
11. Compare four products and remove an item.
12. Download and validate the bulk XLSX template, preview, duplicate-SKU rejection, and confirmed moderation status.
13. Test Cross-account document and reward authorization attempts.

### Remaining deployment/operational limitations

- Physical mobile and desktop webcam behavior must be tested on the production HTTPS domain.
- Full drag-and-drop image cropping is not a separate editor; captured rotation and preview are implemented.
- Voucher database tables exist, but live voucher checkout redemption is not fully enabled.
- Point expiry fields and records exist, but a scheduled expiry worker is still required for production expiry policy automation.
- Reward rule/tier/campaign configuration requires direct database/admin service expansion; the manual balance-adjustment admin UI is live.
- Live reward, refund, camera, barcode, and bulk-import API tests require configured MariaDB and authenticated production-like sessions.

## Backend .env

Set real values for:

- `DB_HOST`, `DB_DATABASE`, `DB_USERNAME`, `DB_PASSWORD`
- `PASSWORD_PEPPER` (high-entropy random value)
- `PAYMENT_SANDBOX_SECRET` (replace; sandbox remains non-production unless gateway integration is completed)
- `CRON_TOKEN`
- `MAIL_FROM` and mail settings

For order, newsletter, and announcement email delivery, set `MAIL_DRIVER=smtp`
and configure `MAIL_HOST`, `MAIL_PORT`, `MAIL_USERNAME`, `MAIL_PASSWORD`,
`MAIL_ENCRYPTION` (`ssl` or `tls`), and a sender address authorized by your
email provider. A newsletter or announcement queue is not sent by the admin
request: schedule the protected `/api/v1/internal/maintenance` endpoint at
least once per minute with the `x-cron-token` header, or use the announcement
CLI worker described in `ragize_backend/docs/announcements.md`. The maintenance
endpoint also handles expired reservations and security-table cleanup, so keep
it scheduled when using the CLI worker for announcements.

No SMS provider is included. Phone-verification requests return HTTP 503 rather
than claiming that a verification code was sent; integrate and configure an SMS
provider before enabling phone verification in production.

Apply database migration `0006_newsletter_campaigns.sql` after the newsletter
subscriber migration before deploying the newsletter campaign backend or admin
page. It sends only
to subscribers whose status is `subscribed`; it does not send marketing email
to accounts without consent or people who unsubscribed.

Apply migration `0009_product_discovery.sql` after the existing numbered migrations before deploying consented product discovery. It creates indexed behavioral-event and category-preference tables. For fresh databases, `production/database/production.sql` already includes these tables.

Apply migration `0007_email_announcements.sql` after `0006` before deploying the
announcement backend or admin page. Confirm the production package contains the
same backend source and Composer dependencies as `ragize_backend`; the release
bundle must include PHPMailer for SMTP delivery.

Keep `APP_ENV=production`, `APP_DEBUG=false`, `SESSION_SECURE_COOKIE=true`, `CORS_ALLOWED_ORIGINS=https://ragize.com`, and `APP_URL=https://ragize.com`.

## Deployment

1. Enable HTTPS and an SSL certificate for `ragize.com` and `www.ragize.com`.
2. Upload frontend files without changing asset names or omitting `index.html`.
3. Copy API contents into `public_html/api/index.php` and required backend directories. The recommended layout keeps application code outside public_html.
4. Create `storage/uploads/` and `storage/logs/` outside public_html or deny web access to them.
5. Set directories to `0755`/`0770` and files to `0644`/`0640` as permitted by Netfasta.
6. Test `/api/v1/health` and `/api/health`, then test a private API route with authentication.
7. Redeploy the frontend if the API contract or environment variable changes.

## Smoke Tests

- `https://ragize.com/` loads.
- Direct routes such as `/products`, `/account/orders`, `/seller/dashboard`, and `/admin/overview` return the SPA and do not return a host 404.
- `https://ragize.com/api/health` returns JSON over HTTPS.
- Login, logout, session expiry, cart, checkout, and role access work without browser-only bypasses.
- Uploaded images load through `/api/media/...` or `/media/...` with the configured media base URL.
- The `www` origin redirects consistently and is not allowed as a separate CORS origin unless explicitly added.

## Payment Status

The included sandbox payment adapter uses signed webhooks and is suitable for testing only. It must not be advertised as a live payment provider. Add a real gateway adapter only after credentials and provider verification are configured outside the frontend.
