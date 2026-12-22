-- Migration 0024: retain whether order prices included tax at checkout.
ALTER TABLE orders
  ADD COLUMN tax_inclusive TINYINT(1) NOT NULL DEFAULT 0 AFTER currency;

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

-- Rollback:
-- Recreate v_order_totals with the pre-0024 grand_total expression, then:
-- ALTER TABLE orders DROP COLUMN tax_inclusive;
