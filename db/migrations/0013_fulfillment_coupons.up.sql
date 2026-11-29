-- بستهٔ ۵: ارسال/رهگیری با تاریخچه، یادداشت و مغایرت سفارش، مرجوعی، و کوپن سروری با کنترل هم‌زمانی.
CREATE TABLE ship_shipments (
  id            CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  group_id      CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  carrier       VARCHAR(80) NOT NULL,
  tracking_code VARCHAR(80) NULL,
  status        VARCHAR(12) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'shipped',
  shipped_at    DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  delivered_at  DATETIME(6) NULL,
  created_by    CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  UNIQUE KEY uq_ship_shipments_group (group_id),
  CONSTRAINT fk_ship_shipments_group FOREIGN KEY (group_id) REFERENCES orders_groups(id),
  CONSTRAINT chk_ship_shipments_status CHECK (status IN ('shipped','delivered'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--//
CREATE TABLE ship_events (
  id          BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  shipment_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  kind        VARCHAR(12) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  note        VARCHAR(300) NOT NULL DEFAULT '',
  actor_id    CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  at          DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  KEY ix_ship_events_shipment (shipment_id, id),
  CONSTRAINT fk_ship_events_shipment FOREIGN KEY (shipment_id) REFERENCES ship_shipments(id),
  CONSTRAINT chk_ship_events_kind CHECK (kind IN ('shipped','update','delivered'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--//
CREATE TRIGGER trg_ship_events_no_update BEFORE UPDATE ON ship_events FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'تاریخچهٔ ارسال فقط‌افزودنی است';
--//
CREATE TRIGGER trg_ship_events_no_delete BEFORE DELETE ON ship_events FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'تاریخچهٔ ارسال فقط‌افزودنی است';
--//
-- یادداشت/مغایرت: group_id خالی = سطح سفارش (فقط مدیر)؛ با group_id، فروشندهٔ همان مرسوله هم می‌بیند. فقط‌افزودنی.
CREATE TABLE ord_notes (
  id         BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  order_id   CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  group_id   CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  kind       VARCHAR(12) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  body       VARCHAR(1000) NOT NULL,
  author_id  CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  KEY ix_ord_notes_order (order_id, id),
  CONSTRAINT fk_ord_notes_order FOREIGN KEY (order_id) REFERENCES orders_orders(id),
  CONSTRAINT chk_ord_notes_kind CHECK (kind IN ('note','discrepancy'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--//
CREATE TRIGGER trg_ord_notes_no_update BEFORE UPDATE ON ord_notes FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'یادداشت‌ها فقط‌افزودنی‌اند';
--//
CREATE TRIGGER trg_ord_notes_no_delete BEFORE DELETE ON ord_notes FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'یادداشت‌ها فقط‌افزودنی‌اند';
--//
CREATE TABLE ord_returns (
  id          CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  order_id    CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  group_id    CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  status      VARCHAR(10) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'requested',
  reason      VARCHAR(500) NOT NULL,
  review_note VARCHAR(300) NULL,
  requested_by CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  reviewed_by CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  reviewed_at DATETIME(6) NULL,
  idempotency_key VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  created_at  DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  UNIQUE KEY uq_ord_returns_idem (requested_by, idempotency_key),
  KEY ix_ord_returns_group (group_id),
  CONSTRAINT fk_ord_returns_group FOREIGN KEY (group_id) REFERENCES orders_groups(id),
  CONSTRAINT chk_ord_returns_status CHECK (status IN ('requested','approved','rejected','received','closed'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--//
CREATE TABLE ord_return_lines (
  return_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  item_id   CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  qty       INT NOT NULL,
  PRIMARY KEY (return_id, item_id),
  CONSTRAINT fk_ord_return_lines_return FOREIGN KEY (return_id) REFERENCES ord_returns(id),
  CONSTRAINT fk_ord_return_lines_item FOREIGN KEY (item_id) REFERENCES orders_items(id),
  CONSTRAINT chk_ord_return_lines_qty CHECK (qty > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--//
-- کوپن: یا درصدی (bp) یا مبلغ ثابت (ریال). scope=seller فقط برای مرسولهٔ همان فروشنده؛ scope=platform روی همهٔ مرسوله‌ها (تقسیم نسبی).
-- funded_by=platform: تخفیف از کمیسیون همان مرسوله کسر می‌شود (سقف = کمیسیون) تا سهم فروشنده کم نشود؛ funded_by=seller: از سهم فروشنده.
CREATE TABLE promo_coupons (
  id                CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  code              VARCHAR(40) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  title             VARCHAR(120) NOT NULL,
  kind              VARCHAR(8) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  value             BIGINT NOT NULL,
  max_discount_rial BIGINT NULL,
  min_subtotal_rial BIGINT NOT NULL DEFAULT 0,
  scope             VARCHAR(8) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  seller_id         CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  funded_by         VARCHAR(8) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  usage_limit       INT NULL,
  per_user_limit    INT NOT NULL DEFAULT 1,
  used_count        INT NOT NULL DEFAULT 0,
  starts_at         DATETIME(6) NULL,
  ends_at           DATETIME(6) NULL,
  active            TINYINT(1) NOT NULL DEFAULT 1,
  created_by        CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  created_at        DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  UNIQUE KEY uq_promo_coupons_code (code),
  CONSTRAINT fk_promo_coupons_seller FOREIGN KEY (seller_id) REFERENCES sellers_sellers(id),
  CONSTRAINT chk_promo_coupons CHECK (kind IN ('percent','fixed') AND value > 0 AND (kind = 'fixed' OR value <= 10000) AND scope IN ('platform','seller') AND (scope = 'seller') = (seller_id IS NOT NULL) AND funded_by IN ('seller','platform') AND (scope = 'seller' OR funded_by = 'platform') AND per_user_limit >= 1 AND min_subtotal_rial >= 0 AND used_count >= 0 AND (usage_limit IS NULL OR (usage_limit >= 1 AND used_count <= usage_limit)))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--//
CREATE TABLE promo_redemptions (
  id           CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  coupon_id    CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  order_id     CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  user_id      CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  discount_rial BIGINT NOT NULL,
  status       VARCHAR(8) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'active',
  created_at   DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  voided_at    DATETIME(6) NULL,
  UNIQUE KEY uq_promo_redemptions_order (order_id),
  KEY ix_promo_redemptions_user (coupon_id, user_id, status),
  CONSTRAINT fk_promo_redemptions_coupon FOREIGN KEY (coupon_id) REFERENCES promo_coupons(id),
  CONSTRAINT fk_promo_redemptions_order FOREIGN KEY (order_id) REFERENCES orders_orders(id),
  CONSTRAINT chk_promo_redemptions CHECK (status IN ('active','void') AND discount_rial > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--//
-- تخفیف در سفارش/مرسوله: total = subtotal + shipping − discount. کمیسیون ذخیره‌شده مؤثر است (پس از اثر تخفیف).
ALTER TABLE orders_orders DROP CONSTRAINT chk_orders_orders_money;
--//
ALTER TABLE orders_orders ADD COLUMN discount_rial BIGINT NOT NULL DEFAULT 0, ADD COLUMN coupon_code VARCHAR(40) CHARACTER SET ascii COLLATE ascii_bin NULL;
--//
ALTER TABLE orders_orders ADD CONSTRAINT chk_orders_orders_money CHECK (subtotal_rial > 0 AND shipping_rial >= 0 AND discount_rial >= 0 AND discount_rial < subtotal_rial AND total_rial = subtotal_rial + shipping_rial - discount_rial AND deposit_rial >= 0 AND deposit_rial <= total_rial);
--//
ALTER TABLE orders_groups DROP CONSTRAINT chk_orders_groups_money;
--//
ALTER TABLE orders_groups ADD COLUMN discount_rial BIGINT NOT NULL DEFAULT 0, ADD COLUMN discount_funded_by VARCHAR(8) CHARACTER SET ascii COLLATE ascii_bin NULL;
--//
ALTER TABLE orders_groups ADD CONSTRAINT chk_orders_groups_money CHECK (subtotal_rial > 0 AND shipping_rial >= 0 AND discount_rial >= 0 AND discount_rial < subtotal_rial AND total_rial = subtotal_rial + shipping_rial - discount_rial AND commission_bp BETWEEN 0 AND 10000 AND commission_rial >= 0 AND commission_rial <= subtotal_rial AND deposit_bp BETWEEN 0 AND 10000 AND deposit_rial >= 0 AND deposit_rial <= total_rial AND (deposit_enabled = 1 OR deposit_rial = 0));
--//
DROP TRIGGER trg_orders_groups_money_frozen;
--//
CREATE TRIGGER trg_orders_groups_money_frozen BEFORE UPDATE ON orders_groups FOR EACH ROW
  BEGIN
    IF NEW.subtotal_rial <> OLD.subtotal_rial OR NEW.shipping_rial <> OLD.shipping_rial OR NEW.total_rial <> OLD.total_rial OR NEW.discount_rial <> OLD.discount_rial OR NEW.commission_bp <> OLD.commission_bp OR NEW.commission_rial <> OLD.commission_rial OR NEW.commission_source <> OLD.commission_source OR NEW.deposit_enabled <> OLD.deposit_enabled OR NEW.deposit_bp <> OLD.deposit_bp OR NEW.deposit_rial <> OLD.deposit_rial OR NEW.seller_id <> OLD.seller_id OR NEW.commission_base <> OLD.commission_base OR NEW.deposit_base <> OLD.deposit_base OR NEW.basis_state <> OLD.basis_state THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'مبالغ و شرایط مالی مرسوله تغییرناپذیرند';
    END IF;
  END;
--//
DROP TRIGGER trg_orders_orders_money_frozen;
--//
CREATE TRIGGER trg_orders_orders_money_frozen BEFORE UPDATE ON orders_orders
  FOR EACH ROW
  BEGIN
    IF NEW.subtotal_rial <> OLD.subtotal_rial OR NEW.shipping_rial <> OLD.shipping_rial OR NEW.total_rial <> OLD.total_rial OR NEW.discount_rial <> OLD.discount_rial OR NEW.deposit_rial <> OLD.deposit_rial OR NEW.user_id <> OLD.user_id OR NEW.address <> OLD.address THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'مبالغ سفارش تغییرناپذیرند';
    END IF;
  END;
