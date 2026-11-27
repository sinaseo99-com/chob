-- نمونه فنی بسته ۰ روی MariaDB/MySQL (ADR-015): جدا از جدول‌های محصول، با پیشوند spike_.
-- جداکنندهٔ دستورها: خط `--//`. این جدول‌ها «طرح نهایی» نیستند.
-- تفاوت با PostgreSQL: قید deferred/partial-index/دامنه نیست؛ جایگزین‌ها:
--   • جمع زیرسفارش‌ها = مادر: «مهر» کردن سفارش با UPDATE total (تریگر می‌سنجد) + ممنوعیت افزودن/تغییر پس از مهر.
--   • توازن دفتر: سند «open» ← خطوط ← «posted» (تریگر توازن را هنگام پست می‌سنجد؛ پس از آن تغییرناپذیر).
--   • یک پرداخت در انتظار: ستون تولیدشده با UNIQUE (NULL برای غیرمعلق).
DROP TABLE IF EXISTS spike_subscription_invoices, spike_ledger_lines, spike_ledger_journals, spike_returns, spike_recon_cases, spike_webhook_events,
  spike_payment_allocations, spike_payments, spike_reservations, spike_order_items, spike_sub_orders, spike_orders, spike_bundle_components, spike_stock, spike_platform, spike_sellers;
