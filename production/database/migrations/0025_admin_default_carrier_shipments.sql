-- Tie each shipment record to the item whose fulfillment created it.
-- The unique key makes seller shipment transitions idempotent while still
-- allowing one order to be split across multiple shipments.
ALTER TABLE shipments
  ADD COLUMN order_item_id BIGINT UNSIGNED NULL AFTER order_id,
  ADD UNIQUE KEY uq_shipments_order_item (order_item_id),
  ADD CONSTRAINT fk_shipments_order_item
    FOREIGN KEY (order_item_id) REFERENCES order_items(id);

-- Rollback:
-- ALTER TABLE shipments
--   DROP FOREIGN KEY fk_shipments_order_item,
--   DROP INDEX uq_shipments_order_item,
--   DROP COLUMN order_item_id;
