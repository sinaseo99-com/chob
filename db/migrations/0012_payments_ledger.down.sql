DROP TABLE fin_settlement_items;
--//
DROP TABLE fin_settlements;
--//
DROP TABLE fin_lines;
--//
DROP TABLE fin_txns;
--//
DROP TABLE pay_refund_lines;
--//
DROP TABLE pay_refunds;
--//
DROP TABLE pay_sandbox_decisions;
--//
DROP TABLE pay_allocations;
--//
DROP TABLE pay_payments;
--//
ALTER TABLE orders_groups DROP CONSTRAINT chk_orders_groups_paid;
--//
ALTER TABLE orders_groups DROP COLUMN paid_rial, DROP COLUMN refunded_rial, DROP COLUMN commission_paid_rial, DROP COLUMN commission_refunded_rial;
--//
ALTER TABLE orders_orders DROP CONSTRAINT chk_orders_orders_paid;
--//
ALTER TABLE orders_orders DROP COLUMN installation_requested, DROP COLUMN paid_rial, DROP COLUMN refunded_rial;
