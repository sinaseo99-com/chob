-- نمونه فنی بسته ۰ (ارزیابی موتور/هسته): جدا از طرح‌واره‌های محصول. فقط برای اثبات سناریوهای دشوار.
-- این جدول‌ها «طرح نهایی» نیستند؛ طرح نهایی در بسته‌های ۳ تا ۵ با مهاجرت‌های اصلی ساخته می‌شود.
DROP SCHEMA IF EXISTS spike CASCADE;
CREATE SCHEMA spike;
SET search_path = spike;

CREATE TABLE sellers (
  id int PRIMARY KEY, name text NOT NULL,
  deposit_enabled boolean NOT NULL DEFAULT false,
  commission_override_bp int CHECK (commission_override_bp BETWEEN 0 AND 10000),  -- NULL = بدون نرخ اختصاصی؛ 0 = نرخ صفر صریح
  sub_valid_until date
);
CREATE TABLE platform (
  id int PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  commission_default_bp int NOT NULL, deposit_bp int NOT NULL, version int NOT NULL DEFAULT 1
);

CREATE TABLE stock (
  seller_id int NOT NULL REFERENCES sellers, sku text NOT NULL,
  sellable int NOT NULL CHECK (sellable >= 0),
  reserved int NOT NULL DEFAULT 0 CHECK (reserved >= 0),
  PRIMARY KEY (seller_id, sku),
  CONSTRAINT never_oversold CHECK (reserved <= sellable)   -- آخرین خط دفاع در پایگاه داده
);
CREATE TABLE bundle_components (
  seller_id int NOT NULL, bundle_sku text NOT NULL, component_sku text NOT NULL,
  qty int NOT NULL CHECK (qty > 0), list_price bigint NOT NULL CHECK (list_price > 0),
  PRIMARY KEY (seller_id, bundle_sku, component_sku)
);

CREATE TABLE orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), idem_key text NOT NULL UNIQUE,
  customer_id text NOT NULL, status text NOT NULL, total bigint NOT NULL DEFAULT 0, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE sub_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), order_id uuid NOT NULL REFERENCES orders, seller_id int NOT NULL REFERENCES sellers,
  payment_mode text NOT NULL CHECK (payment_mode IN ('full','deposit')),
  shipping bigint NOT NULL DEFAULT 0, items_cash bigint NOT NULL, total bigint NOT NULL,
  pay_now bigint NOT NULL, balance bigint NOT NULL, paid bigint NOT NULL DEFAULT 0,
  commission_rate_bp int NOT NULL, commission_source text NOT NULL CHECK (commission_source IN ('seller_override','platform_default')),
  platform_version int NOT NULL, recognized boolean NOT NULL DEFAULT false,
  CHECK (pay_now + balance = total), CHECK (paid <= total)
);
CREATE TABLE order_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), sub_order_id uuid NOT NULL REFERENCES sub_orders,
  sku text NOT NULL, parent_bundle_sku text, qty int NOT NULL CHECK (qty > 0),
  gross bigint NOT NULL, seller_discount bigint NOT NULL, subsidy bigint NOT NULL,
  base bigint NOT NULL, commission bigint NOT NULL, seller_net bigint NOT NULL, cash_paid bigint NOT NULL,
  returned_qty int NOT NULL DEFAULT 0,
  CHECK (base = gross - seller_discount), CHECK (cash_paid = base - subsidy), CHECK (seller_net = base - commission),
  CHECK (returned_qty <= qty)
);
-- بیعانه فقط برای فروشنده‌ای که فعال کرده؛ دفاع در پایگاه داده علاوه بر سرور
CREATE FUNCTION chk_deposit_allowed() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.payment_mode = 'deposit' AND NOT (SELECT deposit_enabled FROM spike.sellers WHERE id = NEW.seller_id) THEN
    RAISE EXCEPTION 'DEPOSIT_NOT_ALLOWED' USING ERRCODE = 'check_violation'; END IF; RETURN NEW; END $$;
CREATE TRIGGER sub_orders_deposit BEFORE INSERT ON sub_orders FOR EACH ROW EXECUTE FUNCTION chk_deposit_allowed();
-- جمع زیرسفارش‌ها = مبلغ سفارش مادر (ORD-02)، هنگام commit
CREATE FUNCTION chk_order_total() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE oid uuid; t bigint; s bigint;
BEGIN
  IF TG_TABLE_NAME = 'orders' THEN oid := NEW.id; ELSE oid := NEW.order_id; END IF;
  SELECT total INTO t FROM spike.orders WHERE id = oid;
  SELECT COALESCE(sum(total),0) INTO s FROM spike.sub_orders WHERE order_id = oid;
  IF t IS NOT NULL AND t <> s THEN RAISE EXCEPTION 'ORDER_TOTAL_MISMATCH % <> %', t, s USING ERRCODE = 'check_violation'; END IF; RETURN NULL; END $$;
