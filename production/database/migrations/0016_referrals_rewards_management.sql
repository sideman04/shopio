ALTER TABLE reward_rules
  ADD COLUMN referrals_enabled TINYINT(1) NOT NULL DEFAULT 1,
  ADD COLUMN referral_reward_points DECIMAL(14,4) NOT NULL DEFAULT 100.0000,
  ADD COLUMN welcome_bonus_points DECIMAL(14,4) NOT NULL DEFAULT 0.0000,
  ADD COLUMN minimum_qualifying_purchase DECIMAL(13,2) NOT NULL DEFAULT 0.00,
  ADD COLUMN qualifying_order_status ENUM('confirmed','processing','partially_shipped','shipped','delivered') NOT NULL DEFAULT 'delivered',
  ADD COLUMN maximum_referrals_per_customer INT UNSIGNED NULL DEFAULT NULL,
  ADD COLUMN referral_eligibility_rules JSON NULL,
  ADD COLUMN reward_approval_mode ENUM('automatic','manual') NOT NULL DEFAULT 'automatic',
  ADD COLUMN referral_expiration_days INT UNSIGNED NULL DEFAULT NULL,
  ADD COLUMN fraud_prevention_rules JSON NULL,
  ADD COLUMN conversion_enabled TINYINT(1) NOT NULL DEFAULT 0,
  ADD COLUMN conversion_points DECIMAL(14,4) NOT NULL DEFAULT 100.0000,
  ADD COLUMN conversion_amount DECIMAL(13,2) NOT NULL DEFAULT 1000.00,
  ADD COLUMN minimum_conversion_points DECIMAL(14,4) NOT NULL DEFAULT 100.0000,
  ADD COLUMN minimum_withdrawal_amount DECIMAL(13,2) NOT NULL DEFAULT 1000.00,
  ADD COLUMN maximum_withdrawal_amount DECIMAL(13,2) NOT NULL DEFAULT 1000000.00,
  ADD COLUMN payout_methods JSON NULL,
  ADD COLUMN withdrawal_approval_mode ENUM('manual','automatic') NOT NULL DEFAULT 'manual',
  ADD COLUMN withdrawal_processing_days SMALLINT UNSIGNED NOT NULL DEFAULT 5;

ALTER TABLE reward_transactions
  MODIFY COLUMN type ENUM(
    'earned','redeemed','reversed','expired','promotional_bonus','referral_bonus',
    'review_bonus','admin_adjustment','referral_pending','referral_reversal',
    'conversion_pending','conversion_reversal'
  ) NOT NULL;

ALTER TABLE customer_referrals
  MODIFY COLUMN status ENUM(
    'pending','registered','qualifying_purchase_completed','rewarded','rejected',
    'suspended','expired','qualified','cancelled'
  ) NOT NULL DEFAULT 'registered',
  ADD COLUMN qualified_order_id BIGINT UNSIGNED NULL,
  ADD COLUMN reward_points DECIMAL(14,4) NOT NULL DEFAULT 0.0000,
  ADD COLUMN expires_at DATETIME NULL,
  ADD COLUMN rejected_reason VARCHAR(500) NULL,
  ADD COLUMN reviewed_by BIGINT UNSIGNED NULL,
  ADD COLUMN reviewed_at DATETIME NULL,
  ADD COLUMN updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  ADD KEY idx_referral_status_created (status,created_at,id),
  ADD KEY idx_referral_qualified_order (qualified_order_id),
  ADD CONSTRAINT fk_referral_qualified_order FOREIGN KEY (qualified_order_id) REFERENCES orders(id) ON DELETE SET NULL,
  ADD CONSTRAINT fk_referral_reviewer FOREIGN KEY (reviewed_by) REFERENCES users(id) ON DELETE SET NULL;

UPDATE customer_referrals SET status='registered' WHERE status='qualified';
UPDATE customer_referrals SET status='rejected' WHERE status='cancelled';

ALTER TABLE customer_referrals
  MODIFY COLUMN status ENUM(
    'pending','registered','qualifying_purchase_completed','rewarded','rejected','suspended','expired'
  ) NOT NULL DEFAULT 'registered';

CREATE TABLE IF NOT EXISTS referral_codes (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT UNSIGNED NOT NULL,
  code VARCHAR(32) NOT NULL,
  active TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_referral_code_user (user_id),
  UNIQUE KEY uq_referral_code_value (code),
  CONSTRAINT fk_referral_code_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS reward_conversions (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  reference VARCHAR(80) NOT NULL,
  user_id BIGINT UNSIGNED NOT NULL,
  points DECIMAL(14,4) NOT NULL,
  amount DECIMAL(13,2) NOT NULL,
  conversion_points DECIMAL(14,4) NOT NULL,
  conversion_amount DECIMAL(13,2) NOT NULL,
  payout_method VARCHAR(60) NOT NULL,
  payout_details JSON NULL,
  status ENUM('pending','approved','rejected','completed') NOT NULL DEFAULT 'pending',
  admin_note VARCHAR(500) NULL,
  reviewed_by BIGINT UNSIGNED NULL,
  reviewed_at DATETIME NULL,
  completed_at DATETIME NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_reward_conversion_reference (reference),
  KEY idx_reward_conversion_user_date (user_id,created_at,id),
  KEY idx_reward_conversion_status_date (status,created_at,id),
  CONSTRAINT fk_reward_conversion_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_reward_conversion_reviewer FOREIGN KEY (reviewed_by) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT chk_reward_conversion_values CHECK (points > 0 AND amount > 0 AND conversion_points > 0 AND conversion_amount > 0)
) ENGINE=InnoDB;

INSERT INTO schema_migrations (version) VALUES ('0016_referrals_rewards_management')
  ON DUPLICATE KEY UPDATE version = version;