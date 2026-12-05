CREATE TABLE IF NOT EXISTS announcements (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  request_key VARCHAR(100) NOT NULL,
  subject VARCHAR(180) NOT NULL,
  heading VARCHAR(180) NOT NULL,
  message TEXT NOT NULL,
  cta_text VARCHAR(80) NULL,
  cta_url VARCHAR(2048) NULL,
  audience_type ENUM('service','marketing') NOT NULL,
  status ENUM('queued','sending','completed','completed_with_failures','failed') NOT NULL DEFAULT 'queued',
  registered_user_count INT UNSIGNED NOT NULL DEFAULT 0,
  newsletter_subscriber_count INT UNSIGNED NOT NULL DEFAULT 0,
  unique_recipient_count INT UNSIGNED NOT NULL DEFAULT 0,
  sent_count INT UNSIGNED NOT NULL DEFAULT 0,
  failed_count INT UNSIGNED NOT NULL DEFAULT 0,
  skipped_count INT UNSIGNED NOT NULL DEFAULT 0,
  created_by BIGINT UNSIGNED NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  started_at DATETIME NULL,
  completed_at DATETIME NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_announcements_request_key (request_key),
  KEY idx_announcements_status_created (status, created_at),
  CONSTRAINT fk_announcements_creator
    FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS announcement_recipients (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  announcement_id BIGINT UNSIGNED NOT NULL,
  email VARCHAR(254) NOT NULL,
  email_hash CHAR(64) NOT NULL,
  recipient_name VARCHAR(150) NULL,
  source ENUM('registered','newsletter','both') NOT NULL,
  user_id BIGINT UNSIGNED NULL,
  subscriber_id BIGINT UNSIGNED NULL,
  status ENUM('pending','processing','sent','failed','skipped') NOT NULL DEFAULT 'pending',
  attempts TINYINT UNSIGNED NOT NULL DEFAULT 0,
  available_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  locked_at DATETIME NULL,
  sent_at DATETIME NULL,
  last_error_code VARCHAR(60) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_announcement_recipient_email (announcement_id, email_hash),
  KEY idx_announcement_recipient_queue (status, available_at, id),
  KEY idx_announcement_recipient_parent (announcement_id, status),
  KEY idx_announcement_recipient_subscriber (subscriber_id),
  KEY idx_announcement_recipient_user (user_id),
  CONSTRAINT fk_announcement_recipient_announcement
    FOREIGN KEY (announcement_id) REFERENCES announcements(id) ON DELETE CASCADE,
  CONSTRAINT fk_announcement_recipient_user
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT fk_announcement_recipient_subscriber
    FOREIGN KEY (subscriber_id) REFERENCES newsletter_subscribers(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
