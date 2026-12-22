-- Migration 0026: queue payout requests until their configured release date.
ALTER TABLE seller_payouts
  MODIFY COLUMN status ENUM('scheduled','requested','pending','processing','paid','rejected','failed') NOT NULL DEFAULT 'scheduled',
  ADD COLUMN scheduled_for DATE NULL AFTER requested_at,
  ADD KEY idx_payout_schedule_release (status, scheduled_for, id);

-- Rollback:
-- ALTER TABLE seller_payouts
--   DROP INDEX idx_payout_schedule_release,
--   DROP COLUMN scheduled_for,
--   MODIFY COLUMN status ENUM('requested','pending','processing','paid','rejected','failed') NOT NULL DEFAULT 'requested';
