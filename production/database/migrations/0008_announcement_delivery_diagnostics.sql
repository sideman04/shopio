ALTER TABLE announcement_recipients
  ADD COLUMN last_attempt_at DATETIME NULL AFTER attempts,
  ADD COLUMN last_error_details VARCHAR(500) NULL AFTER last_error_code;
