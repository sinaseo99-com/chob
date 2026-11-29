-- بازبینی مالی: snapshot تسویه، وضعیت needs_review، مرجوعی با بازرسی، رفع مغایرت، hash درخواست‌ها، تنظیمات نسخه‌دار.
ALTER TABLE fin_settlements
  ADD COLUMN bank_verification_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  ADD COLUMN terms_snapshot VARCHAR(400) NULL,
  ADD COLUMN hold_days_snapshot INT NULL,
  ADD COLUMN request_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL,
  ADD COLUMN stale_reason VARCHAR(300) NULL;
--//
ALTER TABLE fin_settlements MODIFY status VARCHAR(14) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'requested';
--//
ALTER TABLE fin_settlements DROP CONSTRAINT chk_fin_settlements_status;
--//
ALTER TABLE fin_settlements ADD CONSTRAINT chk_fin_settlements_status CHECK (status IN ('requested','approved','rejected','paid','needs_review'));
--//
ALTER TABLE pay_refunds
  ADD COLUMN return_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  ADD COLUMN request_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL;
--//
ALTER TABLE pay_refunds DROP CONSTRAINT chk_pay_refunds_kind;
--//
ALTER TABLE pay_refunds ADD CONSTRAINT chk_pay_refunds_kind CHECK (kind IN ('admin','goods','compensation','cancel'));
--//
ALTER TABLE pay_payments ADD COLUMN request_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL;
--//
ALTER TABLE ord_returns
  ADD COLUMN resolution VARCHAR(12) CHARACTER SET ascii COLLATE ascii_bin NULL,
  ADD COLUMN inspected_at DATETIME(6) NULL,
  ADD COLUMN inspected_by CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  ADD COLUMN request_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL;
--//
ALTER TABLE ord_returns ADD CONSTRAINT chk_ord_returns_resolution CHECK (resolution IS NULL OR resolution IN ('refund','no_refund'));
--//
ALTER TABLE ord_return_lines
  ADD COLUMN received_qty INT NOT NULL DEFAULT 0,
  ADD COLUMN resellable_qty INT NOT NULL DEFAULT 0,
  ADD COLUMN damaged_qty INT NOT NULL DEFAULT 0;
--//
ALTER TABLE ord_return_lines ADD CONSTRAINT chk_ord_return_lines_inspect CHECK (received_qty >= 0 AND resellable_qty >= 0 AND damaged_qty >= 0 AND resellable_qty + damaged_qty = received_qty AND received_qty <= qty);
--//
CREATE TABLE ord_discrepancy_resolutions (
  note_id     BIGINT NOT NULL PRIMARY KEY,
  resolved_by CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  resolution  VARCHAR(300) NOT NULL,
  resolved_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  CONSTRAINT fk_ord_disc_note FOREIGN KEY (note_id) REFERENCES ord_notes(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--//
-- تنظیمات نسخه‌دار (مقادیر پیش‌فرض عمداً خالی‌اند؛ هیچ سیاست حقوقی/مالی اختراع نمی‌شود)
CREATE TABLE app_settings (
  skey        VARCHAR(60) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  svalue      VARCHAR(500) NOT NULL,
  status      VARCHAR(10) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'proposed',
  version     INT NOT NULL DEFAULT 1,
  effective_from DATETIME(6) NULL,
  updated_by  CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  updated_at  DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  CONSTRAINT chk_app_settings_status CHECK (status IN ('proposed','confirmed'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
