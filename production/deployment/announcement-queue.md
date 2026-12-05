# Announcement queue operations

Announcements are inserted into the database before the application attempts to
start a detached PHP CLI worker. If the hosting provider disables `exec()` or
does not permit detached processes, configure a cron job as a recovery path.
The CLI worker uses the backend `.env`, claims recipients under a lock, and
continues until there are no eligible recipients left.

## cPanel cron fallback

In **cPanel → Advanced → Cron Jobs**, add a job to run every minute:

```cron
* * * * * /ABSOLUTE/PATH/TO/PHP /ABSOLUTE/PATH/TO/backend/bin/process-announcements.php >> /ABSOLUTE/PATH/TO/private/announcement-worker-cron.log 2>&1
```

Replace both paths with the actual PHP CLI binary and deployed backend paths.
For example, the script path must point to the deployed
`backend/bin/process-announcements.php`, not a copy in the frontend directory.
Use the same PHP version as the backend (PHP 8.3 or newer). Set
`ANNOUNCEMENT_PHP_BINARY` in the backend `.env` to that same absolute PHP CLI
path if the web request should also start an immediate detached worker.

The PHP account running cron must be able to read the backend `.env` and
`vendor/`, connect to the configured database and SMTP server, and write to
`storage/`, including `storage/announcement-worker.lock` and the configured
worker log. Do not put credentials in the command or commit them to this file.
The worker's file lock and database lock prevent overlapping cron and detached
workers from sending the same queue row simultaneously.

## Verify the queue is running

1. Confirm the cron job is enabled and its last-run time advances every minute.
2. Check the cron output log and `storage/logs/announcement-worker.log`.
   Successful passes include JSON counters such as `claimed` and `sent`.
3. Check `storage/logs/app-YYYY-MM-DD.log` for
   `Announcement worker could not be started automatically` or
   `Announcement CLI worker failed`.
4. Reload the admin announcement dashboard. `started_at` should be populated
   after a recipient is claimed; delivery totals should move from pending to
   processing and then sent or failed.

The authenticated internal maintenance endpoint is an alternative scheduler
target. It must issue `POST /api/v1/internal/maintenance` with the configured
`CRON_TOKEN` in the `x-cron-token` header. It processes only the configured
announcement batch per call, so schedule it at least once per minute. Never
include the token in public source control or expose it in browser code.

The application cannot configure a hosting provider's cron service or inspect
its private production logs. If a queue remains pending after cron is enabled,
use the worker and application log messages to diagnose the hosting-specific
failure before retrying or recreating the announcement.
