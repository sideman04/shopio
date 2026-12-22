-- Ragize/Shopio Marketplace Production Schema
-- Compatible with MySQL 8.0+ and MariaDB 10.4+.
-- Import into the database you created in cPanel; do not use this file to create a new database name.
-- Review migrations before upgrading an existing production database.
-- PHP must still enforce authorization, transactions, validation, and payment-provider security.

SET NAMES utf8mb4;
SET time_zone = '+00:00';

-- ---------------------------------------------------------------------------
-- LOOKUP TABLES / USERS / ROLES
-- ---------------------------------------------------------------------------

CREATE TABLE roles (
  id SMALLINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  code VARCHAR(32) NOT NULL UNIQUE,
  label VARCHAR(80) NOT NULL
) ENGINE=InnoDB;

INSERT INTO roles (code,label) VALUES
 ('customer','Customer'),('seller','Seller'),('admin','Administrator'),('super_admin','Super Administrator');

CREATE TABLE users (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  full_name VARCHAR(150) NOT NULL,
  email VARCHAR(254) NOT NULL UNIQUE,
  phone VARCHAR(32) NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  status ENUM('pending','active','suspended','disabled') NOT NULL DEFAULT 'active',
  email_verified_at DATETIME NULL,
  phone_verified_at DATETIME NULL,
  last_login_at DATETIME NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deleted_at DATETIME NULL,
  KEY idx_users_status_created (status,created_at)
) ENGINE=InnoDB;

