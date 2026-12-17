CREATE TABLE IF NOT EXISTS schema_migrations (
  version VARCHAR(120) NOT NULL PRIMARY KEY,
  applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS return_requests (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  request_number VARCHAR(40) NOT NULL,
  order_id BIGINT UNSIGNED NOT NULL,
  customer_id BIGINT UNSIGNED NOT NULL,
  status ENUM('requested','under_review','approved','rejected','awaiting_shipment','item_received','inspection','refund_processing','refunded','closed','cancelled','additional_info') NOT NULL DEFAULT 'requested',
  reason VARCHAR(80) NOT NULL,
  explanation TEXT NULL,
  admin_note TEXT NULL,
  refund_id BIGINT UNSIGNED NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_return_request_number (request_number),
  KEY idx_return_order_status (order_id,status),
  KEY idx_return_customer_status (customer_id,status,created_at),
  CONSTRAINT fk_return_order FOREIGN KEY (order_id) REFERENCES orders(id),
  CONSTRAINT fk_return_customer FOREIGN KEY (customer_id) REFERENCES users(id),
  CONSTRAINT fk_return_refund FOREIGN KEY (refund_id) REFERENCES refunds(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS return_request_items (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  return_request_id BIGINT UNSIGNED NOT NULL,
  order_item_id BIGINT UNSIGNED NOT NULL,
  quantity INT UNSIGNED NOT NULL,
  refund_amount DECIMAL(13,2) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_return_item (return_request_id,order_item_id),
  KEY idx_return_item_order_item (order_item_id),
  CONSTRAINT fk_return_item_request FOREIGN KEY (return_request_id) REFERENCES return_requests(id) ON DELETE CASCADE,
  CONSTRAINT fk_return_item_order_item FOREIGN KEY (order_item_id) REFERENCES order_items(id),
  CONSTRAINT chk_return_quantity CHECK (quantity > 0),
  CONSTRAINT chk_return_amount CHECK (refund_amount >= 0)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS return_evidence (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  return_request_id BIGINT UNSIGNED NOT NULL,
  uploaded_by BIGINT UNSIGNED NOT NULL,
  file_path VARCHAR(1024) NOT NULL,
  original_name VARCHAR(255) NULL,
  mime_type VARCHAR(100) NOT NULL,
  file_size INT UNSIGNED NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_return_evidence_request (return_request_id),
  CONSTRAINT fk_return_evidence_request FOREIGN KEY (return_request_id) REFERENCES return_requests(id) ON DELETE CASCADE,
  CONSTRAINT fk_return_evidence_user FOREIGN KEY (uploaded_by) REFERENCES users(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS return_status_history (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  return_request_id BIGINT UNSIGNED NOT NULL,
  old_status VARCHAR(40) NULL,
  new_status VARCHAR(40) NOT NULL,
  changed_by BIGINT UNSIGNED NULL,
  note TEXT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_return_history_request (return_request_id,created_at),
  CONSTRAINT fk_return_history_request FOREIGN KEY (return_request_id) REFERENCES return_requests(id) ON DELETE CASCADE,
  CONSTRAINT fk_return_history_user FOREIGN KEY (changed_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS conversations (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  customer_id BIGINT UNSIGNED NOT NULL,
  seller_id BIGINT UNSIGNED NOT NULL,
  product_id BIGINT UNSIGNED NOT NULL,
  variant_id BIGINT UNSIGNED NULL,
  status ENUM('open','closed','blocked') NOT NULL DEFAULT 'open',
  last_message_at DATETIME NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_conversation_context (customer_id,seller_id,product_id,variant_id),
  KEY idx_conversation_customer (customer_id,status,last_message_at),
  KEY idx_conversation_seller (seller_id,status,last_message_at),
  CONSTRAINT fk_conversation_customer FOREIGN KEY (customer_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_conversation_seller FOREIGN KEY (seller_id) REFERENCES seller_profiles(id) ON DELETE CASCADE,
  CONSTRAINT fk_conversation_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE,
  CONSTRAINT fk_conversation_variant FOREIGN KEY (variant_id) REFERENCES product_variants(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS conversation_messages (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  conversation_id BIGINT UNSIGNED NOT NULL,
  sender_id BIGINT UNSIGNED NOT NULL,
  body TEXT NOT NULL,
  read_at DATETIME NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_message_conversation (conversation_id,created_at),
  KEY idx_message_unread (conversation_id,read_at),
  CONSTRAINT fk_message_conversation FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE,
  CONSTRAINT fk_message_sender FOREIGN KEY (sender_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS message_attachments (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  message_id BIGINT UNSIGNED NOT NULL,
  uploaded_by BIGINT UNSIGNED NOT NULL,
  file_path VARCHAR(1024) NOT NULL,
  original_name VARCHAR(255) NULL,
  mime_type VARCHAR(100) NOT NULL,
  file_size INT UNSIGNED NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_message_attachment_message (message_id),
  CONSTRAINT fk_message_attachment_message FOREIGN KEY (message_id) REFERENCES conversation_messages(id) ON DELETE CASCADE,
  CONSTRAINT fk_message_attachment_user FOREIGN KEY (uploaded_by) REFERENCES users(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS message_reports (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  message_id BIGINT UNSIGNED NOT NULL,
  reported_by BIGINT UNSIGNED NOT NULL,
  reason VARCHAR(500) NOT NULL,
  status ENUM('open','reviewing','dismissed','action_taken') NOT NULL DEFAULT 'open',
  resolved_by BIGINT UNSIGNED NULL,
  resolved_at DATETIME NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_message_reports_status (status,created_at),
  CONSTRAINT fk_message_report_message FOREIGN KEY (message_id) REFERENCES conversation_messages(id) ON DELETE CASCADE,
  CONSTRAINT fk_message_report_user FOREIGN KEY (reported_by) REFERENCES users(id),
  CONSTRAINT fk_message_report_resolver FOREIGN KEY (resolved_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS review_images (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  review_id BIGINT UNSIGNED NOT NULL,
  uploaded_by BIGINT UNSIGNED NOT NULL,
  file_path VARCHAR(1024) NOT NULL,
  original_name VARCHAR(255) NULL,
  mime_type VARCHAR(100) NOT NULL,
  file_size INT UNSIGNED NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_review_images_review (review_id),
  CONSTRAINT fk_review_image_review FOREIGN KEY (review_id) REFERENCES product_reviews(id) ON DELETE CASCADE,
  CONSTRAINT fk_review_image_user FOREIGN KEY (uploaded_by) REFERENCES users(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS review_votes (
  review_id BIGINT UNSIGNED NOT NULL,
  user_id BIGINT UNSIGNED NOT NULL,
  vote TINYINT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (review_id,user_id),
  CONSTRAINT fk_review_vote_review FOREIGN KEY (review_id) REFERENCES product_reviews(id) ON DELETE CASCADE,
  CONSTRAINT fk_review_vote_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT chk_review_vote CHECK (vote IN (-1,1))
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS seller_reviews (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  seller_id BIGINT UNSIGNED NOT NULL,
  user_id BIGINT UNSIGNED NOT NULL,
  order_item_id BIGINT UNSIGNED NOT NULL,
  rating TINYINT UNSIGNED NOT NULL,
  feedback TEXT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_seller_review_purchase (user_id,order_item_id),
  KEY idx_seller_review_rating (seller_id,rating),
  CONSTRAINT fk_seller_review_seller FOREIGN KEY (seller_id) REFERENCES seller_profiles(id) ON DELETE CASCADE,
  CONSTRAINT fk_seller_review_user FOREIGN KEY (user_id) REFERENCES users(id),
  CONSTRAINT fk_seller_review_order_item FOREIGN KEY (order_item_id) REFERENCES order_items(id),
  CONSTRAINT chk_seller_review_rating CHECK (rating BETWEEN 1 AND 5)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS review_moderation_logs (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  review_id BIGINT UNSIGNED NOT NULL,
  moderated_by BIGINT UNSIGNED NULL,
  old_status VARCHAR(20) NULL,
  new_status VARCHAR(20) NOT NULL,
  reason TEXT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_review_moderation_review (review_id,created_at),
  CONSTRAINT fk_review_moderation_review FOREIGN KEY (review_id) REFERENCES product_reviews(id) ON DELETE CASCADE,
  CONSTRAINT fk_review_moderation_user FOREIGN KEY (moderated_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS reward_catalog (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(180) NOT NULL,
  description TEXT NULL,
  reward_type ENUM('discount_coupon','voucher','marketplace_reward') NOT NULL,
  points_required DECIMAL(13,4) UNSIGNED NOT NULL,
  value DECIMAL(13,2) UNSIGNED NOT NULL DEFAULT 0,
  status ENUM('active','inactive') NOT NULL DEFAULT 'active',
  stock_limit INT UNSIGNED NULL,
  redeemed_count INT UNSIGNED NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_reward_catalog_status (status,points_required)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS customer_referrals (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  referrer_id BIGINT UNSIGNED NOT NULL,
  referred_id BIGINT UNSIGNED NOT NULL,
  referral_code VARCHAR(32) NOT NULL,
  status ENUM('registered','qualified','rewarded','cancelled','expired') NOT NULL DEFAULT 'registered',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  qualified_at DATETIME NULL,
  rewarded_at DATETIME NULL,
  UNIQUE KEY uq_referral_referred (referred_id),
  KEY idx_referral_referrer_status (referrer_id,status),
  CONSTRAINT fk_referral_referrer FOREIGN KEY (referrer_id) REFERENCES users(id),
  CONSTRAINT fk_referral_referred FOREIGN KEY (referred_id) REFERENCES users(id)
) ENGINE=InnoDB;

INSERT INTO schema_migrations (version) VALUES ('0013_returns_messaging_reviews_rewards')
  ON DUPLICATE KEY UPDATE version = version;
