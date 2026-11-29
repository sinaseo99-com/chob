DROP TABLE app_settings;
--//
DROP TABLE ord_discrepancy_resolutions;
--//
ALTER TABLE ord_return_lines DROP CONSTRAINT chk_ord_return_lines_inspect;
--//
ALTER TABLE ord_return_lines DROP COLUMN received_qty, DROP COLUMN resellable_qty, DROP COLUMN damaged_qty;
--//
ALTER TABLE ord_returns DROP CONSTRAINT chk_ord_returns_resolution;
--//
ALTER TABLE ord_returns DROP COLUMN resolution, DROP COLUMN inspected_at, DROP COLUMN inspected_by, DROP COLUMN request_hash;
--//
ALTER TABLE pay_payments DROP COLUMN request_hash;
--//
ALTER TABLE pay_refunds DROP CONSTRAINT chk_pay_refunds_kind;
--//
UPDATE pay_refunds SET kind = 'admin';
--//
ALTER TABLE pay_refunds ADD CONSTRAINT chk_pay_refunds_kind CHECK (kind IN ('admin'));
--//
ALTER TABLE pay_refunds DROP COLUMN return_id, DROP COLUMN request_hash;
--//
ALTER TABLE fin_settlements DROP CONSTRAINT chk_fin_settlements_status;
--//
UPDATE fin_settlements SET status = 'rejected' WHERE status = 'needs_review';
--//
ALTER TABLE fin_settlements MODIFY status VARCHAR(10) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'requested';
--//
ALTER TABLE fin_settlements ADD CONSTRAINT chk_fin_settlements_status CHECK (status IN ('requested','approved','rejected','paid'));
--//
ALTER TABLE fin_settlements DROP COLUMN bank_verification_id, DROP COLUMN terms_snapshot, DROP COLUMN hold_days_snapshot, DROP COLUMN request_hash, DROP COLUMN stale_reason;