-- Many-to-many: one account may have more than one role.
CREATE TABLE user_roles (
  user_id BIGINT UNSIGNED NOT NULL,
  role_id SMALLINT UNSIGNED NOT NULL,
  assigned_by BIGINT UNSIGNED NULL,
  assigned_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id,role_id),
  KEY idx_user_roles_role (role_id,user_id),
  CONSTRAINT fk_user_roles_user FOREIGN KEY (user_id) REFERENCES users(id),
  CONSTRAINT fk_user_roles_role FOREIGN KEY (role_id) REFERENCES roles(id),
  CONSTRAINT fk_user_roles_assigner FOREIGN KEY (assigned_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE auth_tokens (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT UNSIGNED NOT NULL,
  token_hash CHAR(64) NOT NULL UNIQUE,
  purpose ENUM('email_verify','password_reset','phone_verify') NOT NULL,
  expires_at DATETIME NOT NULL,
  used_at DATETIME NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_auth_tokens_user_purpose (user_id,purpose,expires_at),
  CONSTRAINT fk_auth_tokens_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE sessions (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT UNSIGNED NOT NULL,
  token_hash CHAR(64) NOT NULL UNIQUE,
  csrf_hash CHAR(64) NULL,
  remember_hash CHAR(64) NULL UNIQUE,
  remember_previous_hash CHAR(64) NULL,
  remember_family_hash CHAR(64) NULL,
  remember_expires_at DATETIME NULL,
  remember_revoked_at DATETIME NULL,
  ip_address VARBINARY(16) NULL,
  user_agent VARCHAR(500) NULL,
  last_used_at DATETIME NULL,
  expires_at DATETIME NOT NULL,
  absolute_expires_at DATETIME NOT NULL,
  revoked_at DATETIME NULL,
  revoked_reason VARCHAR(64) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_sessions_user (user_id, revoked_at, expires_at),
  KEY idx_sessions_expiry (expires_at),
  KEY idx_sessions_remember_previous (remember_previous_hash),
  KEY idx_sessions_remember_expiry (remember_expires_at),
  CONSTRAINT fk_sessions_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE countries (
  code CHAR(2) PRIMARY KEY,
  name VARCHAR(100) NOT NULL UNIQUE
) ENGINE=InnoDB;
INSERT INTO countries (code,name) VALUES ('TZ','Tanzania'),('KE','Kenya'),('UG','Uganda');

CREATE TABLE regions (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  country_code CHAR(2) NOT NULL,
  name VARCHAR(100) NOT NULL,
  UNIQUE KEY uq_region_country_name (country_code,name),
  CONSTRAINT fk_regions_country FOREIGN KEY (country_code) REFERENCES countries(code)
) ENGINE=InnoDB;

CREATE TABLE cities (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  region_id BIGINT UNSIGNED NOT NULL,
  name VARCHAR(100) NOT NULL,
  UNIQUE KEY uq_city_region_name (region_id,name),
  CONSTRAINT fk_cities_region FOREIGN KEY (region_id) REFERENCES regions(id)
) ENGINE=InnoDB;

CREATE TABLE addresses (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT UNSIGNED NOT NULL,
  label VARCHAR(60) NULL,
  recipient_name VARCHAR(150) NOT NULL,
  phone VARCHAR(32) NOT NULL,
  city_id BIGINT UNSIGNED NOT NULL,
  district VARCHAR(100) NULL,
  street_address VARCHAR(255) NOT NULL,
  postal_code VARCHAR(24) NULL,
  delivery_instructions VARCHAR(500) NULL,
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_addresses_user_default (user_id,is_default),
  CONSTRAINT fk_addresses_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_addresses_city FOREIGN KEY (city_id) REFERENCES cities(id)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------------
-- SELLERS
-- ---------------------------------------------------------------------------

CREATE TABLE seller_profiles (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT UNSIGNED NOT NULL UNIQUE,
  store_name VARCHAR(150) NOT NULL,
  store_slug VARCHAR(180) NOT NULL UNIQUE,
  store_description TEXT NULL,
  logo_url VARCHAR(2048) NULL,
  banner_url VARCHAR(2048) NULL,
  business_category VARCHAR(120) NULL,
  contact_phone VARCHAR(32) NULL,
  region_id BIGINT UNSIGNED NULL,
  city_id BIGINT UNSIGNED NULL,
  address VARCHAR(255) NULL,
  preferences JSON NULL,
  verification_status ENUM('not_submitted','pending','approved','rejected') NOT NULL DEFAULT 'not_submitted',
  verification_notes TEXT NULL,
  verified_by BIGINT UNSIGNED NULL,
  verified_at DATETIME NULL,
  commission_rate DECIMAL(5,2) NOT NULL DEFAULT 10.00,
  status ENUM('active','paused','suspended','closed') NOT NULL DEFAULT 'active',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_seller_status_verification (status,verification_status),
  KEY idx_seller_city (city_id),
  CONSTRAINT fk_seller_user FOREIGN KEY (user_id) REFERENCES users(id),
  CONSTRAINT fk_seller_region FOREIGN KEY (region_id) REFERENCES regions(id) ON DELETE SET NULL,
  CONSTRAINT fk_seller_city FOREIGN KEY (city_id) REFERENCES cities(id) ON DELETE SET NULL,
  CONSTRAINT fk_seller_verifier FOREIGN KEY (verified_by) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT chk_seller_commission CHECK (commission_rate BETWEEN 0 AND 100)
) ENGINE=InnoDB;

CREATE TABLE seller_followers (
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

-- Business documents uploaded by a seller for verification. Files are stored
-- outside the document root; only generated paths/URLs are persisted.
CREATE TABLE seller_documents (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  seller_id BIGINT UNSIGNED NOT NULL,
  document_type VARCHAR(60) NOT NULL,
  label VARCHAR(120) NULL,
  file_url VARCHAR(2048) NOT NULL,
  file_path VARCHAR(500) NOT NULL,
  original_name VARCHAR(255) NULL,
  mime_type VARCHAR(100) NOT NULL,
  size_bytes BIGINT UNSIGNED NOT NULL DEFAULT 0,
  status ENUM('pending','approved','rejected') NOT NULL DEFAULT 'pending',
  review_notes VARCHAR(500) NULL,
  reviewed_by BIGINT UNSIGNED NULL,
  reviewed_at DATETIME NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_seller_documents_seller (seller_id, created_at),
  CONSTRAINT fk_seller_documents_seller FOREIGN KEY (seller_id) REFERENCES seller_profiles(id) ON DELETE CASCADE,
  CONSTRAINT fk_seller_documents_reviewer FOREIGN KEY (reviewed_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------------
-- CATALOG: CATEGORIES / PRODUCTS / VARIANTS / STOCK
-- ---------------------------------------------------------------------------

CREATE TABLE categories (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  parent_id BIGINT UNSIGNED NULL,
  name VARCHAR(120) NOT NULL,
  slug VARCHAR(150) NOT NULL UNIQUE,
  description TEXT NULL,
  image_url VARCHAR(2048) NULL,
  sort_order INT NOT NULL DEFAULT 0,
  status ENUM('active','inactive') NOT NULL DEFAULT 'active',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_categories_parent_status (parent_id,status,sort_order),
  KEY idx_categories_status_parent_sort (status,parent_id,sort_order),
  KEY idx_categories_name_status (name,status),
  CONSTRAINT fk_categories_parent FOREIGN KEY (parent_id) REFERENCES categories(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE products (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  seller_id BIGINT UNSIGNED NOT NULL,
  category_id BIGINT UNSIGNED NULL,
  name VARCHAR(200) NOT NULL,
  slug VARCHAR(230) NOT NULL UNIQUE,
  short_description VARCHAR(500) NULL,
  description MEDIUMTEXT NULL,
  brand VARCHAR(120) NULL,
  condition_type ENUM('new','used','refurbished') NOT NULL DEFAULT 'new',
  status ENUM('draft','pending_review','active','rejected','archived') NOT NULL DEFAULT 'draft',
  rejection_reason TEXT NULL,
  approved_by BIGINT UNSIGNED NULL,
  approved_at DATETIME NULL,
  currency CHAR(3) NOT NULL DEFAULT 'TZS',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deleted_at DATETIME NULL,
  KEY idx_products_catalog (status,category_id,created_at,id),
  KEY idx_products_seller_status (seller_id,status,updated_at),
  KEY idx_products_seller_feed_latest (seller_id,status,deleted_at,approved_at,id),
  KEY idx_products_seller_feed_updated (seller_id,status,deleted_at,updated_at,id),
  FULLTEXT KEY ft_products_search (name,short_description,description,brand),
  CONSTRAINT fk_products_seller FOREIGN KEY (seller_id) REFERENCES seller_profiles(id),
  CONSTRAINT fk_products_category FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE SET NULL,
  CONSTRAINT fk_products_approver FOREIGN KEY (approved_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- Every purchasable SKU is a variant. Simple products have one default variant.
-- Price and stock belong to the SKU, not duplicated on products.
CREATE TABLE product_variants (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  product_id BIGINT UNSIGNED NOT NULL,
  sku VARCHAR(100) NOT NULL UNIQUE,
  variant_name VARCHAR(150) NOT NULL DEFAULT 'Default',
  price DECIMAL(13,2) NOT NULL,
  compare_at_price DECIMAL(13,2) NULL,
  cost_price DECIMAL(13,2) NULL,
  weight_grams INT UNSIGNED NULL,
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_variants_product_active (product_id,is_active),
  KEY idx_variants_price (price),
  CONSTRAINT fk_variants_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE,
  CONSTRAINT chk_variant_price CHECK (price >= 0),
  CONSTRAINT chk_variant_compare CHECK (compare_at_price IS NULL OR compare_at_price >= price),
  CONSTRAINT chk_variant_cost CHECK (cost_price IS NULL OR cost_price >= 0)
) ENGINE=InnoDB;

-- Normalized variant options (e.g. Color=Black, Size=M), not a JSON attribute blob.
CREATE TABLE product_option_types (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  product_id BIGINT UNSIGNED NOT NULL,
  name VARCHAR(60) NOT NULL,
  UNIQUE KEY uq_product_option_name (product_id,name),
  CONSTRAINT fk_option_types_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE product_option_values (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  option_type_id BIGINT UNSIGNED NOT NULL,
  value VARCHAR(100) NOT NULL,
  UNIQUE KEY uq_option_value (option_type_id,value),
  CONSTRAINT fk_option_values_type FOREIGN KEY (option_type_id) REFERENCES product_option_types(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE variant_option_values (
  variant_id BIGINT UNSIGNED NOT NULL,
  option_value_id BIGINT UNSIGNED NOT NULL,
  PRIMARY KEY (variant_id,option_value_id),
  KEY idx_variant_option_value (option_value_id,variant_id),
  CONSTRAINT fk_vov_variant FOREIGN KEY (variant_id) REFERENCES product_variants(id) ON DELETE CASCADE,
  CONSTRAINT fk_vov_value FOREIGN KEY (option_value_id) REFERENCES product_option_values(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE product_images (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  product_id BIGINT UNSIGNED NOT NULL,
  image_url VARCHAR(2048) NOT NULL,
  alt_text VARCHAR(255) NULL,
  sort_order SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  is_primary BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_product_images_order (product_id,sort_order),
  CONSTRAINT fk_product_images_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE inventory (
  variant_id BIGINT UNSIGNED PRIMARY KEY,
  quantity_on_hand INT UNSIGNED NOT NULL DEFAULT 0,
  quantity_reserved INT UNSIGNED NOT NULL DEFAULT 0,
  low_stock_threshold INT UNSIGNED NOT NULL DEFAULT 5,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_inventory_variant FOREIGN KEY (variant_id) REFERENCES product_variants(id),
  CONSTRAINT chk_inventory_reserved CHECK (quantity_reserved <= quantity_on_hand)
) ENGINE=InnoDB;

CREATE TABLE inventory_movements (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  variant_id BIGINT UNSIGNED NOT NULL,
  changed_by BIGINT UNSIGNED NULL,
  movement_type ENUM('opening','restock','sale','return','adjustment','release_reservation') NOT NULL,
  quantity_delta INT NOT NULL,
  reference_type VARCHAR(40) NULL,
  reference_id BIGINT UNSIGNED NULL,
  note VARCHAR(500) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_inventory_variant_date (variant_id,created_at),
  KEY idx_inventory_reference (reference_type,reference_id),
  CONSTRAINT fk_movement_variant FOREIGN KEY (variant_id) REFERENCES product_variants(id),
  CONSTRAINT fk_movement_user FOREIGN KEY (changed_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------------
-- CART / WISHLIST
-- ---------------------------------------------------------------------------

CREATE TABLE carts (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT UNSIGNED NULL,
  session_token_hash CHAR(64) NULL UNIQUE,
  status ENUM('active','converted','abandoned') NOT NULL DEFAULT 'active',
  expires_at DATETIME NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  activity_version BIGINT UNSIGNED NOT NULL DEFAULT 0,
  KEY idx_carts_user_status (user_id,status,updated_at),
  KEY idx_carts_expiry (status,expires_at),
  KEY idx_carts_abandoned_reminder (status,updated_at,id),
  CONSTRAINT fk_carts_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE cart_items (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  cart_id BIGINT UNSIGNED NOT NULL,
  variant_id BIGINT UNSIGNED NOT NULL,
  quantity INT UNSIGNED NOT NULL DEFAULT 1,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_cart_variant (cart_id,variant_id),
  CONSTRAINT fk_cart_item_cart FOREIGN KEY (cart_id) REFERENCES carts(id) ON DELETE CASCADE,
  CONSTRAINT fk_cart_item_variant FOREIGN KEY (variant_id) REFERENCES product_variants(id),
  CONSTRAINT chk_cart_quantity CHECK (quantity > 0)
) ENGINE=InnoDB;

CREATE TABLE wishlists (
  user_id BIGINT UNSIGNED NOT NULL,
  product_id BIGINT UNSIGNED NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id,product_id),
  KEY idx_wishlist_product (product_id),
  CONSTRAINT fk_wishlist_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_wishlist_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------------
-- PROMOTIONS
-- ---------------------------------------------------------------------------

CREATE TABLE coupons (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  code VARCHAR(60) NOT NULL UNIQUE,
  description VARCHAR(255) NULL,
  discount_type ENUM('percentage','fixed') NOT NULL,
  discount_value DECIMAL(13,2) NOT NULL,
  minimum_order_amount DECIMAL(13,2) NOT NULL DEFAULT 0,
  maximum_discount_amount DECIMAL(13,2) NULL,
  usage_limit INT UNSIGNED NULL,
  per_user_limit INT UNSIGNED NULL,
  starts_at DATETIME NULL,
  expires_at DATETIME NULL,
  status ENUM('active','inactive','expired') NOT NULL DEFAULT 'active',
  created_by BIGINT UNSIGNED NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_coupon_status_dates (status,starts_at,expires_at),
  CONSTRAINT fk_coupon_creator FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT chk_coupon_discount CHECK (discount_value > 0),
  CONSTRAINT chk_coupon_minimum CHECK (minimum_order_amount >= 0)
) ENGINE=InnoDB;

CREATE TABLE promotional_banners (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  title VARCHAR(180) NOT NULL,
  subtitle VARCHAR(255) NULL,
  image_url VARCHAR(2048) NULL,
  button_text VARCHAR(60) NULL,
  target_url VARCHAR(2048) NULL,
  placement ENUM('home_hero','home_promo','category','other') NOT NULL DEFAULT 'home_promo',
  starts_at DATETIME NULL,
  ends_at DATETIME NULL,
  sort_order INT NOT NULL DEFAULT 0,
  status ENUM('draft','active','inactive') NOT NULL DEFAULT 'draft',
  created_by BIGINT UNSIGNED NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_banner_placement_status (placement,status,sort_order),
  CONSTRAINT fk_banner_creator FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------------
-- ORDERS / ORDER ITEMS
-- ---------------------------------------------------------------------------

CREATE TABLE orders (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  order_number VARCHAR(40) NOT NULL UNIQUE,
  user_id BIGINT UNSIGNED NULL,
  customer_email VARCHAR(254) NOT NULL,
  customer_name VARCHAR(150) NOT NULL,
  customer_phone VARCHAR(32) NOT NULL,
  currency CHAR(3) NOT NULL DEFAULT 'TZS',
  tax_inclusive TINYINT(1) NOT NULL DEFAULT 0,
  status ENUM('pending','confirmed','processing','partially_shipped','shipped','delivered','cancelled','refunded') NOT NULL DEFAULT 'pending',
  payment_status ENUM('unpaid','pending','paid','partially_refunded','refunded','failed') NOT NULL DEFAULT 'unpaid',
  fulfillment_status ENUM('unfulfilled','partial','fulfilled','returned') NOT NULL DEFAULT 'unfulfilled',
  shipping_address_line VARCHAR(255) NOT NULL,
  shipping_district VARCHAR(100) NULL,
  shipping_city VARCHAR(100) NOT NULL,
  shipping_region VARCHAR(100) NOT NULL,
  shipping_country_code CHAR(2) NOT NULL DEFAULT 'TZ',
  shipping_postal_code VARCHAR(24) NULL,
  shipping_instructions VARCHAR(500) NULL,
  customer_note TEXT NULL,
  placed_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  confirmed_at DATETIME NULL,
  delivered_at DATETIME NULL,
  cancelled_at DATETIME NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_orders_user_date (user_id,placed_at),
  KEY idx_orders_status_date (status,placed_at),
  KEY idx_orders_payment_date (payment_status,placed_at),
  KEY idx_orders_email (customer_email),
  CONSTRAINT fk_orders_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT fk_orders_country FOREIGN KEY (shipping_country_code) REFERENCES countries(code)
) ENGINE=InnoDB;

-- Monetary totals are computed from order_items and order_adjustments; do not store duplicate subtotal/total columns.
-- Product/SKU/title/price are snapshots on order_items intentionally, to preserve historical purchases.
CREATE TABLE order_items (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  order_id BIGINT UNSIGNED NOT NULL,
  variant_id BIGINT UNSIGNED NULL,
  seller_id BIGINT UNSIGNED NULL,
  product_name_snapshot VARCHAR(200) NOT NULL,
  sku_snapshot VARCHAR(100) NOT NULL,
  variant_snapshot VARCHAR(150) NOT NULL DEFAULT 'Default',
  image_url_snapshot VARCHAR(2048) NULL,
  quantity INT UNSIGNED NOT NULL,
  unit_price DECIMAL(13,2) NOT NULL,
  discount_amount DECIMAL(13,2) NOT NULL DEFAULT 0,
  seller_commission_rate DECIMAL(5,2) NOT NULL,
  fulfillment_status ENUM('unfulfilled','processing','shipped','delivered','cancelled','returned') NOT NULL DEFAULT 'unfulfilled',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_order_items_order (order_id),
  KEY idx_order_items_seller_status (seller_id,fulfillment_status,created_at),
  CONSTRAINT fk_order_items_order FOREIGN KEY (order_id) REFERENCES orders(id),
  CONSTRAINT fk_order_items_variant FOREIGN KEY (variant_id) REFERENCES product_variants(id) ON DELETE SET NULL,
  CONSTRAINT fk_order_items_seller FOREIGN KEY (seller_id) REFERENCES seller_profiles(id) ON DELETE SET NULL,
  CONSTRAINT chk_order_item_values CHECK (quantity > 0 AND unit_price >= 0 AND discount_amount >= 0 AND seller_commission_rate BETWEEN 0 AND 100)
) ENGINE=InnoDB;

CREATE TABLE order_adjustments (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  order_id BIGINT UNSIGNED NOT NULL,
  adjustment_type ENUM('shipping','tax','discount','fee','refund_adjustment') NOT NULL,
  label VARCHAR(150) NOT NULL,
  amount DECIMAL(13,2) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_adjustments_order_type (order_id,adjustment_type),
  CONSTRAINT fk_adjustment_order FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE order_status_history (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  order_id BIGINT UNSIGNED NOT NULL,
  changed_by BIGINT UNSIGNED NULL,
  old_status VARCHAR(40) NULL,
  new_status VARCHAR(40) NOT NULL,
  note VARCHAR(500) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_order_history (order_id,created_at),
  CONSTRAINT fk_order_history_order FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE,
  CONSTRAINT fk_order_history_user FOREIGN KEY (changed_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE coupons_applied (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  coupon_id BIGINT UNSIGNED NOT NULL,
  order_id BIGINT UNSIGNED NOT NULL,
  user_id BIGINT UNSIGNED NULL,
  discount_amount DECIMAL(13,2) NOT NULL,
  applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_coupon_order (coupon_id,order_id),
  KEY idx_coupon_applied_user (coupon_id,user_id),
  CONSTRAINT fk_coupon_applied_coupon FOREIGN KEY (coupon_id) REFERENCES coupons(id),
  CONSTRAINT fk_coupon_applied_order FOREIGN KEY (order_id) REFERENCES orders(id),
  CONSTRAINT fk_coupon_applied_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT chk_coupon_applied_discount CHECK (discount_amount >= 0)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------------
-- PRIVACY-CONSENTED PRODUCT DISCOVERY
-- ---------------------------------------------------------------------------

CREATE TABLE product_behavior_events (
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
  KEY idx_product_behavior_user_time (user_id,occurred_at),
  KEY idx_product_behavior_anon_time (anonymous_id,occurred_at),
  KEY idx_product_behavior_product_time (product_id,event_type,occurred_at),
  KEY idx_product_behavior_category_time (category_id,event_type,occurred_at),
  KEY idx_product_behavior_search_time (search_query,occurred_at),
  CONSTRAINT fk_product_behavior_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_product_behavior_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE,
  CONSTRAINT fk_product_behavior_category FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE CASCADE,
  CONSTRAINT chk_product_behavior_identity CHECK (
    (user_id IS NOT NULL AND anonymous_id IS NULL)
    OR (user_id IS NULL AND anonymous_id IS NOT NULL)
  )
) ENGINE=InnoDB;

CREATE TABLE recommendation_cache (
  cache_key CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  payload JSON NOT NULL,
  expires_at DATETIME NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_recommendation_cache_expiry (expires_at)
) ENGINE=InnoDB;

CREATE TABLE customer_category_preferences (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT UNSIGNED NULL,
  anonymous_id CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL,
  category_id BIGINT UNSIGNED NOT NULL,
  preference_score DECIMAL(12,4) NOT NULL DEFAULT 0,
  event_count INT UNSIGNED NOT NULL DEFAULT 0,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_category_preference_user (user_id,category_id),
  UNIQUE KEY uq_category_preference_anon (anonymous_id,category_id),
  KEY idx_category_preference_score (category_id,preference_score),
  CONSTRAINT fk_category_preference_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_category_preference_category FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE CASCADE,
  CONSTRAINT chk_category_preference_identity CHECK (
    (user_id IS NOT NULL AND anonymous_id IS NULL)
    OR (user_id IS NULL AND anonymous_id IS NOT NULL)
  )
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------------
-- PAYMENTS / SHIPMENTS / REFUNDS / SELLER PAYOUTS
-- ---------------------------------------------------------------------------

CREATE TABLE payments (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  order_id BIGINT UNSIGNED NOT NULL,
  provider VARCHAR(80) NOT NULL,
  provider_reference VARCHAR(190) NULL,
  idempotency_key VARCHAR(190) NULL UNIQUE,
  amount DECIMAL(13,2) NOT NULL,
  currency CHAR(3) NOT NULL DEFAULT 'TZS',
  status ENUM('initiated','pending','succeeded','failed','cancelled','refunded','partially_refunded') NOT NULL DEFAULT 'initiated',
  payment_method VARCHAR(60) NULL,
  paid_at DATETIME NULL,
  failure_code VARCHAR(100) NULL,
  failure_message VARCHAR(500) NULL,
  provider_payload JSON NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_payments_order_status (order_id,status),
  KEY idx_payments_provider_ref (provider,provider_reference),
  CONSTRAINT fk_payments_order FOREIGN KEY (order_id) REFERENCES orders(id),
  CONSTRAINT chk_payment_amount CHECK (amount > 0)
) ENGINE=InnoDB;

CREATE TABLE shipments (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  order_id BIGINT UNSIGNED NOT NULL,
  order_item_id BIGINT UNSIGNED NULL,
  carrier VARCHAR(100) NULL,
  service_name VARCHAR(100) NULL,
  tracking_number VARCHAR(150) NULL,
  status ENUM('pending','packed','shipped','in_transit','delivered','failed','returned') NOT NULL DEFAULT 'pending',
  shipping_cost DECIMAL(13,2) NOT NULL DEFAULT 0,
  shipped_at DATETIME NULL,
  delivered_at DATETIME NULL,
  tracking_url VARCHAR(2048) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_shipments_order_item (order_item_id),
  KEY idx_shipments_order_status (order_id,status),
  KEY idx_shipments_tracking (tracking_number),
  CONSTRAINT fk_shipments_order FOREIGN KEY (order_id) REFERENCES orders(id),
  CONSTRAINT fk_shipments_order_item FOREIGN KEY (order_item_id) REFERENCES order_items(id),
  CONSTRAINT chk_shipment_cost CHECK (shipping_cost >= 0)
) ENGINE=InnoDB;

CREATE TABLE refunds (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  payment_id BIGINT UNSIGNED NOT NULL,
  order_id BIGINT UNSIGNED NOT NULL,
  requested_by BIGINT UNSIGNED NULL,
  processed_by BIGINT UNSIGNED NULL,
  amount DECIMAL(13,2) NOT NULL,
  reason VARCHAR(500) NULL,
  status ENUM('requested','approved','rejected','processing','succeeded','failed') NOT NULL DEFAULT 'requested',
  provider_reference VARCHAR(190) NULL,
  processed_at DATETIME NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_refunds_order_status (order_id,status),
  CONSTRAINT fk_refunds_payment FOREIGN KEY (payment_id) REFERENCES payments(id),
  CONSTRAINT fk_refunds_order FOREIGN KEY (order_id) REFERENCES orders(id),
  CONSTRAINT fk_refunds_requester FOREIGN KEY (requested_by) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT fk_refunds_processor FOREIGN KEY (processed_by) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT chk_refund_amount CHECK (amount > 0)
) ENGINE=InnoDB;

CREATE TABLE seller_payouts (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  seller_id BIGINT UNSIGNED NOT NULL,
  payout_reference VARCHAR(100) NOT NULL UNIQUE,
  amount DECIMAL(13,2) NOT NULL,
  currency CHAR(3) NOT NULL DEFAULT 'TZS',
  payout_method VARCHAR(60) NULL,
  destination_label VARCHAR(150) NULL,
  status ENUM('scheduled','requested','pending','processing','paid','rejected','failed') NOT NULL DEFAULT 'scheduled',
  requested_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  scheduled_for DATE NULL,
  processed_at DATETIME NULL,
  processed_by BIGINT UNSIGNED NULL,
  provider_reference VARCHAR(190) NULL,
  admin_note VARCHAR(500) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_payout_seller_status (seller_id,status,requested_at),
  KEY idx_payout_status_date (status,requested_at),
  KEY idx_payout_schedule_release (status,scheduled_for,id),
  CONSTRAINT fk_payout_seller FOREIGN KEY (seller_id) REFERENCES seller_profiles(id),
  CONSTRAINT fk_payout_processor FOREIGN KEY (processed_by) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT chk_payout_amount CHECK (amount > 0)
) ENGINE=InnoDB;

CREATE TABLE payout_items (
  payout_id BIGINT UNSIGNED NOT NULL,
  order_item_id BIGINT UNSIGNED NOT NULL,
  amount DECIMAL(13,2) NOT NULL,
  PRIMARY KEY (payout_id,order_item_id),
  CONSTRAINT fk_payout_item_payout FOREIGN KEY (payout_id) REFERENCES seller_payouts(id) ON DELETE CASCADE,
  CONSTRAINT fk_payout_item_order_item FOREIGN KEY (order_item_id) REFERENCES order_items(id),
  CONSTRAINT chk_payout_item_amount CHECK (amount > 0)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------------
-- REVIEWS / NOTIFICATIONS / SUPPORT / SETTINGS / AUDIT
-- ---------------------------------------------------------------------------

CREATE TABLE product_reviews (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  product_id BIGINT UNSIGNED NOT NULL,
  user_id BIGINT UNSIGNED NOT NULL,
  order_item_id BIGINT UNSIGNED NULL,
  rating TINYINT UNSIGNED NOT NULL,
  title VARCHAR(180) NULL,
  review_text TEXT NULL,
  status ENUM('pending','published','hidden','rejected') NOT NULL DEFAULT 'pending',
  seller_reply TEXT NULL,
  seller_replied_at DATETIME NULL,
  admin_reply TEXT NULL,
  admin_replied_at DATETIME NULL,
  moderated_by BIGINT UNSIGNED NULL,
  moderated_at DATETIME NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_review_order_item (user_id,order_item_id),
  KEY idx_reviews_product_status (product_id,status,created_at),
  KEY idx_reviews_moderation (status,created_at),
  CONSTRAINT fk_reviews_product FOREIGN KEY (product_id) REFERENCES products(id),
  CONSTRAINT fk_reviews_user FOREIGN KEY (user_id) REFERENCES users(id),
  CONSTRAINT fk_reviews_order_item FOREIGN KEY (order_item_id) REFERENCES order_items(id) ON DELETE SET NULL,
  CONSTRAINT fk_reviews_moderator FOREIGN KEY (moderated_by) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT chk_review_rating CHECK (rating BETWEEN 1 AND 5)
) ENGINE=InnoDB;

CREATE TABLE review_reports (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  review_id BIGINT UNSIGNED NOT NULL,
  reported_by BIGINT UNSIGNED NOT NULL,
  reason VARCHAR(500) NOT NULL,
  status ENUM('open','reviewing','dismissed','action_taken') NOT NULL DEFAULT 'open',
  resolved_by BIGINT UNSIGNED NULL,
  resolved_at DATETIME NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_review_reports_status (status,created_at),
  CONSTRAINT fk_report_review FOREIGN KEY (review_id) REFERENCES product_reviews(id) ON DELETE CASCADE,
  CONSTRAINT fk_reporter FOREIGN KEY (reported_by) REFERENCES users(id),
  CONSTRAINT fk_report_resolver FOREIGN KEY (resolved_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE notifications (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT UNSIGNED NOT NULL,
  type VARCHAR(80) NOT NULL,
  category VARCHAR(40) NOT NULL DEFAULT 'general',
  title VARCHAR(180) NOT NULL,
  message TEXT NOT NULL,
  target_url VARCHAR(2048) NULL,
  data JSON NULL,
  event_key VARCHAR(191) NULL,
  read_at DATETIME NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_notifications_user_event (user_id,event_key),
  KEY idx_notifications_unread (user_id,read_at,created_at),
  KEY idx_notifications_user_category_created (user_id,category,created_at,id),
  CONSTRAINT fk_notifications_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE notification_preferences (
  user_id BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  orders TINYINT(1) NOT NULL DEFAULT 1,
  payments TINYINT(1) NOT NULL DEFAULT 1,
  messages TINYINT(1) NOT NULL DEFAULT 1,
  rewards TINYINT(1) NOT NULL DEFAULT 1,
  referrals TINYINT(1) NOT NULL DEFAULT 1,
  seller_activities TINYINT(1) NOT NULL DEFAULT 1,
  inventory_alerts TINYINT(1) NOT NULL DEFAULT 1,
  announcements TINYINT(1) NOT NULL DEFAULT 1,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_notification_preferences_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE notification_templates (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  template_key VARCHAR(100) NOT NULL UNIQUE,
  category VARCHAR(40) NOT NULL,
  title_template VARCHAR(180) NOT NULL,
  message_template TEXT NOT NULL,
  enabled TINYINT(1) NOT NULL DEFAULT 1,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_notification_templates_category (category,enabled)
) ENGINE=InnoDB;

CREATE TABLE notification_categories (
  category_key VARCHAR(40) NOT NULL PRIMARY KEY,
  label VARCHAR(100) NOT NULL,
  enabled TINYINT(1) NOT NULL DEFAULT 1,
  essential TINYINT(1) NOT NULL DEFAULT 0,
  retention_days SMALLINT UNSIGNED NOT NULL DEFAULT 365,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB;

INSERT INTO notification_categories (category_key,label,essential,retention_days) VALUES
  ('orders','Orders',0,365),
  ('payments','Payments',0,365),
  ('messages','Messages',0,365),
  ('rewards','Rewards',0,365),
  ('referrals','Referrals',0,365),
  ('seller_activities','Seller activities',0,365),
  ('inventory_alerts','Inventory alerts',0,180),
  ('announcements','Announcements',0,180),
  ('security','Security',1,730),
  ('general','General',1,365);

CREATE TABLE notification_logs (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  event_key VARCHAR(191) NULL,
  event_type VARCHAR(100) NOT NULL,
  recipient_id BIGINT UNSIGNED NULL,
  category VARCHAR(40) NOT NULL DEFAULT 'general',
  status ENUM('delivered','skipped','failed') NOT NULL,
  attempts TINYINT UNSIGNED NOT NULL DEFAULT 1,
  details VARCHAR(500) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_notification_logs_event (event_key,created_at),
  KEY idx_notification_logs_status_created (status,created_at),
  CONSTRAINT fk_notification_logs_recipient FOREIGN KEY (recipient_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE notification_campaigns (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  title VARCHAR(180) NOT NULL,
  message TEXT NOT NULL,
  target_url VARCHAR(2048) NULL,
  target_type ENUM('all','customers','sellers','admins','selected') NOT NULL,
  status ENUM('draft','scheduled','publishing','published','cancelled','failed') NOT NULL DEFAULT 'draft',
  scheduled_at DATETIME NULL,
  published_at DATETIME NULL,
  created_by BIGINT UNSIGNED NOT NULL,
  request_key VARCHAR(100) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_notification_campaign_creator_request (created_by,request_key),
  KEY idx_notification_campaigns_status_schedule (status,scheduled_at,id),
  KEY idx_notification_campaigns_created (created_at,id),
  CONSTRAINT fk_notification_campaigns_creator FOREIGN KEY (created_by) REFERENCES users(id)
) ENGINE=InnoDB;

CREATE TABLE notification_campaign_recipients (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  campaign_id BIGINT UNSIGNED NOT NULL,
  user_id BIGINT UNSIGNED NOT NULL,
  status ENUM('pending','processing','sent','skipped','failed') NOT NULL DEFAULT 'pending',
  notification_id BIGINT UNSIGNED NULL,
  attempts TINYINT UNSIGNED NOT NULL DEFAULT 0,
  last_error VARCHAR(500) NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_notification_campaign_recipient (campaign_id,user_id),
  KEY idx_notification_campaign_recipient_queue (campaign_id,status,id),
  KEY idx_notification_campaign_recipient_user (user_id,campaign_id),
  CONSTRAINT fk_notification_campaign_recipient_campaign FOREIGN KEY (campaign_id) REFERENCES notification_campaigns(id) ON DELETE CASCADE,
  CONSTRAINT fk_notification_campaign_recipient_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_notification_campaign_recipient_notification FOREIGN KEY (notification_id) REFERENCES notifications(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE notification_delivery_logs (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  campaign_id BIGINT UNSIGNED NOT NULL,
  batch_size SMALLINT UNSIGNED NOT NULL,
  delivered SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  skipped SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  failed SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  status ENUM('completed','completed_with_errors','failed') NOT NULL,
  details VARCHAR(500) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_notification_delivery_campaign (campaign_id,created_at,id),
  CONSTRAINT fk_notification_delivery_campaign FOREIGN KEY (campaign_id) REFERENCES notification_campaigns(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE support_messages (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT UNSIGNED NULL,
  name VARCHAR(150) NOT NULL,
  email VARCHAR(254) NOT NULL,
  subject VARCHAR(200) NOT NULL,
  message TEXT NOT NULL,
  status ENUM('new','in_progress','resolved','closed') NOT NULL DEFAULT 'new',
  assigned_to BIGINT UNSIGNED NULL,
  resolved_at DATETIME NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_support_status_date (status,created_at),
  CONSTRAINT fk_support_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT fk_support_assignee FOREIGN KEY (assigned_to) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE newsletter_subscribers (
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
) ENGINE=InnoDB;

CREATE TABLE newsletter_campaigns (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  subject VARCHAR(180) NOT NULL,
  message TEXT NOT NULL,
  status ENUM('queued','sending','sent','sent_with_errors') NOT NULL DEFAULT 'queued',
  audience_count INT UNSIGNED NOT NULL DEFAULT 0,
  sent_count INT UNSIGNED NOT NULL DEFAULT 0,
  failed_count INT UNSIGNED NOT NULL DEFAULT 0,
  created_by BIGINT UNSIGNED NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  completed_at DATETIME NULL,
  PRIMARY KEY (id),
  KEY idx_newsletter_campaigns_status_created (status, created_at),
  CONSTRAINT fk_newsletter_campaigns_creator
    FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE newsletter_campaign_recipients (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  campaign_id BIGINT UNSIGNED NOT NULL,
  subscriber_id BIGINT UNSIGNED NOT NULL,
  status ENUM('queued','sending','sent','failed','skipped') NOT NULL DEFAULT 'queued',
  attempts TINYINT UNSIGNED NOT NULL DEFAULT 0,
  claimed_at DATETIME NULL,
  sent_at DATETIME NULL,
  last_error VARCHAR(255) NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_newsletter_campaign_recipient (campaign_id, subscriber_id),
  KEY idx_newsletter_campaign_recipients_queue (status, claimed_at, id),
  CONSTRAINT fk_newsletter_campaign_recipients_campaign
    FOREIGN KEY (campaign_id) REFERENCES newsletter_campaigns(id) ON DELETE CASCADE,
  CONSTRAINT fk_newsletter_campaign_recipients_subscriber
    FOREIGN KEY (subscriber_id) REFERENCES newsletter_subscribers(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE newsletter_unsubscribe_tokens (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  subscriber_id BIGINT UNSIGNED NOT NULL,
  token_hash CHAR(64) NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  used_at DATETIME NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_newsletter_unsubscribe_token_hash (token_hash),
  KEY idx_newsletter_unsubscribe_subscriber (subscriber_id, used_at),
  CONSTRAINT fk_newsletter_unsubscribe_subscriber
    FOREIGN KEY (subscriber_id) REFERENCES newsletter_subscribers(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE announcements (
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
) ENGINE=InnoDB;

CREATE TABLE announcement_recipients (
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
  last_attempt_at DATETIME NULL,
  available_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  locked_at DATETIME NULL,
  sent_at DATETIME NULL,
  last_error_code VARCHAR(60) NULL,
  last_error_details VARCHAR(500) NULL,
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
) ENGINE=InnoDB;

CREATE TABLE site_settings (
  setting_key VARCHAR(120) PRIMARY KEY,
  setting_value JSON NOT NULL,
  description VARCHAR(255) NULL,
  updated_by BIGINT UNSIGNED NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_settings_updater FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE audit_logs (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  actor_user_id BIGINT UNSIGNED NULL,
  action VARCHAR(120) NOT NULL,
  entity_type VARCHAR(80) NOT NULL,
  entity_id BIGINT UNSIGNED NULL,
  ip_address VARBINARY(16) NULL,
  user_agent VARCHAR(500) NULL,
  details JSON NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_audit_actor_date (actor_user_id,created_at),
  KEY idx_audit_entity (entity_type,entity_id,created_at),
  CONSTRAINT fk_audit_actor FOREIGN KEY (actor_user_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE system_events (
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
  KEY idx_system_events_category_time (category,created_at),
  KEY idx_system_events_severity_time (severity,created_at),
  KEY idx_system_events_actor_time (actor_user_id,created_at),
  KEY idx_system_events_request (request_id),
  CONSTRAINT fk_system_events_actor FOREIGN KEY (actor_user_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE security_events (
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
  KEY idx_security_events_ip_time (source_ip,created_at),
  KEY idx_security_events_actor_time (actor_user_id,created_at),
  KEY idx_security_events_severity_time (severity,created_at),
  KEY idx_security_events_category_time (category,created_at),
  KEY idx_security_events_endpoint_time (endpoint(191),created_at),
  KEY idx_security_events_request (request_id),
  CONSTRAINT fk_security_events_actor FOREIGN KEY (actor_user_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE security_endpoint_metrics (
  bucket_started_at DATETIME NOT NULL,
  http_method VARCHAR(12) NOT NULL,
  endpoint_hash CHAR(64) NOT NULL,
  endpoint VARCHAR(500) NOT NULL,
  request_count BIGINT UNSIGNED NOT NULL DEFAULT 0,
  error_count BIGINT UNSIGNED NOT NULL DEFAULT 0,
  blocked_count BIGINT UNSIGNED NOT NULL DEFAULT 0,
  last_request_at DATETIME NOT NULL,
  latency_sample_count BIGINT UNSIGNED NOT NULL DEFAULT 0,
  response_time_sum_ms DECIMAL(16,3) NOT NULL DEFAULT 0.000,
  response_time_max_ms DECIMAL(16,3) NOT NULL DEFAULT 0.000,
  database_time_sum_ms DECIMAL(16,3) NOT NULL DEFAULT 0.000,
  database_time_max_ms DECIMAL(16,3) NOT NULL DEFAULT 0.000,
  slow_request_count BIGINT UNSIGNED NOT NULL DEFAULT 0,
  latency_le_5ms BIGINT UNSIGNED NOT NULL DEFAULT 0,
  latency_le_10ms BIGINT UNSIGNED NOT NULL DEFAULT 0,
  latency_le_25ms BIGINT UNSIGNED NOT NULL DEFAULT 0,
  latency_le_50ms BIGINT UNSIGNED NOT NULL DEFAULT 0,
  latency_le_100ms BIGINT UNSIGNED NOT NULL DEFAULT 0,
  latency_le_250ms BIGINT UNSIGNED NOT NULL DEFAULT 0,
  latency_le_500ms BIGINT UNSIGNED NOT NULL DEFAULT 0,
  latency_le_1000ms BIGINT UNSIGNED NOT NULL DEFAULT 0,
  latency_le_2500ms BIGINT UNSIGNED NOT NULL DEFAULT 0,
  latency_le_5000ms BIGINT UNSIGNED NOT NULL DEFAULT 0,
  latency_le_10000ms BIGINT UNSIGNED NOT NULL DEFAULT 0,
  latency_le_30000ms BIGINT UNSIGNED NOT NULL DEFAULT 0,
  latency_le_60000ms BIGINT UNSIGNED NOT NULL DEFAULT 0,
  latency_gt_60000ms BIGINT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (bucket_started_at,http_method,endpoint_hash),
  KEY idx_security_endpoint_metrics_endpoint (http_method,endpoint_hash,bucket_started_at),
  KEY idx_security_endpoint_metrics_bucket (bucket_started_at)
) ENGINE=InnoDB;

CREATE TABLE security_ip_rules (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  ip_address VARBINARY(16) NOT NULL,
  rule_type ENUM('BLOCK','ALLOWLIST') NOT NULL,
  reason VARCHAR(500) NOT NULL,
  expires_at DATETIME NULL,
  created_by BIGINT UNSIGNED NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_security_ip_rule (ip_address),
  KEY idx_security_ip_rules_expiry (rule_type,expires_at),
  CONSTRAINT fk_security_ip_rules_creator FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE security_settings (
  setting_key VARCHAR(80) NOT NULL PRIMARY KEY,
  setting_value VARCHAR(500) NOT NULL,
  updated_by BIGINT UNSIGNED NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_security_settings_updater FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

INSERT INTO security_settings (setting_key,setting_value) VALUES
  ('monitoring_enabled','1'),
  ('automatic_blocking_enabled','0'),
  ('automatic_block_threshold','10'),
  ('automatic_block_window_minutes','10'),
  ('automatic_block_duration_minutes','60'),
  ('automatic_block_confidence_threshold','85'),
  ('event_retention_days','90');

-- ---------------------------------------------------------------------------
-- VIEWS: derive totals/ratings rather than storing duplicate aggregates.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE VIEW v_product_rating_summary AS
SELECT p.id AS product_id,
       COALESCE(ROUND(AVG(CASE WHEN r.status='published' THEN r.rating END),2),0.00) AS average_rating,
       SUM(CASE WHEN r.status='published' THEN 1 ELSE 0 END) AS review_count
FROM products p
LEFT JOIN product_reviews r ON r.product_id=p.id
GROUP BY p.id;

CREATE OR REPLACE VIEW v_order_totals AS
SELECT o.id AS order_id,
       COALESCE(i.items_subtotal,0.00) AS items_subtotal,
       COALESCE(i.items_discount,0.00) AS items_discount,
       COALESCE(a.shipping_total,0.00) AS shipping_total,
       COALESCE(a.tax_total,0.00) AS tax_total,
       COALESCE(a.other_adjustments,0.00) AS other_adjustments,
       COALESCE(i.items_subtotal,0.00) - COALESCE(i.items_discount,0.00)
         + COALESCE(a.shipping_total,0.00)
         + CASE WHEN o.tax_inclusive = 1 THEN 0.00 ELSE COALESCE(a.tax_total,0.00) END
         + COALESCE(a.other_adjustments,0.00) AS grand_total
FROM orders o
LEFT JOIN (
  SELECT order_id, SUM(quantity*unit_price) AS items_subtotal,
         SUM(discount_amount) AS items_discount
  FROM order_items GROUP BY order_id
) i ON i.order_id=o.id
LEFT JOIN (
  SELECT order_id,
         SUM(CASE WHEN adjustment_type='shipping' THEN amount ELSE 0 END) AS shipping_total,
         SUM(CASE WHEN adjustment_type='tax' THEN amount ELSE 0 END) AS tax_total,
         SUM(CASE
           WHEN adjustment_type='discount' THEN -amount
           WHEN adjustment_type IN ('fee','refund_adjustment') THEN amount
           ELSE 0
         END) AS other_adjustments
  FROM order_adjustments GROUP BY order_id
) a ON a.order_id=o.id;

-- ---------------------------------------------------------------------------
-- STORED FUNCTIONS
-- ---------------------------------------------------------------------------

DELIMITER $$

CREATE FUNCTION fn_order_total(p_order_id BIGINT UNSIGNED)
RETURNS DECIMAL(15,2)
READS SQL DATA
BEGIN
  DECLARE v_total DECIMAL(15,2) DEFAULT 0.00;
  SELECT COALESCE(grand_total,0.00) INTO v_total
  FROM v_order_totals WHERE order_id=p_order_id;
  RETURN COALESCE(v_total,0.00);
END$$

CREATE FUNCTION fn_product_average_rating(p_product_id BIGINT UNSIGNED)
RETURNS DECIMAL(4,2)
READS SQL DATA
BEGIN
  DECLARE v_rating DECIMAL(4,2) DEFAULT 0.00;
  SELECT COALESCE(ROUND(AVG(rating),2),0.00) INTO v_rating
  FROM product_reviews
  WHERE product_id=p_product_id AND status='published';
  RETURN v_rating;
END$$

CREATE FUNCTION fn_variant_available_stock(p_variant_id BIGINT UNSIGNED)
RETURNS BIGINT
READS SQL DATA
BEGIN
  DECLARE v_available BIGINT DEFAULT 0;
  SELECT COALESCE(quantity_on_hand-quantity_reserved,0) INTO v_available
  FROM inventory WHERE variant_id=p_variant_id;
  RETURN v_available;
END$$

-- ---------------------------------------------------------------------------
-- TRIGGERS
-- ---------------------------------------------------------------------------

-- Create the inventory row automatically when a SKU is created.
CREATE TRIGGER trg_variant_after_insert
AFTER INSERT ON product_variants
FOR EACH ROW
BEGIN
  INSERT INTO inventory (variant_id,quantity_on_hand,quantity_reserved,low_stock_threshold)
  VALUES (NEW.id,0,0,5);
END$$

-- Prevent invalid stock movement; the stock update itself is handled atomically here.
CREATE TRIGGER trg_inventory_movement_before_insert
BEFORE INSERT ON inventory_movements
FOR EACH ROW
BEGIN
  DECLARE v_on_hand INT UNSIGNED DEFAULT 0;
  DECLARE v_reserved INT UNSIGNED DEFAULT 0;
  SELECT quantity_on_hand,quantity_reserved INTO v_on_hand,v_reserved
  FROM inventory WHERE variant_id=NEW.variant_id FOR UPDATE;

  IF NEW.quantity_delta = 0 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Inventory movement cannot be zero';
  END IF;

  IF v_on_hand + NEW.quantity_delta < 0 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Insufficient stock for this movement';
  END IF;

  IF NEW.movement_type='sale' AND v_on_hand + NEW.quantity_delta < v_reserved THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Sale would consume reserved stock';
  END IF;
END$$

CREATE TRIGGER trg_inventory_movement_after_insert
AFTER INSERT ON inventory_movements
FOR EACH ROW
BEGIN
  UPDATE inventory
  SET quantity_on_hand = quantity_on_hand + NEW.quantity_delta
  WHERE variant_id=NEW.variant_id;
END$$

-- Maintain order status history automatically.
CREATE TRIGGER trg_orders_after_insert
AFTER INSERT ON orders
FOR EACH ROW
BEGIN
  INSERT INTO order_status_history(order_id,changed_by,old_status,new_status,note)
  VALUES(NEW.id,NULL,NULL,NEW.status,'Order created');
END$$

CREATE TRIGGER trg_orders_after_status_update
AFTER UPDATE ON orders
FOR EACH ROW
BEGIN
  IF OLD.status <> NEW.status THEN
    INSERT INTO order_status_history(order_id,changed_by,old_status,new_status,note)
    VALUES(NEW.id,NULL,OLD.status,NEW.status,'Status changed');
  END IF;
END$$

-- Validate review ownership link when an order item is supplied.
CREATE TRIGGER trg_review_before_insert
BEFORE INSERT ON product_reviews
FOR EACH ROW
BEGIN
  DECLARE v_order_user_id BIGINT UNSIGNED DEFAULT NULL;
  DECLARE v_order_product_id BIGINT UNSIGNED DEFAULT NULL;
  IF NEW.order_item_id IS NOT NULL THEN
    SELECT o.user_id, pv.product_id
      INTO v_order_user_id, v_order_product_id
    FROM order_items oi
    JOIN orders o ON o.id=oi.order_id
    LEFT JOIN product_variants pv ON pv.id=oi.variant_id
    WHERE oi.id=NEW.order_item_id;

    IF v_order_user_id IS NULL OR v_order_user_id <> NEW.user_id THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Review order item does not belong to this user';
    END IF;

    IF v_order_product_id IS NULL OR v_order_product_id <> NEW.product_id THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Review product does not match the purchased item';
    END IF;
  END IF;
END$$

DELIMITER ;

-- ---------------------------------------------------------------------------
-- LOYALTY REWARDS, VOUCHERS, ALERTS AND BULK IMPORTS
-- ---------------------------------------------------------------------------

CREATE TABLE reward_rules (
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
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB;
INSERT INTO reward_rules (id) VALUES (1);

CREATE TABLE reward_tiers (
  id TINYINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  code ENUM('bronze','silver','gold','platinum') NOT NULL,
  name VARCHAR(60) NOT NULL,
  qualification_points INT UNSIGNED NOT NULL,
  bonus_percent DECIMAL(5,2) NOT NULL DEFAULT 0,
  benefits JSON NULL,
  sort_order TINYINT UNSIGNED NOT NULL DEFAULT 0,
  UNIQUE KEY uq_reward_tier_code (code)
) ENGINE=InnoDB;
INSERT INTO reward_tiers (code,name,qualification_points,bonus_percent,benefits,sort_order) VALUES
('bronze','Bronze',0,0,'{"description":"Standard rewards membership"}',1),
('silver','Silver',5000,5,'{"description":"5% bonus rewards"}',2),
('gold','Gold',15000,10,'{"description":"10% bonus rewards"}',3),
('platinum','Platinum',40000,15,'{"description":"15% bonus rewards"}',4);

CREATE TABLE reward_accounts (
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
  CONSTRAINT fk_reward_account_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE reward_transactions (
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
  CONSTRAINT fk_reward_transaction_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE reward_campaigns (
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
  CONSTRAINT fk_reward_campaign_creator FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE reward_redemptions (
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
  CONSTRAINT fk_reward_redemption_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_reward_redemption_order FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE wishlist_alert_preferences (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT UNSIGNED NOT NULL,
  product_id BIGINT UNSIGNED NOT NULL,
  price_drop TINYINT(1) NOT NULL DEFAULT 1,
  back_in_stock TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_wishlist_alert_product (user_id,product_id),
  CONSTRAINT fk_wishlist_alert_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_wishlist_alert_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE vouchers (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  code VARCHAR(64) NOT NULL,
  code_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  value DECIMAL(13,2) NOT NULL,
  currency CHAR(3) NOT NULL DEFAULT 'TZS',
  expires_at DATETIME NULL,
  redemption_limit INT UNSIGNED NOT NULL DEFAULT 1,
  redeemed_count INT UNSIGNED NOT NULL DEFAULT 0,
  status ENUM('draft','active','disabled','expired') NOT NULL DEFAULT 'draft',
  created_by BIGINT UNSIGNED NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_voucher_code_hash (code_hash),
  CONSTRAINT fk_voucher_creator FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE voucher_redemptions (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  voucher_id BIGINT UNSIGNED NOT NULL,
  user_id BIGINT UNSIGNED NOT NULL,
  order_id BIGINT UNSIGNED NULL,
  amount DECIMAL(13,2) NOT NULL,
  redeemed_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_voucher_redemption_order (voucher_id,order_id),
  CONSTRAINT fk_voucher_redemption_voucher FOREIGN KEY (voucher_id) REFERENCES vouchers(id),
  CONSTRAINT fk_voucher_redemption_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_voucher_redemption_order FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE bulk_product_imports (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  seller_id BIGINT UNSIGNED NOT NULL,
  filename VARCHAR(255) NOT NULL,
  status ENUM('uploaded','validating','preview','confirmed','processing','completed','failed') NOT NULL DEFAULT 'uploaded',
  total_rows INT UNSIGNED NOT NULL DEFAULT 0,
  valid_rows INT UNSIGNED NOT NULL DEFAULT 0,
  invalid_rows INT UNSIGNED NOT NULL DEFAULT 0,
  imported_rows INT UNSIGNED NOT NULL DEFAULT 0,
  error_summary JSON NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_bulk_import_seller FOREIGN KEY (seller_id) REFERENCES seller_profiles(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE image_upload_metrics (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT UNSIGNED NULL,
  upload_kind ENUM('image','document','camera') NOT NULL,
  success TINYINT(1) NOT NULL,
  bytes BIGINT UNSIGNED NOT NULL DEFAULT 0,
  mime_type VARCHAR(100) NULL,
  error_code VARCHAR(80) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_image_metric_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------------
-- RETURNS, CONVERSATIONS, REVIEW EXTENSIONS AND REFERRALS
-- ---------------------------------------------------------------------------

CREATE TABLE return_requests (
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
  CONSTRAINT fk_return_order FOREIGN KEY (order_id) REFERENCES orders(id),
  CONSTRAINT fk_return_customer FOREIGN KEY (customer_id) REFERENCES users(id),
  CONSTRAINT fk_return_refund FOREIGN KEY (refund_id) REFERENCES refunds(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE return_request_items (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  return_request_id BIGINT UNSIGNED NOT NULL,
  order_item_id BIGINT UNSIGNED NOT NULL,
  quantity INT UNSIGNED NOT NULL,
  refund_amount DECIMAL(13,2) NOT NULL,
  UNIQUE KEY uq_return_item (return_request_id,order_item_id),
  CONSTRAINT fk_return_item_request FOREIGN KEY (return_request_id) REFERENCES return_requests(id) ON DELETE CASCADE,
  CONSTRAINT fk_return_item_order_item FOREIGN KEY (order_item_id) REFERENCES order_items(id)
) ENGINE=InnoDB;

CREATE TABLE return_evidence (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  return_request_id BIGINT UNSIGNED NOT NULL,
  uploaded_by BIGINT UNSIGNED NOT NULL,
  file_path VARCHAR(1024) NOT NULL,
  original_name VARCHAR(255) NULL,
  mime_type VARCHAR(100) NOT NULL,
  file_size INT UNSIGNED NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_return_evidence_request FOREIGN KEY (return_request_id) REFERENCES return_requests(id) ON DELETE CASCADE,
  CONSTRAINT fk_return_evidence_user FOREIGN KEY (uploaded_by) REFERENCES users(id)
) ENGINE=InnoDB;

CREATE TABLE return_status_history (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  return_request_id BIGINT UNSIGNED NOT NULL,
  old_status VARCHAR(40) NULL,
  new_status VARCHAR(40) NOT NULL,
  changed_by BIGINT UNSIGNED NULL,
  note TEXT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_return_history_request FOREIGN KEY (return_request_id) REFERENCES return_requests(id) ON DELETE CASCADE,
  CONSTRAINT fk_return_history_user FOREIGN KEY (changed_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE conversations (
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
  CONSTRAINT fk_conversation_customer FOREIGN KEY (customer_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_conversation_seller FOREIGN KEY (seller_id) REFERENCES seller_profiles(id) ON DELETE CASCADE,
  CONSTRAINT fk_conversation_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE,
  CONSTRAINT fk_conversation_variant FOREIGN KEY (variant_id) REFERENCES product_variants(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE conversation_messages (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  conversation_id BIGINT UNSIGNED NOT NULL,
  sender_id BIGINT UNSIGNED NOT NULL,
  body TEXT NOT NULL,
  read_at DATETIME NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_message_conversation (conversation_id,created_at),
  CONSTRAINT fk_message_conversation FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE,
  CONSTRAINT fk_message_sender FOREIGN KEY (sender_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE message_attachments (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  message_id BIGINT UNSIGNED NOT NULL,
  uploaded_by BIGINT UNSIGNED NOT NULL,
  file_path VARCHAR(1024) NOT NULL,
  original_name VARCHAR(255) NULL,
  mime_type VARCHAR(100) NOT NULL,
  file_size INT UNSIGNED NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_message_attachment_message FOREIGN KEY (message_id) REFERENCES conversation_messages(id) ON DELETE CASCADE,
  CONSTRAINT fk_message_attachment_user FOREIGN KEY (uploaded_by) REFERENCES users(id)
) ENGINE=InnoDB;

CREATE TABLE message_reports (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  message_id BIGINT UNSIGNED NOT NULL,
  reported_by BIGINT UNSIGNED NOT NULL,
  reason VARCHAR(500) NOT NULL,
  status ENUM('open','reviewing','dismissed','action_taken') NOT NULL DEFAULT 'open',
  resolved_by BIGINT UNSIGNED NULL,
  resolved_at DATETIME NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_message_report_message FOREIGN KEY (message_id) REFERENCES conversation_messages(id) ON DELETE CASCADE,
  CONSTRAINT fk_message_report_user FOREIGN KEY (reported_by) REFERENCES users(id)
) ENGINE=InnoDB;

CREATE TABLE review_images (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  review_id BIGINT UNSIGNED NOT NULL,
  uploaded_by BIGINT UNSIGNED NOT NULL,
  file_path VARCHAR(1024) NOT NULL,
  original_name VARCHAR(255) NULL,
  mime_type VARCHAR(100) NOT NULL,
  file_size INT UNSIGNED NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_review_image_review FOREIGN KEY (review_id) REFERENCES product_reviews(id) ON DELETE CASCADE,
  CONSTRAINT fk_review_image_user FOREIGN KEY (uploaded_by) REFERENCES users(id)
) ENGINE=InnoDB;

CREATE TABLE review_votes (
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

CREATE TABLE seller_reviews (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  seller_id BIGINT UNSIGNED NOT NULL,
  user_id BIGINT UNSIGNED NOT NULL,
  order_item_id BIGINT UNSIGNED NOT NULL,
  rating TINYINT UNSIGNED NOT NULL,
  feedback TEXT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_seller_review_purchase (user_id,order_item_id),
  CONSTRAINT fk_seller_review_seller FOREIGN KEY (seller_id) REFERENCES seller_profiles(id) ON DELETE CASCADE,
  CONSTRAINT fk_seller_review_user FOREIGN KEY (user_id) REFERENCES users(id),
  CONSTRAINT fk_seller_review_order_item FOREIGN KEY (order_item_id) REFERENCES order_items(id)
) ENGINE=InnoDB;

CREATE TABLE review_moderation_logs (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  review_id BIGINT UNSIGNED NOT NULL,
  moderated_by BIGINT UNSIGNED NULL,
  old_status VARCHAR(20) NULL,
  new_status VARCHAR(20) NOT NULL,
  reason TEXT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_review_moderation_review FOREIGN KEY (review_id) REFERENCES product_reviews(id) ON DELETE CASCADE,
  CONSTRAINT fk_review_moderation_user FOREIGN KEY (moderated_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE reward_catalog (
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
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE customer_referrals (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  referrer_id BIGINT UNSIGNED NOT NULL,
  referred_id BIGINT UNSIGNED NOT NULL,
  referral_code VARCHAR(32) NOT NULL,
  status ENUM('registered','qualified','rewarded','cancelled','expired') NOT NULL DEFAULT 'registered',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  qualified_at DATETIME NULL,
  rewarded_at DATETIME NULL,
  UNIQUE KEY uq_referral_referred (referred_id),
  CONSTRAINT fk_referral_referrer FOREIGN KEY (referrer_id) REFERENCES users(id),
  CONSTRAINT fk_referral_referred FOREIGN KEY (referred_id) REFERENCES users(id)
) ENGINE=InnoDB;

ALTER TABLE reward_rules
  ADD COLUMN referrals_enabled TINYINT(1) NOT NULL DEFAULT 1,
  ADD COLUMN referral_reward_points DECIMAL(14,4) NOT NULL DEFAULT 100.0000,
  ADD COLUMN welcome_bonus_points DECIMAL(14,4) NOT NULL DEFAULT 0.0000,
  ADD COLUMN minimum_qualifying_purchase DECIMAL(13,2) NOT NULL DEFAULT 0.00,
  ADD COLUMN qualifying_order_status ENUM('confirmed','processing','partially_shipped','shipped','delivered') NOT NULL DEFAULT 'delivered',
  ADD COLUMN maximum_referrals_per_customer INT UNSIGNED NULL DEFAULT NULL,
  ADD COLUMN referral_eligibility_rules JSON NULL,
  ADD COLUMN reward_approval_mode ENUM('automatic','manual') NOT NULL DEFAULT 'automatic',
  ADD COLUMN referral_expiration_days INT UNSIGNED NULL DEFAULT NULL,
  ADD COLUMN fraud_prevention_rules JSON NULL,
  ADD COLUMN conversion_enabled TINYINT(1) NOT NULL DEFAULT 0,
  ADD COLUMN conversion_points DECIMAL(14,4) NOT NULL DEFAULT 100.0000,
  ADD COLUMN conversion_amount DECIMAL(13,2) NOT NULL DEFAULT 1000.00,
  ADD COLUMN minimum_conversion_points DECIMAL(14,4) NOT NULL DEFAULT 100.0000,
  ADD COLUMN minimum_withdrawal_amount DECIMAL(13,2) NOT NULL DEFAULT 1000.00,
  ADD COLUMN maximum_withdrawal_amount DECIMAL(13,2) NOT NULL DEFAULT 1000000.00,
  ADD COLUMN payout_methods JSON NULL,
  ADD COLUMN withdrawal_approval_mode ENUM('manual','automatic') NOT NULL DEFAULT 'manual',
  ADD COLUMN withdrawal_processing_days SMALLINT UNSIGNED NOT NULL DEFAULT 5;

ALTER TABLE reward_transactions
  MODIFY COLUMN type ENUM(
    'earned','redeemed','reversed','expired','promotional_bonus','referral_bonus',
    'review_bonus','admin_adjustment','referral_pending','referral_reversal',
    'conversion_pending','conversion_reversal'
  ) NOT NULL;

ALTER TABLE customer_referrals
  MODIFY COLUMN status ENUM(
    'pending','registered','qualifying_purchase_completed','rewarded','rejected',
    'suspended','expired','qualified','cancelled'
  ) NOT NULL DEFAULT 'registered',
  ADD COLUMN qualified_order_id BIGINT UNSIGNED NULL,
  ADD COLUMN reward_points DECIMAL(14,4) NOT NULL DEFAULT 0.0000,
  ADD COLUMN expires_at DATETIME NULL,
  ADD COLUMN rejected_reason VARCHAR(500) NULL,
  ADD COLUMN reviewed_by BIGINT UNSIGNED NULL,
  ADD COLUMN reviewed_at DATETIME NULL,
  ADD COLUMN updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  ADD KEY idx_referral_status_created (status,created_at,id),
  ADD KEY idx_referral_qualified_order (qualified_order_id),
  ADD CONSTRAINT fk_referral_qualified_order FOREIGN KEY (qualified_order_id) REFERENCES orders(id) ON DELETE SET NULL,
  ADD CONSTRAINT fk_referral_reviewer FOREIGN KEY (reviewed_by) REFERENCES users(id) ON DELETE SET NULL;

UPDATE customer_referrals SET status='qualifying_purchase_completed' WHERE status='qualified';
UPDATE customer_referrals SET status='rejected' WHERE status='cancelled';

ALTER TABLE customer_referrals
  MODIFY COLUMN status ENUM(
    'pending','registered','qualifying_purchase_completed','rewarded','rejected','suspended','expired'
  ) NOT NULL DEFAULT 'registered';

CREATE TABLE referral_codes (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT UNSIGNED NOT NULL,
  code VARCHAR(32) NOT NULL,
  active TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_referral_code_user (user_id),
  UNIQUE KEY uq_referral_code_value (code),
  CONSTRAINT fk_referral_code_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE reward_conversions (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  reference VARCHAR(80) NOT NULL,
  user_id BIGINT UNSIGNED NOT NULL,
  points DECIMAL(14,4) NOT NULL,
  amount DECIMAL(13,2) NOT NULL,
  conversion_points DECIMAL(14,4) NOT NULL,
  conversion_amount DECIMAL(13,2) NOT NULL,
  payout_method VARCHAR(60) NOT NULL,
  payout_details JSON NULL,
  status ENUM('pending','approved','rejected','completed') NOT NULL DEFAULT 'pending',
  admin_note VARCHAR(500) NULL,
  reviewed_by BIGINT UNSIGNED NULL,
  reviewed_at DATETIME NULL,
  completed_at DATETIME NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_reward_conversion_reference (reference),
  KEY idx_reward_conversion_user_date (user_id,created_at,id),
  KEY idx_reward_conversion_status_date (status,created_at,id),
  CONSTRAINT fk_reward_conversion_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_reward_conversion_reviewer FOREIGN KEY (reviewed_by) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT chk_reward_conversion_values CHECK (points > 0 AND amount > 0 AND conversion_points > 0 AND conversion_amount > 0)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------------
-- SEED CATEGORIES
-- ---------------------------------------------------------------------------
INSERT INTO categories(name,slug,description,sort_order,status) VALUES
 ('Furniture','furniture','Furniture for homes and offices',1,'active'),
 ('Electronics','electronics','Electronic devices and accessories',2,'active'),
 ('Fashion','fashion','Clothing and fashion accessories',3,'active'),
 ('Home Decor','home-decor','Decor for living spaces',4,'active'),
 ('Accessories','accessories','Lifestyle accessories',5,'active');

-- ---------------------------------------------------------------------------
-- IMPLEMENTATION NOTES
-- ---------------------------------------------------------------------------
-- 1. Product creation should insert products, then variants; each variant gets inventory row via trigger.
-- 2. Use inventory_movements for stock receipts/sales/adjustments. Never directly update stock in PHP.
-- 3. Checkout must use a transaction, lock inventory rows with SELECT ... FOR UPDATE,
--    validate available stock, create order + item snapshots + adjustments, and write movements.
-- 4. A stock reservation workflow should update quantity_reserved transactionally; add explicit
--    reservation tables/expiry handling before enabling high-volume checkout.
-- 5. The order total view uses positive amounts for shipping/tax/fees and discounts are represented
--    as positive amounts subtracted by the PHP calculation. Adapt view if a different convention is chosen.
-- 6. Never trust client-supplied prices or totals. Calculate from database prices in PHP.
-- 7. Do not store card PAN/CVV or payment secrets. Verify signed provider webhooks and use idempotency.
-- 8. Restrict seller queries by authenticated seller_profiles.id; restrict admin operations server-side.
-- 9. The review trigger checks the buyer link but production logic must also verify that the item was delivered
--    and belongs to the reviewed product. Enforce that in the service layer or a stronger schema relation.
-- 10. Run this script against a disposable test database first and verify against your exact MySQL version.
