DROP TRIGGER trg_orders_orders_money_frozen;
--//
CREATE TRIGGER trg_orders_orders_money_frozen BEFORE UPDATE ON orders_orders
  FOR EACH ROW
  BEGIN
    IF NEW.subtotal_rial <> OLD.subtotal_rial OR NEW.shipping_rial <> OLD.shipping_rial OR NEW.total_rial <> OLD.total_rial OR NEW.deposit_rial <> OLD.deposit_rial OR NEW.user_id <> OLD.user_id OR NEW.address <> OLD.address THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'مبالغ سفارش تغییرناپذیرند';
    END IF;
  END;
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
ALTER TABLE orders_groups DROP CONSTRAINT chk_orders_groups_money;
--//
ALTER TABLE orders_groups DROP COLUMN discount_rial, DROP COLUMN discount_funded_by;
--//
ALTER TABLE orders_groups ADD CONSTRAINT chk_orders_groups_money CHECK (subtotal_rial > 0 AND shipping_rial >= 0 AND total_rial = subtotal_rial + shipping_rial AND commission_bp BETWEEN 0 AND 10000 AND commission_rial >= 0 AND commission_rial <= subtotal_rial AND deposit_bp BETWEEN 0 AND 10000 AND deposit_rial >= 0 AND deposit_rial <= total_rial AND (deposit_enabled = 1 OR deposit_rial = 0));
--//
ALTER TABLE orders_orders DROP CONSTRAINT chk_orders_orders_money;
--//
ALTER TABLE orders_orders DROP COLUMN discount_rial, DROP COLUMN coupon_code;
--//
ALTER TABLE orders_orders ADD CONSTRAINT chk_orders_orders_money CHECK (subtotal_rial > 0 AND shipping_rial >= 0 AND total_rial = subtotal_rial + shipping_rial AND deposit_rial >= 0 AND deposit_rial <= total_rial);
--//
DROP TABLE promo_redemptions;
--//
DROP TABLE promo_coupons;
--//
DROP TABLE ord_return_lines;
--//
DROP TABLE ord_returns;
--//
DROP TABLE ord_notes;
--//
DROP TABLE ship_events;
--//
DROP TABLE ship_shipments;
