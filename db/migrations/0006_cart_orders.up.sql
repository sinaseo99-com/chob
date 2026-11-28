-- بستهٔ ۲ / مرحله ۳: سبد و سفارش سروری (بدون پرداخت). پول BIGINT ریال؛ قیمت‌ها هنگام ثبت سفارش در سرور محاسبه و snapshot می‌شوند.
-- سبد: هر کاربر فقط یک سبد باز دارد (open_user یکتا؛ پس از تبدیل NULL می‌شود). سبد قیمت ذخیره نمی‌کند؛ قیمت همیشه از کاتالوگ خوانده می‌شود.
CREATE TABLE orders_carts (
  id         CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  user_id    CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  status     VARCHAR(10) NOT NULL DEFAULT 'open',
  open_user  CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  UNIQUE KEY uq_orders_carts_open (open_user),
  KEY ix_orders_carts_user (user_id),
  CONSTRAINT fk_orders_carts_user FOREIGN KEY (user_id) REFERENCES iam_users(id),
  CONSTRAINT chk_orders_carts_status CHECK (status IN ('open','converted')),
  CONSTRAINT chk_orders_carts_open CHECK ((status = 'open' AND open_user = user_id) OR (status = 'converted' AND open_user IS NULL))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--//
CREATE TABLE orders_cart_items (
  cart_id    CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  variant_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  qty        INT NOT NULL,
  added_at   DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (cart_id, variant_id),
  CONSTRAINT fk_orders_cart_items_cart FOREIGN KEY (cart_id) REFERENCES orders_carts(id),
  CONSTRAINT fk_orders_cart_items_variant FOREIGN KEY (variant_id) REFERENCES catalog_variants(id),
  CONSTRAINT chk_orders_cart_items_qty CHECK (qty BETWEEN 1 AND 99)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--//
-- سفارش مشتری. وضعیت سفارش، پرداخت، (در گروه) تأمین و ارسال جدا هستند. cart_id یکتا ⇒ از یک سبد فقط یک سفارش.
-- (user_id, idempotency_key) یکتا ⇒ تکرار همان درخواست همان سفارش را برمی‌گرداند.
CREATE TABLE orders_orders (
  id              CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  seq             BIGINT NOT NULL AUTO_INCREMENT,
  number          VARCHAR(40) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  user_id         CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  cart_id         CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  idempotency_key VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  status          VARCHAR(12) NOT NULL DEFAULT 'placed',
  payment_status  VARCHAR(12) NOT NULL DEFAULT 'unpaid',
  subtotal_rial   BIGINT NOT NULL,
  shipping_rial   BIGINT NOT NULL,
  total_rial      BIGINT NOT NULL,
  deposit_rial    BIGINT NOT NULL,
  address         TEXT NOT NULL,
  created_at      DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  cancelled_at    DATETIME(6) NULL,
  UNIQUE KEY uq_orders_orders_seq (seq),
  UNIQUE KEY uq_orders_orders_number (number),
  UNIQUE KEY uq_orders_orders_cart (cart_id),
  UNIQUE KEY uq_orders_orders_idem (user_id, idempotency_key),
  KEY ix_orders_orders_user (user_id, seq),
  CONSTRAINT fk_orders_orders_user FOREIGN KEY (user_id) REFERENCES iam_users(id),
  CONSTRAINT fk_orders_orders_cart FOREIGN KEY (cart_id) REFERENCES orders_carts(id),
  CONSTRAINT chk_orders_orders_status CHECK (status IN ('placed','cancelled')),
  CONSTRAINT chk_orders_orders_payment CHECK (payment_status IN ('unpaid','deposit_paid','paid','refunded')),
  CONSTRAINT chk_orders_orders_money CHECK (subtotal_rial > 0 AND shipping_rial >= 0 AND total_rial = subtotal_rial + shipping_rial AND deposit_rial >= 0 AND deposit_rial <= total_rial)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--//
-- مرسوله = بخشی از سفارش که مال یک فروشنده است. شرایط مالی (کمیسیون/بیعانه) هنگام ثبت snapshot می‌شود و بعداً با تغییر شرایط فروشنده عوض نمی‌شود.
CREATE TABLE orders_groups (
  id                 CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  order_id           CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  seller_id          CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  number             VARCHAR(48) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  seller_name        VARCHAR(150) NOT NULL,
  subtotal_rial      BIGINT NOT NULL,
  shipping_rial      BIGINT NOT NULL,
  total_rial         BIGINT NOT NULL,
  commission_bp      INT NOT NULL,
  commission_source  VARCHAR(20) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  commission_rial    BIGINT NOT NULL,
  deposit_enabled    TINYINT(1) NOT NULL,
  deposit_bp         INT NOT NULL DEFAULT 0,
  deposit_rial       BIGINT NOT NULL,
  payment_status     VARCHAR(12) NOT NULL DEFAULT 'unpaid',
  fulfillment_status VARCHAR(12) NOT NULL DEFAULT 'new',
  shipping_status    VARCHAR(12) NOT NULL DEFAULT 'not_shipped',
  UNIQUE KEY uq_orders_groups_number (number),
  UNIQUE KEY uq_orders_groups_order_seller (order_id, seller_id),
  KEY ix_orders_groups_seller (seller_id, order_id),
  CONSTRAINT fk_orders_groups_order FOREIGN KEY (order_id) REFERENCES orders_orders(id),
  CONSTRAINT fk_orders_groups_seller FOREIGN KEY (seller_id) REFERENCES sellers_sellers(id),
  CONSTRAINT chk_orders_groups_payment CHECK (payment_status IN ('unpaid','deposit_paid','paid','refunded')),
  CONSTRAINT chk_orders_groups_fulfillment CHECK (fulfillment_status IN ('new','processing','ready','cancelled')),
  CONSTRAINT chk_orders_groups_shipping CHECK (shipping_status IN ('not_shipped','shipped','delivered')),
  CONSTRAINT chk_orders_groups_money CHECK (subtotal_rial > 0 AND shipping_rial >= 0 AND total_rial = subtotal_rial + shipping_rial AND commission_bp BETWEEN 0 AND 10000 AND commission_rial >= 0 AND commission_rial <= subtotal_rial AND deposit_bp BETWEEN 0 AND 10000 AND deposit_rial >= 0 AND deposit_rial <= total_rial AND (deposit_enabled = 1 OR deposit_rial = 0))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--//
CREATE TABLE orders_items (
  id              CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  order_id        CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  group_id        CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  variant_id      CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  product_slug    VARCHAR(80) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  sku             VARCHAR(60) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  title           VARCHAR(200) NOT NULL,
  variant_name    VARCHAR(100) NOT NULL,
  unit_price_rial BIGINT NOT NULL,
  qty             INT NOT NULL,
  line_total_rial BIGINT NOT NULL,
  KEY ix_orders_items_order (order_id),
  KEY ix_orders_items_group (group_id),
  CONSTRAINT fk_orders_items_order FOREIGN KEY (order_id) REFERENCES orders_orders(id),
  CONSTRAINT fk_orders_items_group FOREIGN KEY (group_id) REFERENCES orders_groups(id),
  CONSTRAINT fk_orders_items_variant FOREIGN KEY (variant_id) REFERENCES catalog_variants(id),
  CONSTRAINT chk_orders_items_money CHECK (unit_price_rial > 0 AND qty BETWEEN 1 AND 99 AND line_total_rial = unit_price_rial * qty)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--//
-- snapshot تغییرناپذیر: ردیف‌های مالی سفارش پس از ثبت قابل ویرایش/حذف نیستند (وضعیت‌ها فقط از مسیر برنامه عوض می‌شوند).
CREATE TRIGGER trg_orders_items_no_update BEFORE UPDATE ON orders_items FOR EACH ROW
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'ردیف‌های سفارش تغییرناپذیرند';
--//
CREATE TRIGGER trg_orders_items_no_delete BEFORE DELETE ON orders_items FOR EACH ROW
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'ردیف‌های سفارش تغییرناپذیرند';
--//
CREATE TRIGGER trg_orders_groups_money_frozen BEFORE UPDATE ON orders_groups FOR EACH ROW
  BEGIN
    IF NEW.subtotal_rial <> OLD.subtotal_rial OR NEW.shipping_rial <> OLD.shipping_rial OR NEW.total_rial <> OLD.total_rial OR NEW.commission_bp <> OLD.commission_bp OR NEW.commission_rial <> OLD.commission_rial OR NEW.commission_source <> OLD.commission_source OR NEW.deposit_enabled <> OLD.deposit_enabled OR NEW.deposit_bp <> OLD.deposit_bp OR NEW.deposit_rial <> OLD.deposit_rial OR NEW.seller_id <> OLD.seller_id THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'مبالغ و شرایط مالی مرسوله تغییرناپذیرند';
    END IF;
  END;
--//
CREATE TRIGGER trg_orders_orders_money_frozen BEFORE UPDATE ON orders_orders
  FOR EACH ROW
  BEGIN
    IF NEW.subtotal_rial <> OLD.subtotal_rial OR NEW.shipping_rial <> OLD.shipping_rial OR NEW.total_rial <> OLD.total_rial OR NEW.deposit_rial <> OLD.deposit_rial OR NEW.user_id <> OLD.user_id OR NEW.address <> OLD.address THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'مبالغ سفارش تغییرناپذیرند';
    END IF;
  END;