--//
CREATE TABLE spike_sellers (
  id INT NOT NULL PRIMARY KEY, name VARCHAR(100) NOT NULL,
  deposit_enabled BOOLEAN NOT NULL DEFAULT 0,
  commission_override_bp INT NULL,  -- NULL = بدون نرخ اختصاصی؛ 0 = نرخ صفر صریح
  sub_valid_until DATE NULL,
  CONSTRAINT chk_sellers_override CHECK (commission_override_bp IS NULL OR commission_override_bp BETWEEN 0 AND 10000)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--//
CREATE TABLE spike_platform (
  id INT NOT NULL PRIMARY KEY DEFAULT 1, commission_default_bp INT NOT NULL, deposit_bp INT NOT NULL, version INT NOT NULL DEFAULT 1,
  CONSTRAINT chk_platform_single CHECK (id = 1)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--//
CREATE TABLE spike_stock (
  seller_id INT NOT NULL, sku VARCHAR(100) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
  sellable INT NOT NULL, reserved INT NOT NULL DEFAULT 0,
  PRIMARY KEY (seller_id, sku),
  CONSTRAINT fk_stock_seller FOREIGN KEY (seller_id) REFERENCES spike_sellers(id),
  CONSTRAINT chk_stock_sellable CHECK (sellable >= 0),
  CONSTRAINT chk_stock_reserved CHECK (reserved >= 0),
  CONSTRAINT chk_stock_never_oversold CHECK (reserved <= sellable)   -- آخرین خط دفاع در پایگاه داده
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--//
CREATE TABLE spike_bundle_components (
  seller_id INT NOT NULL, bundle_sku VARCHAR(100) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL, component_sku VARCHAR(100) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
  qty INT NOT NULL, list_price BIGINT NOT NULL,
  PRIMARY KEY (seller_id, bundle_sku, component_sku),
  CONSTRAINT chk_bundle_qty CHECK (qty > 0), CONSTRAINT chk_bundle_price CHECK (list_price > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--//
CREATE TABLE spike_orders (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY, idem_key VARCHAR(100) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
  customer_id VARCHAR(100) NOT NULL, status VARCHAR(30) NOT NULL, total BIGINT NOT NULL DEFAULT 0, created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  UNIQUE KEY uq_orders_idem (idem_key)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--//
CREATE TABLE spike_sub_orders (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  order_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL, seller_id INT NOT NULL,
  payment_mode VARCHAR(10) NOT NULL,
  shipping BIGINT NOT NULL DEFAULT 0, items_cash BIGINT NOT NULL, total BIGINT NOT NULL,
  pay_now BIGINT NOT NULL, balance BIGINT NOT NULL, paid BIGINT NOT NULL DEFAULT 0,
  commission_rate_bp INT NOT NULL, commission_source VARCHAR(20) NOT NULL,
  platform_version INT NOT NULL, recognized BOOLEAN NOT NULL DEFAULT 0,
  CONSTRAINT fk_sub_order FOREIGN KEY (order_id) REFERENCES spike_orders(id),
  CONSTRAINT fk_sub_seller FOREIGN KEY (seller_id) REFERENCES spike_sellers(id),
  CONSTRAINT chk_sub_mode CHECK (payment_mode IN ('full','deposit')),
  CONSTRAINT chk_sub_source CHECK (commission_source IN ('seller_override','platform_default')),
  CONSTRAINT chk_sub_split CHECK (pay_now + balance = total), CONSTRAINT chk_sub_paid CHECK (paid <= total)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--//
CREATE TABLE spike_order_items (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  sub_order_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  sku VARCHAR(100) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL, parent_bundle_sku VARCHAR(100) NULL, qty INT NOT NULL,
  gross BIGINT NOT NULL, seller_discount BIGINT NOT NULL, subsidy BIGINT NOT NULL,
  base BIGINT NOT NULL, commission BIGINT NOT NULL, seller_net BIGINT NOT NULL, cash_paid BIGINT NOT NULL,
  returned_qty INT NOT NULL DEFAULT 0,
  CONSTRAINT fk_item_sub FOREIGN KEY (sub_order_id) REFERENCES spike_sub_orders(id),
  CONSTRAINT chk_item_qty CHECK (qty > 0),
  CONSTRAINT chk_item_base CHECK (base = gross - seller_discount), CONSTRAINT chk_item_cash CHECK (cash_paid = base - subsidy),
  CONSTRAINT chk_item_net CHECK (seller_net = base - commission), CONSTRAINT chk_item_returned CHECK (returned_qty <= qty)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--//
-- بیعانه فقط برای فروشنده‌ای که فعال کرده؛ دفاع در پایگاه داده علاوه بر سرور
CREATE TRIGGER trg_sub_deposit BEFORE INSERT ON spike_sub_orders FOR EACH ROW
BEGIN
  DECLARE allowed BOOLEAN;
  DECLARE sealed BIGINT;
  SELECT deposit_enabled INTO allowed FROM spike_sellers WHERE id = NEW.seller_id;
  IF NEW.payment_mode = 'deposit' AND NOT COALESCE(allowed, 0) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'DEPOSIT_NOT_ALLOWED'; END IF;
  SELECT total INTO sealed FROM spike_orders WHERE id = NEW.order_id;
  IF sealed <> 0 THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'ORDER_SEALED'; END IF;
END;
--//
-- مبلغ زیرسفارش پس از ثبت قابل تغییر نیست؛ جمع آن با مبلغ مادر هنگام «مهر» سنجیده می‌شود (ORD-02)
CREATE TRIGGER trg_sub_total_frozen BEFORE UPDATE ON spike_sub_orders FOR EACH ROW
BEGIN
  IF NEW.total <> OLD.total OR NEW.order_id <> OLD.order_id THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'ORDER_SEALED'; END IF;
END;
--//
CREATE TRIGGER trg_orders_total_chk BEFORE UPDATE ON spike_orders FOR EACH ROW
BEGIN
  DECLARE s BIGINT;
  SELECT COALESCE(SUM(total), 0) INTO s FROM spike_sub_orders WHERE order_id = NEW.id;
  IF NEW.total <> s AND NOT (OLD.total = NEW.total) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'ORDER_TOTAL_MISMATCH'; END IF;
  IF OLD.total <> 0 AND NEW.total <> OLD.total THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'ORDER_TOTAL_MISMATCH'; END IF;
END;
--//
CREATE TABLE spike_reservations (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY, order_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  seller_id INT NOT NULL, sku VARCHAR(100) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL, qty INT NOT NULL,
  status VARCHAR(10) NOT NULL, expires_at DATETIME(6) NOT NULL,
  UNIQUE KEY uq_res (order_id, seller_id, sku),
  CONSTRAINT fk_res_order FOREIGN KEY (order_id) REFERENCES spike_orders(id),
  CONSTRAINT chk_res_qty CHECK (qty > 0), CONSTRAINT chk_res_status CHECK (status IN ('active','allocated','expired','consumed'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--//
CREATE TABLE spike_payments (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY, order_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  kind VARCHAR(10) CHARACTER SET ascii COLLATE ascii_bin NOT NULL, provider VARCHAR(50) NOT NULL, provider_ref VARCHAR(150) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
  amount BIGINT NOT NULL, status VARCHAR(10) NOT NULL, refunded BIGINT NOT NULL DEFAULT 0,
  pend_flag TINYINT GENERATED ALWAYS AS (IF(status IN ('pending','unknown'), 1, NULL)) STORED,
  UNIQUE KEY uq_pay_provider (provider, provider_ref),
  UNIQUE KEY one_pending_payment (order_id, kind, pend_flag),
  CONSTRAINT fk_pay_order FOREIGN KEY (order_id) REFERENCES spike_orders(id),
  CONSTRAINT chk_pay_kind CHECK (kind IN ('initial','balance')), CONSTRAINT chk_pay_amount CHECK (amount > 0),
  CONSTRAINT chk_pay_status CHECK (status IN ('pending','succeeded','failed','unknown','mismatch')),
  CONSTRAINT chk_pay_refund_cap CHECK (refunded <= amount)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--//
CREATE TABLE spike_payment_allocations (
  payment_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL, sub_order_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL, amount BIGINT NOT NULL,
  PRIMARY KEY (payment_id, sub_order_id),
  CONSTRAINT fk_alloc_pay FOREIGN KEY (payment_id) REFERENCES spike_payments(id), CONSTRAINT fk_alloc_sub FOREIGN KEY (sub_order_id) REFERENCES spike_sub_orders(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--//
CREATE TABLE spike_webhook_events (
  provider VARCHAR(50) NOT NULL, event_id VARCHAR(150) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL, received_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (provider, event_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--//
CREATE TABLE spike_recon_cases (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY, payment_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL, order_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  kind VARCHAR(50) NOT NULL, status VARCHAR(20) NOT NULL DEFAULT 'open', created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  UNIQUE KEY uq_recon (payment_id, kind)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--//
CREATE TABLE spike_returns (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY, order_item_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  qty INT NOT NULL, qc_passed BOOLEAN NOT NULL, created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  CONSTRAINT fk_ret_item FOREIGN KEY (order_item_id) REFERENCES spike_order_items(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--//
CREATE TABLE spike_ledger_journals (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY, jkey VARCHAR(200) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
  kind VARCHAR(50) NOT NULL, status VARCHAR(10) NOT NULL DEFAULT 'open', created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  UNIQUE KEY uq_journal_key (jkey), CONSTRAINT chk_journal_status CHECK (status IN ('open','posted'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--//
CREATE TABLE spike_ledger_lines (
  id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY, journal_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  account VARCHAR(100) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL, debit BIGINT NOT NULL DEFAULT 0, credit BIGINT NOT NULL DEFAULT 0,
  CONSTRAINT fk_line_journal FOREIGN KEY (journal_id) REFERENCES spike_ledger_journals(id),
  CONSTRAINT chk_line_debit CHECK (debit >= 0), CONSTRAINT chk_line_credit CHECK (credit >= 0), CONSTRAINT chk_line_one_side CHECK ((debit = 0) <> (credit = 0))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--//
-- خط فقط به سند باز اضافه می‌شود؛ بعد از پست قطعی است
CREATE TRIGGER trg_line_only_open BEFORE INSERT ON spike_ledger_lines FOR EACH ROW
BEGIN
  DECLARE st VARCHAR(10);
  SELECT status INTO st FROM spike_ledger_journals WHERE id = NEW.journal_id;
  IF st IS NULL OR st <> 'open' THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'LEDGER_IMMUTABLE'; END IF;
END;
--//
CREATE TRIGGER trg_line_no_update BEFORE UPDATE ON spike_ledger_lines FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'LEDGER_IMMUTABLE';
--//
CREATE TRIGGER trg_line_no_delete BEFORE DELETE ON spike_ledger_lines FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'LEDGER_IMMUTABLE';
--//
CREATE TRIGGER trg_journal_no_delete BEFORE DELETE ON spike_ledger_journals FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'LEDGER_IMMUTABLE';
--//
-- تنها تغییر مجاز سند: open → posted، و فقط اگر متوازن باشد (PG: constraint trigger deferred)
CREATE TRIGGER trg_journal_post BEFORE UPDATE ON spike_ledger_journals FOR EACH ROW
BEGIN
  DECLARE d BIGINT; DECLARE c BIGINT; DECLARE n INT;
  IF NOT (OLD.status = 'open' AND NEW.status = 'posted' AND NEW.jkey = OLD.jkey AND NEW.kind = OLD.kind AND NEW.id = OLD.id) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'LEDGER_IMMUTABLE';
  END IF;
  SELECT COALESCE(SUM(debit), 0), COALESCE(SUM(credit), 0), COUNT(*) INTO d, c, n FROM spike_ledger_lines WHERE journal_id = OLD.id;
  IF d <> c OR n < 2 THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'JOURNAL_UNBALANCED'; END IF;
END;
--//
CREATE TABLE spike_subscription_invoices (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY, seller_id INT NOT NULL, amount BIGINT NOT NULL, period_days INT NOT NULL,
  status VARCHAR(10) NOT NULL DEFAULT 'pending', paid_at DATETIME(6) NULL,
  CONSTRAINT fk_inv_seller FOREIGN KEY (seller_id) REFERENCES spike_sellers(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
