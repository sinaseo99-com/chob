-- بستهٔ ۲ / مرحله ۳ (اصلاح): انقضای رزرو سفارش پرداخت‌نشده + مبنای محاسبهٔ کمیسیون/بیعانه قابل تنظیم و snapshot‌شده.
-- سفارش پرداخت‌نشده تا expires_at رزرو نگه می‌دارد؛ پس از آن job تکرارپذیر آن را expired می‌کند و موجودی آزاد می‌شود.
-- مبنای کمیسیون/بیعانه «تنظیم نمونه» است (تأیید نهایی تجاری نشده)؛ مبنای به‌کاررفته روی مرسوله ثبت می‌شود و بعداً عوض نمی‌شود.
ALTER TABLE orders_orders
  ADD COLUMN expires_at DATETIME(6) NULL AFTER created_at,
  ADD COLUMN expired_at DATETIME(6) NULL AFTER cancelled_at;
--//
ALTER TABLE orders_orders DROP CONSTRAINT chk_orders_orders_status;
--//
ALTER TABLE orders_orders ADD CONSTRAINT chk_orders_orders_status CHECK (status IN ('placed','cancelled','expired'));
--//
CREATE INDEX ix_orders_orders_expiry ON orders_orders (status, payment_status, expires_at);
--//
ALTER TABLE orders_groups
  ADD COLUMN commission_base VARCHAR(20) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'items',
  ADD COLUMN deposit_base VARCHAR(20) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'total',
  ADD COLUMN basis_state VARCHAR(10) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'sample';
--//
ALTER TABLE orders_groups ADD CONSTRAINT chk_orders_groups_bases CHECK (commission_base IN ('items','items_shipping') AND deposit_base IN ('total','items') AND basis_state IN ('sample','confirmed'));
--//
DROP TRIGGER trg_orders_groups_money_frozen;
--//
CREATE TRIGGER trg_orders_groups_money_frozen BEFORE UPDATE ON orders_groups FOR EACH ROW
  BEGIN
    IF NEW.subtotal_rial <> OLD.subtotal_rial OR NEW.shipping_rial <> OLD.shipping_rial OR NEW.total_rial <> OLD.total_rial OR NEW.commission_bp <> OLD.commission_bp OR NEW.commission_rial <> OLD.commission_rial OR NEW.commission_source <> OLD.commission_source OR NEW.deposit_enabled <> OLD.deposit_enabled OR NEW.deposit_bp <> OLD.deposit_bp OR NEW.deposit_rial <> OLD.deposit_rial OR NEW.seller_id <> OLD.seller_id OR NEW.commission_base <> OLD.commission_base OR NEW.deposit_base <> OLD.deposit_base OR NEW.basis_state <> OLD.basis_state THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'مبالغ و شرایط مالی مرسوله تغییرناپذیرند';
    END IF;
  END;
--//
INSERT INTO config_setting_definitions(setting_key, module, description_fa, value_type) VALUES
  ('orders.reservation.hold_minutes', 'orders',  'مدت نگه‌داشتن رزرو موجودی سفارش پرداخت‌نشده (دقیقه) پیش از انقضا', 'int'),
  ('revenue.commission.base',        'finance', 'مبنای محاسبهٔ کمیسیون سفارش: items (جمع کالاها) یا items_shipping (کالا + حمل)', 'text'),
  ('payments.deposit.base',          'payments','مبنای محاسبهٔ بیعانه: total (کالا + حمل) یا items (فقط کالا)', 'text');
