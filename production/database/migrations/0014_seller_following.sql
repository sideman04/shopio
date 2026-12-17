CREATE TABLE IF NOT EXISTS seller_followers (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  buyer_id BIGINT UNSIGNED NOT NULL,
  seller_id BIGINT UNSIGNED NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_seller_followers_buyer_seller (buyer_id, seller_id),
  KEY idx_seller_followers_buyer_created (buyer_id, created_at, id),
  KEY idx_seller_followers_seller_created (seller_id, created_at, id),
  CONSTRAINT fk_seller_followers_buyer FOREIGN KEY (buyer_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_seller_followers_seller FOREIGN KEY (seller_id) REFERENCES seller_profiles(id) ON DELETE CASCADE
) ENGINE=InnoDB;

INSERT INTO schema_migrations (version) VALUES ('0014_seller_following')
  ON DUPLICATE KEY UPDATE version = version;