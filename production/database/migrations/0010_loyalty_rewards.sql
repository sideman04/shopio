CREATE TABLE IF NOT EXISTS schema_migrations (
  version VARCHAR(120) NOT NULL PRIMARY KEY,
  applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS reward_rules (
  id TINYINT UNSIGNED PRIMARY KEY,
  enabled TINYINT(1) NOT NULL DEFAULT 1,
  purchase_spend_per_point DECIMAL(13,2) NOT NULL DEFAULT 1000.00,
  points_per_purchase_unit DECIMAL(12,4) NOT NULL DEFAULT 1.0000,
  redemption_points_for_value DECIMAL(12,4) NOT NULL DEFAULT 100.0000,
  reward_value_per_redemption DECIMAL(13,2) NOT NULL DEFAULT 1000.00,
  minimum_purchase DECIMAL(13,2) NOT NULL DEFAULT 0.00,
  maximum_redemption_value DECIMAL(13,2) NOT NULL DEFAULT 50000.00,
  review_bonus_points INT UNSIGNED NOT NULL DEFAULT 25,
  referral_bonus_points INT UNSIGNED NOT NULL DEFAULT 100,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT chk_reward_rules_positive CHECK (
    purchase_spend_per_point > 0 AND points_per_purchase_unit > 0
    AND redemption_points_for_value > 0 AND reward_value_per_redemption > 0
  )
) ENGINE=InnoDB;

INSERT INTO reward_rules (id) VALUES (1)
  ON DUPLICATE KEY UPDATE id=id;

CREATE TABLE IF NOT EXISTS reward_tiers (
  id TINYINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  code ENUM('bronze','silver','gold','platinum') NOT NULL,
  name VARCHAR(60) NOT NULL,
  qualification_points INT UNSIGNED NOT NULL,
  bonus_percent DECIMAL(5,2) NOT NULL DEFAULT 0,
  benefits JSON NULL,
  sort_order TINYINT UNSIGNED NOT NULL DEFAULT 0,
  UNIQUE KEY uq_reward_tier_code (code),
  KEY idx_reward_tier_qualification (qualification_points)
) ENGINE=InnoDB;

INSERT INTO reward_tiers (code,name,qualification_points,bonus_percent,benefits,sort_order) VALUES
('bronze','Bronze',0,0,'{"description":"Standard rewards membership"}',1),
('silver','Silver',5000,5,'{"description":"5% bonus rewards"}',2),
('gold','Gold',15000,10,'{"description":"10% bonus rewards"}',3),
('platinum','Platinum',40000,15,'{"description":"15% bonus rewards"}',4)
ON DUPLICATE KEY UPDATE name=VALUES(name), qualification_points=VALUES(qualification_points), bonus_percent=VALUES(bonus_percent), benefits=VALUES(benefits), sort_order=VALUES(sort_order);

CREATE TABLE IF NOT EXISTS reward_accounts (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT UNSIGNED NOT NULL,
  available_points DECIMAL(14,4) NOT NULL DEFAULT 0,
  pending_points DECIMAL(14,4) NOT NULL DEFAULT 0,
  lifetime_earned_points DECIMAL(14,4) NOT NULL DEFAULT 0,
  redeemed_points DECIMAL(14,4) NOT NULL DEFAULT 0,
  qualifying_purchase_points DECIMAL(14,4) NOT NULL DEFAULT 0,
  tier_code ENUM('bronze','silver','gold','platinum') NOT NULL DEFAULT 'bronze',
  suspended TINYINT(1) NOT NULL DEFAULT 0,
  suspended_reason VARCHAR(500) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_reward_account_user (user_id),
  CONSTRAINT fk_reward_account_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT chk_reward_account_values CHECK (available_points >= 0 AND pending_points >= 0 AND lifetime_earned_points >= 0 AND redeemed_points >= 0)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS reward_transactions (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  reference VARCHAR(80) NOT NULL,
  user_id BIGINT UNSIGNED NOT NULL,
  type ENUM('earned','redeemed','reversed','expired','promotional_bonus','referral_bonus','review_bonus','admin_adjustment') NOT NULL,
  points DECIMAL(14,4) NOT NULL,
  balance_after DECIMAL(14,4) NOT NULL,
  source_type VARCHAR(40) NULL,
  source_id BIGINT UNSIGNED NULL,
  source_reference VARCHAR(190) NULL,
  reason VARCHAR(500) NULL,
  expires_at DATETIME NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_reward_transaction_reference (reference),
  UNIQUE KEY uq_reward_transaction_source (user_id,type,source_type,source_id),
  KEY idx_reward_transaction_user_date (user_id,created_at),
  KEY idx_reward_transaction_expiry (expires_at),
  CONSTRAINT fk_reward_transaction_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS reward_campaigns (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(150) NOT NULL,
  description VARCHAR(500) NULL,
  bonus_points DECIMAL(14,4) NOT NULL,
  start_at DATETIME NOT NULL,
  end_at DATETIME NOT NULL,
  status ENUM('draft','active','paused','ended') NOT NULL DEFAULT 'draft',
  created_by BIGINT UNSIGNED NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_reward_campaign_status_dates (status,start_at,end_at),
  CONSTRAINT fk_reward_campaign_creator FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT chk_reward_campaign_dates CHECK (end_at >= start_at),
  CONSTRAINT chk_reward_campaign_points CHECK (bonus_points > 0)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS reward_redemptions (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  reference VARCHAR(80) NOT NULL,
  user_id BIGINT UNSIGNED NOT NULL,
  order_id BIGINT UNSIGNED NULL,
  points DECIMAL(14,4) NOT NULL,
  discount_amount DECIMAL(13,2) NOT NULL,
  status ENUM('reserved','applied','reversed','cancelled') NOT NULL DEFAULT 'reserved',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_reward_redemption_reference (reference),
  UNIQUE KEY uq_reward_redemption_order (order_id),
  KEY idx_reward_redemption_user_date (user_id,created_at),
  CONSTRAINT fk_reward_redemption_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_reward_redemption_order FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE SET NULL,
  CONSTRAINT chk_reward_redemption_positive CHECK (points > 0 AND discount_amount >= 0)
) ENGINE=InnoDB;

INSERT INTO schema_migrations (version) VALUES ('0010_loyalty_rewards')
  ON DUPLICATE KEY UPDATE version = version;
