CREATE TABLE IF NOT EXISTS schema_migrations (
  version VARCHAR(120) NOT NULL PRIMARY KEY,
  applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS product_behavior_events (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT UNSIGNED NULL,
  anonymous_id CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL,
  event_type ENUM(
    'product_view','category_view','search','add_to_cart','remove_from_cart',
    'add_to_wishlist','remove_from_wishlist','purchase','product_click','filter_selection','brand_interaction'
  ) NOT NULL,
  product_id BIGINT UNSIGNED NULL,
  category_id BIGINT UNSIGNED NULL,
  search_query VARCHAR(200) NULL,
  session_id CHAR(43) CHARACTER SET ascii COLLATE ascii_bin NULL,
  occurred_at DATETIME NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_product_behavior_user_time (user_id, occurred_at),
  KEY idx_product_behavior_anon_time (anonymous_id, occurred_at),
  KEY idx_product_behavior_product_time (product_id, event_type, occurred_at),
  KEY idx_product_behavior_category_time (category_id, event_type, occurred_at),
  KEY idx_product_behavior_search_time (search_query, occurred_at),
  CONSTRAINT fk_product_behavior_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_product_behavior_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE,
  CONSTRAINT fk_product_behavior_category FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE CASCADE,
  CONSTRAINT chk_product_behavior_identity CHECK (
    (user_id IS NOT NULL AND anonymous_id IS NULL)
    OR (user_id IS NULL AND anonymous_id IS NOT NULL)
  )
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS recommendation_cache (
  cache_key CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  payload JSON NOT NULL,
  expires_at DATETIME NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_recommendation_cache_expiry (expires_at)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS customer_category_preferences (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT UNSIGNED NULL,
  anonymous_id CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL,
  category_id BIGINT UNSIGNED NOT NULL,
  preference_score DECIMAL(12,4) NOT NULL DEFAULT 0,
  event_count INT UNSIGNED NOT NULL DEFAULT 0,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_category_preference_user (user_id, category_id),
  UNIQUE KEY uq_category_preference_anon (anonymous_id, category_id),
  KEY idx_category_preference_score (category_id, preference_score),
  CONSTRAINT fk_category_preference_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_category_preference_category FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE CASCADE,
  CONSTRAINT chk_category_preference_identity CHECK (
    (user_id IS NOT NULL AND anonymous_id IS NULL)
    OR (user_id IS NULL AND anonymous_id IS NOT NULL)
  )
) ENGINE=InnoDB;

INSERT INTO schema_migrations (version) VALUES ('0009_product_discovery')
  ON DUPLICATE KEY UPDATE version = version;
