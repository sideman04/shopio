-- Migration 0023: strengthen the existing hierarchical category model.
-- categories.parent_id is already present in the production schema. This
-- migration adds traversal indexes and a direct self-parent guard.

ALTER TABLE categories
  ADD INDEX idx_categories_status_parent_sort (status, parent_id, sort_order),
  ADD INDEX idx_categories_name_status (name, status);

DELIMITER //

DROP TRIGGER IF EXISTS categories_before_update_self_parent//
CREATE TRIGGER categories_before_update_self_parent
BEFORE UPDATE ON categories
FOR EACH ROW
BEGIN
  IF NEW.parent_id IS NOT NULL AND NEW.parent_id = OLD.id THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'A category cannot be its own parent';
  END IF;
END//

DELIMITER ;

-- Rollback:
-- DROP TRIGGER IF EXISTS categories_before_update_self_parent;
-- ALTER TABLE categories
--   DROP INDEX idx_categories_status_parent_sort,
--   DROP INDEX idx_categories_name_status;
