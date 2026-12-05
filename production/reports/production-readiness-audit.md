# Ragize Production Readiness Audit

## Completion Status

- Production frontend build: completed locally.
- Frontend production origin: `https://ragize.com`; development fallback strings are absent from `dist`.
- Production frontend package: `production/frontend-dist/`.
- Backend PHP syntax: no syntax errors detected in sampled app, routes, public entry point, and test PHP files.
- Backend package: `production/backend-production/`, including vendored dependencies.
- Database schema package: `production/database/production.sql`.
- Migration scripts: copied in numerical order to `production/database/migrations/`.
- PHPUnit: blocked locally by missing MySQL credentials for `shopio_app`; 156 tests ran/attempted, 133 database setup errors, 40 assertions completed before database failures.
- cPanel upload, DNS, TLS, real database, live SMTP, live payment gateway, and browser smoke tests remain hosting/environment verification items.

## API

The kernel supports canonical `/api/v1` and legacy/bare `/api` prefixes. CORS is strict-origin by configuration. Authentication, CSRF middleware, role middleware, approval middleware, rate limiting, and idempotency middleware are present on relevant routes.

## Database

The base schema contains normalized users, roles, catalog, cart, orders, payments, refunds, payouts, reviews, notifications, and audit structures. Existing migrations cover security/idempotency, seller documents/preferences, seller contact/location, and cookie consents. The production SQL is normalized for cPanel imports and uses `utf8mb4_unicode_ci` for broader MySQL/MariaDB compatibility rather than MySQL-8-only `utf8mb4_0900_ai_ci`.

Do not import the fresh-install SQL over an existing database. Back up existing data and apply migrations only.

## Security Findings and Controls

- Passwords use `password_hash()`/`password_verify()` and optional pepper support.
- Session and CSRF cookies use HttpOnly/SameSite/Secure configuration.
- Private routes have authentication and role middleware.
- CORS uses an exact origin allowlist and credentials are explicit.
- Uploads use `is_uploaded_file()`, server-side MIME detection, allowlists, size limits, random filenames, and private storage under the configured upload root.
- PHP API security headers block framing, MIME sniffing, and unrelated cross-origin resources.
- API and frontend `.htaccess` blocks sensitive files and directory listing.
- The production examples are templates only and contain placeholders, not real credentials.

## Residual Risks

- Live database credentials and schema state are not known locally.
- The database suite cannot prove referential integrity or migrations against Netfasta/MySQL until credentials are available.
- Host-level PHP-FPM, Apache/LiteSpeed rewrite behavior, and SSL proxy headers require deployment checks.
- A real payment gateway has not been integrated; sandbox mode must remain test-only.
- DNS and HSTS are hosting-level controls and cannot be activated by project files alone.
