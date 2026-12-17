-- Additive migration for the RAGIZE Super Admin Control Center.

INSERT INTO roles (code, label)
VALUES ('super_admin', 'Super Administrator')
ON DUPLICATE KEY UPDATE label = VALUES(label);

CREATE TABLE IF NOT EXISTS system_events (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  event_id CHAR(36) NOT NULL UNIQUE,
  category VARCHAR(80) NOT NULL,
  severity ENUM('DEBUG','INFO','WARNING','ERROR','CRITICAL') NOT NULL DEFAULT 'INFO',
  description VARCHAR(1000) NOT NULL,
  actor_user_id BIGINT UNSIGNED NULL,
  ip_address VARBINARY(16) NULL,
  user_agent VARCHAR(500) NULL,
  request_id VARCHAR(128) NULL,
  metadata JSON NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_system_events_category_time (category, created_at),
  KEY idx_system_events_severity_time (severity, created_at),
  KEY idx_system_events_actor_time (actor_user_id, created_at),
  KEY idx_system_events_request (request_id),
  CONSTRAINT fk_system_events_actor FOREIGN KEY (actor_user_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS schema_migrations (
  version VARCHAR(120) NOT NULL PRIMARY KEY,
  applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

INSERT INTO schema_migrations (version)
VALUES ('0018_super_admin_control_center')
ON DUPLICATE KEY UPDATE version = version;
