-- Migration 0027: track cart activity generations for idempotent reminders.
ALTER TABLE carts
  ADD COLUMN activity_version BIGINT UNSIGNED NOT NULL DEFAULT 0 AFTER updated_at,
  ADD INDEX idx_carts_abandoned_reminder (status, updated_at, id);

-- Rollback:
-- ALTER TABLE carts
--   DROP INDEX idx_carts_abandoned_reminder,
--   DROP COLUMN activity_version;
