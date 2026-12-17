ALTER TABLE products
  ADD KEY idx_products_seller_feed_latest (seller_id, status, deleted_at, approved_at, id),
  ADD KEY idx_products_seller_feed_updated (seller_id, status, deleted_at, updated_at, id);

INSERT INTO schema_migrations (version) VALUES ('0015_following_feed_indexes')
  ON DUPLICATE KEY UPDATE version = version;
