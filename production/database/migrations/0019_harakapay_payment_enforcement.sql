-- =============================================================================
-- Ragize / Shopio migration 0019: HarakaPay payment reconciliation.
-- Additive only. The existing payments table remains the source of truth.
-- =============================================================================

SET NAMES utf8mb4;
SET time_zone = '+00:00';

CREATE TABLE IF NOT EXISTS schema_migrations (
  version VARCHAR(120) NOT NULL PRIMARY KEY,
  applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

ALTER TABLE payments
  ADD COLUMN IF NOT EXISTS provider_order_id VARCHAR(190) NULL AFTER provider_reference,
  ADD COLUMN IF NOT EXISTS provider_phone_mask VARCHAR(24) NULL AFTER payment_method,
  ADD COLUMN IF NOT EXISTS provider_verified_at DATETIME NULL AFTER paid_at,
  ADD COLUMN IF NOT EXISTS provider_status VARCHAR(60) NULL AFTER provider_verified_at,
  ADD COLUMN IF NOT EXISTS reconciliation_attempts INT UNSIGNED NOT NULL DEFAULT 0 AFTER provider_status,
  ADD COLUMN IF NOT EXISTS next_reconciliation_at DATETIME NULL AFTER reconciliation_attempts,
  ADD COLUMN IF NOT EXISTS last_reconciliation_at DATETIME NULL AFTER next_reconciliation_at;

CREATE INDEX IF NOT EXISTS idx_payments_provider_order
  ON payments (provider, provider_order_id);
CREATE INDEX IF NOT EXISTS idx_payments_reconciliation
  ON payments (status, next_reconciliation_at);

CREATE TABLE IF NOT EXISTS payment_events (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  payment_id BIGINT UNSIGNED NOT NULL,
  event_type VARCHAR(80) NOT NULL,
  source VARCHAR(40) NOT NULL,
  provider_status VARCHAR(60) NULL,
  provider_amount DECIMAL(13,2) NULL,
  provider_currency CHAR(3) NULL,
  provider_reference VARCHAR(190) NULL,
  metadata JSON NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_payment_events_payment_time (payment_id, created_at),
  KEY idx_payment_events_type_time (event_type, created_at),
  CONSTRAINT fk_payment_events_payment FOREIGN KEY (payment_id) REFERENCES payments(id) ON DELETE CASCADE
) ENGINE=InnoDB;

INSERT INTO schema_migrations (version)
VALUES ('0019_harakapay_payment_enforcement')
ON DUPLICATE KEY UPDATE version = version;