CREATE CONSTRAINT TRIGGER orders_total_chk AFTER INSERT OR UPDATE ON orders DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION chk_order_total();
CREATE CONSTRAINT TRIGGER sub_orders_total_chk AFTER INSERT OR UPDATE ON sub_orders DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION chk_order_total();

CREATE TABLE reservations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), order_id uuid NOT NULL REFERENCES orders,
  seller_id int NOT NULL, sku text NOT NULL, qty int NOT NULL CHECK (qty > 0),
  status text NOT NULL CHECK (status IN ('active','allocated','expired','consumed')), expires_at timestamptz NOT NULL,
  UNIQUE (order_id, seller_id, sku)
);
CREATE TABLE payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), order_id uuid NOT NULL REFERENCES orders,
  kind text NOT NULL CHECK (kind IN ('initial','balance')), provider text NOT NULL, provider_ref text NOT NULL,
  amount bigint NOT NULL CHECK (amount > 0),
  status text NOT NULL CHECK (status IN ('pending','succeeded','failed','unknown','mismatch')),
  refunded bigint NOT NULL DEFAULT 0, UNIQUE (provider, provider_ref),
  CONSTRAINT refund_cap CHECK (refunded <= amount)
);
CREATE UNIQUE INDEX one_pending_payment ON payments (order_id, kind) WHERE status IN ('pending','unknown');
CREATE TABLE payment_allocations (payment_id uuid NOT NULL REFERENCES payments, sub_order_id uuid NOT NULL REFERENCES sub_orders, amount bigint NOT NULL, PRIMARY KEY (payment_id, sub_order_id));
CREATE TABLE webhook_events (provider text NOT NULL, event_id text NOT NULL, received_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (provider, event_id));
CREATE TABLE recon_cases (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), payment_id uuid, order_id uuid, kind text NOT NULL, status text NOT NULL DEFAULT 'open', created_at timestamptz NOT NULL DEFAULT now(), UNIQUE (payment_id, kind));
CREATE TABLE returns (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), order_item_id uuid NOT NULL REFERENCES order_items, qty int NOT NULL, qc_passed boolean NOT NULL, created_at timestamptz NOT NULL DEFAULT now());

CREATE TABLE ledger_journals (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), key text NOT NULL UNIQUE, kind text NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE ledger_lines (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, journal_id uuid NOT NULL REFERENCES ledger_journals, account text NOT NULL,
  debit bigint NOT NULL DEFAULT 0 CHECK (debit >= 0), credit bigint NOT NULL DEFAULT 0 CHECK (credit >= 0), CHECK ((debit = 0) <> (credit = 0))
);
CREATE FUNCTION ledger_balanced() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE d bigint; c bigint; n int;
BEGIN
  SELECT COALESCE(sum(debit),0), COALESCE(sum(credit),0), count(*) INTO d, c, n FROM spike.ledger_lines WHERE journal_id = NEW.journal_id;
  IF d <> c OR n < 2 THEN RAISE EXCEPTION 'JOURNAL_UNBALANCED debit=% credit=%', d, c USING ERRCODE = 'check_violation'; END IF; RETURN NULL; END $$;
CREATE CONSTRAINT TRIGGER ledger_balanced_chk AFTER INSERT ON ledger_lines DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION ledger_balanced();
CREATE FUNCTION ledger_immutable() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'LEDGER_IMMUTABLE' USING ERRCODE = 'restrict_violation'; END $$;
CREATE TRIGGER lines_immutable BEFORE UPDATE OR DELETE ON ledger_lines FOR EACH ROW EXECUTE FUNCTION ledger_immutable();
CREATE TRIGGER journals_immutable BEFORE UPDATE OR DELETE ON ledger_journals FOR EACH ROW EXECUTE FUNCTION ledger_immutable();

CREATE TABLE subscription_invoices (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), seller_id int NOT NULL REFERENCES sellers, amount bigint NOT NULL, period_days int NOT NULL, status text NOT NULL DEFAULT 'pending', paid_at timestamptz);

RESET search_path;
