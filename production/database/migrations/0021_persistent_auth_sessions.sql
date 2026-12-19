SET NAMES utf8mb4;
SET time_zone = '+00:00';

ALTER TABLE sessions
  ADD COLUMN remember_hash CHAR(64) NULL AFTER csrf_hash,
  ADD COLUMN remember_previous_hash CHAR(64) NULL AFTER remember_hash,
  ADD COLUMN remember_family_hash CHAR(64) NULL AFTER remember_previous_hash,
  ADD COLUMN remember_expires_at DATETIME NULL AFTER remember_family_hash,
  ADD COLUMN remember_revoked_at DATETIME NULL AFTER remember_expires_at,
  ADD UNIQUE KEY uq_sessions_remember_hash (remember_hash),
  ADD KEY idx_sessions_remember_previous (remember_previous_hash),
  ADD KEY idx_sessions_remember_expiry (remember_expires_at);

INSERT INTO schema_migrations (version)
VALUES ('0021_persistent_auth_sessions')
ON DUPLICATE KEY UPDATE version = version;
