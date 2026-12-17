ALTER TABLE notifications
  ADD COLUMN category VARCHAR(40) NOT NULL DEFAULT 'general',
  ADD COLUMN event_key VARCHAR(191) NULL,
  ADD UNIQUE KEY uq_notifications_user_event (user_id,event_key),
  ADD KEY idx_notifications_user_category_created (user_id,category,created_at,id);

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

INSERT INTO schema_migrations (version) VALUES ('0017_in_app_notification_system')
  ON DUPLICATE KEY UPDATE version = version;
