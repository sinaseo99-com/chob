ALTER TABLE fin_settlements DROP COLUMN installation_snapshot;
--//
ALTER TABLE orders_orders DROP KEY ix_orders_remaining;
--//
ALTER TABLE orders_orders DROP COLUMN installation_policy, DROP COLUMN installation_price_rial, DROP COLUMN installation_terms, DROP COLUMN remaining_policy, DROP COLUMN remaining_due_at, DROP COLUMN remaining_grace_until, DROP COLUMN remaining_action, DROP COLUMN remaining_extended_days, DROP COLUMN remaining_state, DROP COLUMN remaining_overdue_at;
