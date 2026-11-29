-- اتصال تنظیمات به رفتار: مهلت/تمدید/تأخیر پرداخت مانده و نصب، همه به‌صورت snapshot روی خود سفارش (تغییر بعدی سیاست، سفارش قبلی را بازنویسی نمی‌کند).
ALTER TABLE orders_orders
  ADD COLUMN installation_policy VARCHAR(20) CHARACTER SET ascii COLLATE ascii_bin NULL,
  ADD COLUMN installation_price_rial BIGINT NULL,
  ADD COLUMN installation_terms VARCHAR(400) NULL,
  ADD COLUMN remaining_policy VARCHAR(8) CHARACTER SET ascii COLLATE ascii_bin NULL,
  ADD COLUMN remaining_due_at DATETIME(6) NULL,
  ADD COLUMN remaining_grace_until DATETIME(6) NULL,
  ADD COLUMN remaining_action VARCHAR(14) CHARACTER SET ascii COLLATE ascii_bin NULL,
  ADD COLUMN remaining_extended_days INT NOT NULL DEFAULT 0,
  ADD COLUMN remaining_state VARCHAR(8) CHARACTER SET ascii COLLATE ascii_bin NULL,
  ADD COLUMN remaining_overdue_at DATETIME(6) NULL,
  ADD KEY ix_orders_remaining (remaining_state, remaining_due_at);
--//
ALTER TABLE fin_settlements ADD COLUMN installation_snapshot VARCHAR(500) NULL;
