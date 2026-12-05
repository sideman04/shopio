# Testing Report

## Executed Locally

- React/TypeScript production build: passed.
- Production bundle search: no `localhost` or `127.0.0.1` string found in the built JS/HTML/JSON bundle.
- PHP syntax scan: passed across app, routes, public entry point, and tests.
- Existing frontend and backend source edits: backup created at `/tmp/shopio-pre-production-backup-2026-11-20.tgz`.

## PHPUnit Result

`./vendor/bin/phpunit` was executed from `Backend/`.

Result:

- Tests: 156
- Assertions: 40
- Errors: 133
- Root cause: `shopio_app@localhost` was denied for the local test database.

The suite did not reach normal assertions for most cases. This is an environment blocker, not a passing test result.

## Pending Hosting/Database Tests

- MySQL/MariaDB import and migration execution.
- Foreign-key and transaction verification.
- Registration/login/logout/password/session expiry.
- Role authorization and seller ownership.
- Cart, checkout, inventory, and order consistency.
- Payment intent and signed webhook verification.
- Direct SPA route refresh.
- Upload serving and executable-file rejection.
- HTTPS redirect, HSTS, CSP, cookies, CORS, and security header response checks.
- Mobile and desktop route rendering.
