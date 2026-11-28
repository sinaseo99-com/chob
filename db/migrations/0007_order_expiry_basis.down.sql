DELETE FROM config_setting_definitions WHERE setting_key IN ('orders.reservation.hold_minutes','revenue.commission.base','payments.deposit.base')
  AND NOT EXISTS (SELECT 1 FROM config_setting_values v WHERE v.setting_key IN ('orders.reservation.hold_minutes','revenue.commission.base','payments.deposit.base'));
--//
DROP TRIGGER trg_orders_groups_money_frozen;
--//
CREATE TRIGGER trg_orders_groups_money_frozen BEFORE UPDATE ON orders_groups FOR EACH ROW
  BEGIN
    IF NEW.subtotal_rial <> OLD.subtotal_rial OR NEW.shipping_rial <> OLD.shipping_rial OR NEW.total_rial <> OLD.total_rial OR NEW.commission_bp <> OLD.commission_bp OR NEW.commission_rial <> OLD.commission_rial OR NEW.commission_source <> OLD.commission_source OR NEW.deposit_enabled <> OLD.deposit_enabled OR NEW.deposit_bp <> OLD.deposit_bp OR NEW.deposit_rial <> OLD.deposit_rial OR NEW.seller_id <> OLD.seller_id THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'مبالغ و شرایط مالی مرسوله تغییرناپذیرند';
    END IF;
  END;
--//
ALTER TABLE orders_groups DROP CONSTRAINT chk_orders_groups_bases;
--//
ALTER TABLE orders_groups DROP COLUMN commission_base, DROP COLUMN deposit_base, DROP COLUMN basis_state;
--//
DROP INDEX ix_orders_orders_expiry ON orders_orders;
--//
ALTER TABLE orders_orders DROP CONSTRAINT chk_orders_orders_status;
--//
UPDATE orders_orders SET status = 'cancelled' WHERE status = 'expired';
--//
ALTER TABLE orders_orders ADD CONSTRAINT chk_orders_orders_status CHECK (status IN ('placed','cancelled'));
--//
ALTER TABLE orders_orders DROP COLUMN expires_at, DROP COLUMN expired_at;
