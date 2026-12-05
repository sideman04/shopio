# Security Audit Findings

## Applied or Present Controls

- SQL access uses PDO and parameterized repository queries; mass-assignment paths use field allowlists.
- Passwords are hashed with PHP password APIs, with configurable bcrypt/Argon2 and optional pepper.
- Session authentication uses HttpOnly cookies and bearer support for API clients.
- CSRF protection is enforced for browser cookie writes.
- Administrative and seller endpoints use role/approval middleware.
- Rate limiting covers login, registration, password, upload, checkout, and general writes.
- Idempotency protects replay-sensitive order/payment/refund operations.
- CORS is allowlisted and never uses wildcard credentialed origins.
- Upload names are random and actual content MIME is checked with `finfo`; executable files are not allowed.
- Sensitive `.env`, SQL, logs, package metadata, and backup-style extensions are denied in Apache rules.
- API responses use a security-header middleware and HSTS only on secure requests.
- Production debug defaults are false.

## Hosting Actions Still Required

- Store `.env` outside public_html where possible and set `0640` permissions.
- Keep private upload storage outside public_html or enforce file-type-aware media serving.
- Configure PHP-FPM limits according to `UPLOAD_MAX_BYTES` and `UPLOAD_MAX_FILESIZE`.
- Enable TLS 1.2 or later and renew certificates.
- Configure cPanel IP blocking/backups/monitoring outside the application.
- Confirm that reverse proxies preserve `X-Forwarded-Proto` only through a trusted proxy configuration.

## Outstanding Verification

- IDOR tests require real database-backed users and orders.
- Upload tests require PHP upload execution and database state.
- CORS and cookie behavior require a browser on `https://ragize.com`.
- Payment webhook verification requires real provider secrets and live callback endpoints.
- Apache rewrite behavior and SPA fallback require Netfasta/cPanel verification.
