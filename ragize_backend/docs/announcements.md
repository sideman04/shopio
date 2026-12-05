# Admin email announcements

## Database and deployment

1. Back up the database, then apply `../../production/database/migrations/0007_email_announcements.sql` and `../../production/database/migrations/0008_announcement_delivery_diagnostics.sql`, after migrations `0005` and `0006`.
2. Deploy the updated `ragize_backend` PHP application and the frontend build containing `/admin/announcements`.
3. Keep the existing backend mail transport settings in `.env`. The configured `MAIL_FROM` must be `no-reply@ragize.com`; if `MAIL_USERNAME` is itself an email address, it must match that sender. Set `FRONTEND_URL` to the canonical HTTPS Ragize origin so the logo and unsubscribe links resolve correctly.
4. The feature reuses the existing newsletter subscriber and unsubscribe-token tables. It does not expose SMTP configuration to the frontend.

Do not queue a campaign until the migration is applied and an authorized test mailbox has been used for a controlled delivery test.

## Audience and consent

- **Service announcement:** active, email-verified, non-deleted user accounts of every role, plus currently subscribed newsletter addresses. Addresses are normalized and deduplicated for each announcement.
- **Marketing:** currently subscribed newsletter addresses only. Account registration is not treated as marketing consent.
- Newsletter unsubscribe state is checked before a newsletter recipient is queued and again before each delivery attempt. Newsletter-only recipients who unsubscribe while queued are skipped. Service communication to an active account remains separate from promotional/newsletter consent and does not include a newsletter subscription footer.
- Email addresses rejected by PHP's email validator are skipped and never submitted to SMTP.

## Automatic queue processing and recovery

After the announcement and recipients are committed, the API starts the PHP CLI worker as a detached process. The worker claims records atomically, sends continuously at the configured delay, and waits for due retries. Set `ANNOUNCEMENT_PHP_BINARY` if the PHP CLI binary is not at `PHP_BINDIR/php`; the web PHP user must be allowed to execute it. If process execution is disabled or spawning fails, the API returns HTTP 503 rather than claiming the worker started. The committed queue remains idempotent and can be dispatched again with the same `Idempotency-Key`.

Continue invoking `POST /api/v1/internal/maintenance` from a server-side scheduler as a recovery path for interrupted processes and retry queue work. Use the existing `x-cron-token` secret; do not place it in frontend code or public logs. Configure the scheduler at one-minute intervals using the deployment's absolute PHP/API paths. The endpoint processes a bounded announcement batch.

The worker batch defaults to 5 recipients and can be adjusted with `ANNOUNCEMENT_BATCH_SIZE` (1–25). Sends are sequential, with `ANNOUNCEMENT_SEND_DELAY_MS` defaulting to 1000ms. Delivery attempts are limited to three; temporary failures retry after 1 minute and 5 minutes, while permanent failures are marked failed immediately. A worker claim older than 15 minutes is recovered on a subsequent maintenance run.

For cPanel or another host with PHP CLI cron, install this recovery job using the deployment's actual absolute paths and PHP binary:

```cron
* * * * * /usr/local/bin/php /home/ACCOUNT/ragize_backend/bin/process-announcements.php >> /home/ACCOUNT/ragize_backend/storage/logs/announcement-worker.log 2>&1
```

Replace `ACCOUNT`, the backend path, and the PHP executable path with the values for your hosting account. This CLI job processes announcements only; keep the HTTP maintenance job if you rely on it for expired reservations and other housekeeping. The worker uses a lock file so overlapping invocations do not concurrently drain the queue.

If an announcement remains `queued` and has no sending start time, check the API response for worker-start errors and the PHP application log. Verify the recovery scheduler is invoking the endpoint and receiving HTTP 200 (HTTP 401 means the `x-cron-token` does not match the backend `CRON_TOKEN`). If it has started but recipients fail, the delivery details and backend logs under `storage/logs/` include SMTP transport diagnostics without recipient addresses or credentials.

Example scheduler request (replace the placeholder with the server-side secret source; do not save a real token in this document):

```sh
curl --fail --silent --show-error \
  --request POST 'https://ragize.com/api/v1/internal/maintenance' \
  --header 'x-cron-token: <CRON_TOKEN>'
```

The admin console reports `queued`, `sending`, `completed`, `completed_with_failures`, or `failed`, with sent, failed, skipped, pending, processing, and remaining counts. “Sent” means the configured SMTP transport accepted the message; it does not prove inbox delivery. SMTP and database state cannot share an atomic transaction, so an interruption after SMTP acceptance but before recording success can result in a retry. The queue prevents concurrent claims and duplicate rows within an announcement, but cannot promise exactly-once delivery across that failure window.

## Admin API

- `GET /api/v1/admin/announcements` — audience estimates and recent history.
- `GET /api/v1/admin/announcements/{id}` — delivery summary without exposing recipient addresses.
- `POST /api/v1/admin/announcements/preview` — render the HTML and plain-text preview.
- `POST /api/v1/admin/announcements` — create a queue, protected by admin authorization, CSRF, rate limiting, and an `Idempotency-Key`.

All writes remain behind the existing admin role middleware. The preview and create endpoints accept plain text only; content is escaped for HTML email rendering. Optional call-to-action links must be HTTPS URLs.

## Controlled delivery validation

Before any real audience is queued, an administrator should verify the SMTP connection and send a controlled message to a mailbox they are authorized to use. Check that the received sender is `no-reply@ragize.com`, review the HTML and plain-text alternatives, and confirm the unsubscribe link works for newsletter recipients. Never use a real broadcast as a delivery test.
