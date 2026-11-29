-- بستهٔ ۴: پرداخت sandbox، بازپرداخت، دفتر مالی دوطرفهٔ فقط‌افزودنی و تسویه. مبالغ همه BIGINT ریال؛ هیچ وجه واقعی جابه‌جا نمی‌شود.
ALTER TABLE orders_orders
  ADD COLUMN installation_requested TINYINT(1) NOT NULL DEFAULT 0,
  ADD COLUMN paid_rial BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN refunded_rial BIGINT NOT NULL DEFAULT 0;
--//
ALTER TABLE orders_orders ADD CONSTRAINT chk_orders_orders_paid CHECK (paid_rial >= 0 AND refunded_rial >= 0 AND refunded_rial <= paid_rial AND paid_rial <= total_rial);
--//
ALTER TABLE orders_groups
  ADD COLUMN paid_rial BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN refunded_rial BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN commission_paid_rial BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN commission_refunded_rial BIGINT NOT NULL DEFAULT 0;
--//
ALTER TABLE orders_groups ADD CONSTRAINT chk_orders_groups_paid CHECK (paid_rial >= 0 AND paid_rial <= total_rial AND refunded_rial >= 0 AND refunded_rial <= paid_rial AND commission_paid_rial >= 0 AND commission_paid_rial <= commission_rial AND commission_refunded_rial >= 0 AND commission_refunded_rial <= commission_paid_rial);
--//
-- تلاش پرداخت. active=1 فقط برای حالت‌های در جریان ⇒ هر سفارش حداکثر یک پرداخت فعال (رقابت دو شروع پرداخت).
CREATE TABLE pay_payments (
  id              CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  order_id        CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  user_id         CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  kind            VARCHAR(10) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  amount_rial     BIGINT NOT NULL,
  status          VARCHAR(12) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'pending',
  active          TINYINT(1) NULL,
  adapter         VARCHAR(20) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  authority       VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  gateway_ref     VARCHAR(80) NULL,
  idempotency_key VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  late            TINYINT(1) NOT NULL DEFAULT 0,
  unapplied_rial  BIGINT NOT NULL DEFAULT 0,
  unapplied_ref   VARCHAR(80) NULL,
  unapplied_returned_at DATETIME(6) NULL,
  failure_code    VARCHAR(40) NULL,
  expires_at      DATETIME(6) NOT NULL,
  verified_at     DATETIME(6) NULL,
  created_at      DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  UNIQUE KEY uq_pay_payments_authority (authority),
  UNIQUE KEY uq_pay_payments_idem (user_id, idempotency_key),
  UNIQUE KEY uq_pay_payments_active (order_id, active),
  KEY ix_pay_payments_order (order_id),
  KEY ix_pay_payments_status (status, expires_at),
  CONSTRAINT fk_pay_payments_order FOREIGN KEY (order_id) REFERENCES orders_orders(id),
  CONSTRAINT chk_pay_payments_kind CHECK (kind IN ('deposit','full','remaining')),
  CONSTRAINT chk_pay_payments_status CHECK (status IN ('pending','succeeded','failed','unknown','expired','cancelled')),
  CONSTRAINT chk_pay_payments_amount CHECK (amount_rial > 0 AND unapplied_rial >= 0 AND unapplied_rial <= amount_rial)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--//
CREATE TABLE pay_allocations (
  payment_id  CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  group_id    CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  amount_rial BIGINT NOT NULL,
  PRIMARY KEY (payment_id, group_id),
  CONSTRAINT fk_pay_alloc_payment FOREIGN KEY (payment_id) REFERENCES pay_payments(id),
  CONSTRAINT fk_pay_alloc_group FOREIGN KEY (group_id) REFERENCES orders_groups(id),
  CONSTRAINT chk_pay_alloc_amount CHECK (amount_rial > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--//
-- درگاه آزمایشی: تصمیم کاربر روی صفحهٔ sandbox. فقط وقتی PAYMENT_ADAPTER=sandbox و محیط غیرتولید.
CREATE TABLE pay_sandbox_decisions (
  authority  VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  outcome    VARCHAR(10) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  decided_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  CONSTRAINT chk_pay_sandbox_outcome CHECK (outcome IN ('success','failed','timeout'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--//
CREATE TABLE pay_refunds (
  id              CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  order_id        CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  group_id        CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  kind            VARCHAR(20) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  amount_rial     BIGINT NOT NULL,
  commission_part BIGINT NOT NULL,
  seller_part     BIGINT NOT NULL,
  reason          VARCHAR(300) NOT NULL,
  idempotency_key VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  payment_id      CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  actor_id        CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  created_at      DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  UNIQUE KEY uq_pay_refunds_idem (order_id, idempotency_key),
  KEY ix_pay_refunds_group (group_id),
  CONSTRAINT fk_pay_refunds_order FOREIGN KEY (order_id) REFERENCES orders_orders(id),
  CONSTRAINT fk_pay_refunds_group FOREIGN KEY (group_id) REFERENCES orders_groups(id),
  CONSTRAINT chk_pay_refunds_kind CHECK (kind IN ('admin')),
  CONSTRAINT chk_pay_refunds_amount CHECK (amount_rial > 0 AND commission_part >= 0 AND seller_part >= 0 AND commission_part + seller_part = amount_rial)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--//
CREATE TABLE pay_refund_lines (
  refund_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  item_id   CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  qty       INT NOT NULL,
  restocked VARCHAR(10) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  PRIMARY KEY (refund_id, item_id),
  CONSTRAINT fk_pay_refund_lines_refund FOREIGN KEY (refund_id) REFERENCES pay_refunds(id),
  CONSTRAINT fk_pay_refund_lines_item FOREIGN KEY (item_id) REFERENCES orders_items(id),
  CONSTRAINT chk_pay_refund_lines CHECK (qty > 0 AND restocked IN ('released','returned','none'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--//
-- دفتر مالی دوطرفه، فقط‌افزودنی. هر تراکنش (fin_txns) مجموع بدهکار = مجموع بستانکار (در برنامه بررسی و در آزمون/گزارش مغایرت‌گیری می‌شود).
CREATE TABLE fin_txns (
  id         CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  seq        BIGINT NOT NULL AUTO_INCREMENT,
  kind       VARCHAR(20) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  ref_id     CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  memo       VARCHAR(200) NOT NULL DEFAULT '',
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  UNIQUE KEY uq_fin_txns_seq (seq),
  UNIQUE KEY uq_fin_txns_ref (kind, ref_id),
  CONSTRAINT chk_fin_txns_kind CHECK (kind IN ('payment','refund','payout','unapplied_return'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--//
CREATE TABLE fin_lines (
  txn_id    CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  line_no   INT NOT NULL,
  account   VARCHAR(24) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  seller_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  group_id  CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  debit     BIGINT NOT NULL DEFAULT 0,
  credit    BIGINT NOT NULL DEFAULT 0,
  PRIMARY KEY (txn_id, line_no),
  KEY ix_fin_lines_acct (account, seller_id),
  KEY ix_fin_lines_group (group_id),
  CONSTRAINT fk_fin_lines_txn FOREIGN KEY (txn_id) REFERENCES fin_txns(id),
  CONSTRAINT chk_fin_lines_account CHECK (account IN ('gateway_funds','seller_payable','platform_commission','unapplied_funds')),
  CONSTRAINT chk_fin_lines_amount CHECK ((debit > 0 AND credit = 0) OR (credit > 0 AND debit = 0)),
  CONSTRAINT chk_fin_lines_seller CHECK ((account = 'seller_payable') = (seller_id IS NOT NULL))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--//
CREATE TRIGGER trg_fin_txns_no_update BEFORE UPDATE ON fin_txns FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'دفتر مالی فقط‌افزودنی است';
--//
CREATE TRIGGER trg_fin_txns_no_delete BEFORE DELETE ON fin_txns FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'دفتر مالی فقط‌افزودنی است';
--//
CREATE TRIGGER trg_fin_lines_no_update BEFORE UPDATE ON fin_lines FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'دفتر مالی فقط‌افزودنی است';
--//
CREATE TRIGGER trg_fin_lines_no_delete BEFORE DELETE ON fin_lines FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'دفتر مالی فقط‌افزودنی است';
--//
CREATE TABLE fin_settlements (
  id              CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  seller_id       CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  status          VARCHAR(10) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'requested',
  amount_rial     BIGINT NOT NULL,
  idempotency_key VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  requested_by    CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  reviewed_by     CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  reviewed_at     DATETIME(6) NULL,
  reject_reason   VARCHAR(300) NULL,
  payout_ref      VARCHAR(80) NULL,
  paid_at         DATETIME(6) NULL,
  created_at      DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  UNIQUE KEY uq_fin_settlements_idem (seller_id, idempotency_key),
  KEY ix_fin_settlements_status (status, created_at),
  CONSTRAINT fk_fin_settlements_seller FOREIGN KEY (seller_id) REFERENCES sellers_sellers(id),
  CONSTRAINT chk_fin_settlements_status CHECK (status IN ('requested','approved','rejected','paid')),
  CONSTRAINT chk_fin_settlements_amount CHECK (amount_rial > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--//
-- active=1 تا وقتی تسویه رد نشده؛ یکتایی (group_id, active) مانع قرار گرفتن یک مرسوله در دو تسویهٔ فعال است.
CREATE TABLE fin_settlement_items (
  settlement_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  group_id      CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  amount_rial   BIGINT NOT NULL,
  active        TINYINT(1) NULL,
  PRIMARY KEY (settlement_id, group_id),
  UNIQUE KEY uq_fin_settlement_items_active (group_id, active),
  CONSTRAINT fk_fin_si_settlement FOREIGN KEY (settlement_id) REFERENCES fin_settlements(id),
  CONSTRAINT fk_fin_si_group FOREIGN KEY (group_id) REFERENCES orders_groups(id),
  CONSTRAINT chk_fin_si_amount CHECK (amount_rial > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
