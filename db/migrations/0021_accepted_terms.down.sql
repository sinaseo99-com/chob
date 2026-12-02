ALTER TABLE fin_settlement_items DROP COLUMN hold_days_applied, DROP COLUMN hold_terms_ref;
--//
ALTER TABLE orders_groups DROP COLUMN hold_days_snapshot, DROP COLUMN hold_terms_ref;
--//
ALTER TABLE orders_orders DROP COLUMN terms_captured_at, DROP COLUMN terms_remaining_due_days, DROP COLUMN terms_remaining_grace_days, DROP COLUMN terms_remaining_action, DROP COLUMN terms_remaining_ref;
