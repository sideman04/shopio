# Production database recovery

Use these checks only against the production database configured for
`production/backend-production`. Do not run them against staging or import
`production/database/production.sql` into an existing database; that file is
for fresh installations.

Back up the production database before applying migrations. For an existing
installation, compare its schema with the migration files and apply only the
missing migrations:

Super Admins can create an on-demand SQL backup from **Super Admin → Database
monitoring → Download backup**. The download includes table definitions and
records, views, stored routines, and triggers; the action is recorded in the
audit trail. The file contains private application data, so store it encrypted
outside the web root and restrict access. Restore it only into a separate,
empty database using a MySQL-compatible client; do not import it over a live
database.

- `production/database/migrations/0012_email_notification_outbox.sql` creates
  the transactional email queue used by checkout.
- `production/database/migrations/0020_security_monitoring_center.sql` creates
  the security telemetry and IP protection tables.

Check `SHOW CREATE TABLE email_notification_outbox` and
`SHOW CREATE TABLE security_ip_rules` (and the other `security_*` tables) when
the application reports an unknown column. Migration `0020` uses
`CREATE TABLE IF NOT EXISTS`; recording it as applied will not repair an
already-existing table with a mismatched definition. Do not guess an `ALTER
TABLE`: reconcile the actual table definition with the migration first.

The webhook `status` truncation is an application defect, not a missing schema
migration: the webhook table stores receipt lifecycle values, while the
application can return more specific processing results. Deploy the backend
fix before retrying payment events.

Order confirmation emails are enqueued during checkout; delivery is handled
by the scheduled `POST /api/v1/internal/maintenance` endpoint, authenticated
with `CRON_TOKEN`. Confirm that scheduler is running after the outbox migration.
The `Order confirmation email failed` log now includes the exception class and
message so an enqueue/schema failure can be distinguished from delivery-worker
problems. The general 5xx log also records its safe exception message, which
helps identify whether a 503 came from maintenance, missing mail configuration,
or an unconfigured SMS flow.
