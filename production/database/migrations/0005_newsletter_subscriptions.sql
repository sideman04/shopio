CREATE TABLE IF NOT EXISTS newsletter_subscribers (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  email VARCHAR(254) NOT NULL,
  email_hash CHAR(64) NOT NULL,
  user_id BIGINT UNSIGNED NULL,
  status ENUM('subscribed','unsubscribed') NOT NULL DEFAULT 'subscribed',
  consent_text VARCHAR(255) NOT NULL,
  consented_at DATETIME NOT NULL,
  unsubscribed_at DATETIME NULL,
  unsubscribe_token_hash CHAR(64) NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_newsletter_subscribers_hash (email_hash),
  KEY idx_newsletter_subscribers_status (status),
  KEY idx_newsletter_subscribers_user (user_id),
  CONSTRAINT fk_newsletter_subscribers_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
