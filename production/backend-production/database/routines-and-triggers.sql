-- Ragize database routines and triggers
-- Reference definitions for backup, version control and future restoration.
-- Do not execute against production without a reviewed migration plan.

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

CREATE TRIGGER trg_variant_after_insert
AFTER INSERT ON product_variants
FOR EACH ROW
BEGIN
  INSERT INTO inventory (variant_id,quantity_on_hand,quantity_reserved,low_stock_threshold)
  VALUES (NEW.id,0,0,5);
END$$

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
