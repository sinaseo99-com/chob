-- دو سیاست زمانیِ مستقل، هرکدام با snapshot و ارجاع نسخهٔ تنظیم:
-- ۱) شرایط پذیرفته‌شدهٔ مهلت پرداخت مانده روی خود سفارش در لحظهٔ ثبت (سررسید از زمان دریافت بیعانه با همان شرایط محاسبه می‌شود)
-- ۲) مهلت نگهداشت تسویه روی هر مرسوله در لحظهٔ ثبت و روی ردیف تسویه هنگام درخواست (قابل ردیابی تا نسخهٔ تنظیم)
ALTER TABLE orders_orders
  ADD COLUMN terms_captured_at DATETIME(6) NULL,
  ADD COLUMN terms_remaining_due_days INT NULL,
  ADD COLUMN terms_remaining_grace_days INT NULL,
  ADD COLUMN terms_remaining_action VARCHAR(14) CHARACTER SET ascii COLLATE ascii_bin NULL,
  ADD COLUMN terms_remaining_ref VARCHAR(200) CHARACTER SET ascii COLLATE ascii_bin NULL;
--//
ALTER TABLE orders_groups
  ADD COLUMN hold_days_snapshot INT NULL,
  ADD COLUMN hold_terms_ref VARCHAR(80) CHARACTER SET ascii COLLATE ascii_bin NULL;
--//
ALTER TABLE fin_settlement_items
  ADD COLUMN hold_days_applied INT NULL,
  ADD COLUMN hold_terms_ref VARCHAR(80) CHARACTER SET ascii COLLATE ascii_bin NULL;
