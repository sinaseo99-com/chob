ALTER TABLE pay_refunds DROP COLUMN adjusted_rial;
--//
ALTER TABLE orders_groups DROP CONSTRAINT chk_orders_groups_adj;
--//
ALTER TABLE orders_groups DROP COLUMN adjusted_rial, DROP COLUMN reversed_rial;
