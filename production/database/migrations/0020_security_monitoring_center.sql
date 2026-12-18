SET NAMES utf8mb4;
SET time_zone = '+00:00';

CREATE TABLE IF NOT EXISTS schema_migrations (
  version VARCHAR(120) NOT NULL PRIMARY KEY,
  applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS security_events (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  request_id VARCHAR(128) NULL,
  rule_code VARCHAR(80) NOT NULL,
  category VARCHAR(80) NOT NULL,
  severity ENUM('INFO','LOW','MEDIUM','HIGH','CRITICAL') NOT NULL,
  confidence TINYINT UNSIGNED NOT NULL DEFAULT 0,
  action ENUM('ALLOWED','BLOCKED','AUTO_BLOCKED','RATE_LIMITED') NOT NULL DEFAULT 'ALLOWED',
  http_method VARCHAR(12) NOT NULL,
  endpoint VARCHAR(500) NOT NULL,
  query_keys JSON NULL,
  actor_user_id BIGINT UNSIGNED NULL,
  source_ip VARBINARY(16) NULL,
  user_agent VARCHAR(500) NULL,
  response_status SMALLINT UNSIGNED NOT NULL,
  details JSON NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_security_events_ip_time (source_ip, created_at),
  KEY idx_security_events_actor_time (actor_user_id, created_at),
  KEY idx_security_events_severity_time (severity, created_at),
  KEY idx_security_events_category_time (category, created_at),
  KEY idx_security_events_endpoint_time (endpoint(191), created_at),
  KEY idx_security_events_request (request_id),
  CONSTRAINT fk_security_events_actor FOREIGN KEY (actor_user_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS security_endpoint_metrics (
  bucket_started_at DATETIME NOT NULL,
  http_method VARCHAR(12) NOT NULL,
  endpoint_hash CHAR(64) NOT NULL,
  endpoint VARCHAR(500) NOT NULL,
  request_count BIGINT UNSIGNED NOT NULL DEFAULT 0,
  error_count BIGINT UNSIGNED NOT NULL DEFAULT 0,
  blocked_count BIGINT UNSIGNED NOT NULL DEFAULT 0,
  last_request_at DATETIME NOT NULL,
  PRIMARY KEY (bucket_started_at, http_method, endpoint_hash),
  KEY idx_security_endpoint_metrics_endpoint (http_method, endpoint_hash, bucket_started_at),
  KEY idx_security_endpoint_metrics_bucket (bucket_started_at)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS security_ip_rules (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  ip_address VARBINARY(16) NOT NULL,
  rule_type ENUM('BLOCK','ALLOWLIST') NOT NULL,
  reason VARCHAR(500) NOT NULL,
  expires_at DATETIME NULL,
  created_by BIGINT UNSIGNED NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_security_ip_rule (ip_address),
  KEY idx_security_ip_rules_expiry (rule_type, expires_at),
  CONSTRAINT fk_security_ip_rules_creator FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS security_settings (
  setting_key VARCHAR(80) NOT NULL PRIMARY KEY,
  setting_value VARCHAR(500) NOT NULL,
  updated_by BIGINT UNSIGNED NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_security_settings_updater FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

INSERT INTO security_settings (setting_key, setting_value) VALUES
  ('monitoring_enabled', '1'),
  ('automatic_blocking_enabled', '0'),
  ('automatic_block_threshold', '10'),
  ('automatic_block_window_minutes', '10'),
  ('automatic_block_duration_minutes', '60'),
  ('automatic_block_confidence_threshold', '85'),
  ('event_retention_days', '90')
ON DUPLICATE KEY UPDATE setting_key = VALUES(setting_key);

INSERT INTO schema_migrations (version) VALUES ('0020_security_monitoring_center')
  ON DUPLICATE KEY UPDATE version = version;
