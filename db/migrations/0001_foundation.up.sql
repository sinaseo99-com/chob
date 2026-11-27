-- بسته ۰: پایه. طرح‌واره‌ها مرز ماژول‌ها را در پایگاه داده نشان می‌دهند (docs/ARCHITECTURE.md).
-- جدول‌های دامنه (کاتالوگ، سفارش، ...) در بسته‌های بعدی و با مهاجرت‌های خودشان اضافه می‌شوند.

CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE EXTENSION IF NOT EXISTS unaccent;
CREATE EXTENSION IF NOT EXISTS btree_gist;

CREATE SCHEMA shared;     -- انواع و توابع مشترک
CREATE SCHEMA config;     -- تنظیمات قابل پیکربندی (برند، نرخ‌ها، اشتراک، بیعانه)
CREATE SCHEMA iam;        -- کاربر، نقش، دسترسی
CREATE SCHEMA sellers;    -- فروشنده، مدارک، کارمند، پوشش
CREATE SCHEMA catalog;    -- دسته، ویژگی، محصول، تنوع، ست، رسانه
CREATE SCHEMA inventory;  -- انبار، گردش، رزرو، ظرفیت ساخت
CREATE SCHEMA orders;     -- سبد، سفارش مادر/زیرسفارش، پیشنهاد ساخت، مرسوله، مرجوعی
CREATE SCHEMA payments;   -- پرداخت، وب‌هوک، استرداد
CREATE SCHEMA finance;    -- دفتر مالی، کمیسیون، اشتراک، تسویه
CREATE SCHEMA content;    -- صفحه‌ساز، بلاگ، منو، فرم
CREATE SCHEMA seo;        -- الگوهای متا، تغییرمسیر، sitemap
CREATE SCHEMA ops;        -- لاگ تغییرات، صف، رویدادهای خروجی

-- پول: ریال صحیح (PAY-01). تومان فقط در نمایش.
CREATE DOMAIN shared.rial AS bigint;

-- ───────── تنظیمات قابل پیکربندی ─────────
-- مقدارهای تعیین‌نشده (نام برند، نرخ کمیسیون، مبلغ اشتراک، شرایط بیعانه ...) «تعریف» دارند و «مقدار» ندارند.
-- مقدار نمونه باید state='sample' باشد و هرگز تنظیم واقعی انتشار حساب نشود.
CREATE TABLE config.setting_definitions (
  key                  text PRIMARY KEY,
  module               text NOT NULL,
  description_fa       text NOT NULL,
  value_type           text NOT NULL CHECK (value_type IN ('text','int','bool','json','rial','bp')),
  required_for_launch  boolean NOT NULL DEFAULT true
);

CREATE TABLE config.setting_values (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  key            text NOT NULL REFERENCES config.setting_definitions(key),
  scope_type     text NOT NULL DEFAULT 'platform' CHECK (scope_type IN ('platform','seller')),
  scope_id       uuid,
  value          jsonb NOT NULL,
  state          text NOT NULL CHECK (state IN ('sample','confirmed')),
  effective_from timestamptz NOT NULL DEFAULT now(),
  set_by         text NOT NULL,
  reason         text,
  created_at     timestamptz NOT NULL DEFAULT now(),
  CHECK ((scope_type = 'platform' AND scope_id IS NULL) OR (scope_type = 'seller' AND scope_id IS NOT NULL))
);
CREATE INDEX ON config.setting_values (key, scope_type, scope_id, effective_from DESC);

-- نسخه‌دار و بدون ویرایش: تغییر = ردیف جدید (FIN-01، SEL-11).
CREATE FUNCTION shared.forbid_update_delete() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'جدول % فقط‌افزودنی است؛ ویرایش/حذف مجاز نیست', TG_TABLE_SCHEMA || '.' || TG_TABLE_NAME USING ERRCODE = 'restrict_violation'; END $$;
CREATE TRIGGER setting_values_append_only BEFORE UPDATE OR DELETE ON config.setting_values
  FOR EACH ROW EXECUTE FUNCTION shared.forbid_update_delete();

-- مقدار مؤثر فعلی یک تنظیم (آخرین مقدار با effective_from ≤ اکنون)
CREATE FUNCTION config.effective_value(p_key text, p_scope_type text DEFAULT 'platform', p_scope_id uuid DEFAULT NULL)
RETURNS TABLE(value jsonb, state text) LANGUAGE sql STABLE AS $$
  SELECT v.value, v.state FROM config.setting_values v
  WHERE v.key = p_key AND v.scope_type = p_scope_type AND v.scope_id IS NOT DISTINCT FROM p_scope_id AND v.effective_from <= now()
  ORDER BY v.effective_from DESC, v.created_at DESC LIMIT 1 $$;

-- آمادگی انتشار: هر تنظیم لازم یا مقدار ندارد (missing) یا نمونه است (sample).
CREATE FUNCTION config.launch_blockers() RETURNS TABLE(key text, problem text) LANGUAGE sql STABLE AS $$
  SELECT d.key, CASE WHEN e.state IS NULL THEN 'missing' ELSE 'sample' END
  FROM config.setting_definitions d
  LEFT JOIN LATERAL config.effective_value(d.key) e ON true
  WHERE d.required_for_launch AND (e.state IS NULL OR e.state <> 'confirmed')
  ORDER BY d.key $$;

INSERT INTO config.setting_definitions(key, module, description_fa, value_type) VALUES
  ('brand.name',                       'brand',    'نام نهایی برند',                                   'text'),
  ('brand.domain',                     'brand',    'دامنه نهایی',                                       'text'),
  ('brand.logo_asset',                 'brand',    'شناسه دارایی لوگو',                                 'text'),
  ('brand.palette',                    'brand',    'پالت رنگ نهایی (توکن‌ها)',                          'json'),
  ('revenue.commission.default_bp',    'finance',  'نرخ پیش‌فرض عمومی کمیسیون (نقطه مبنا)',             'bp'),
  ('revenue.subscription.plans',       'finance',  'پلن‌های اشتراک فروشندگان: مبلغ، دوره، امکانات',     'json'),
  ('payments.deposit.terms',           'payments', 'شرایط عددی بیعانه (درصد یا مبلغ، حداقل/حداکثر)',    'json'),
  ('payments.deposit.balance_due',     'payments', 'قاعده سررسید مانده',                                'json'),
  ('policy.returns.versions',          'orders',   'متن نسخه‌دار سیاست‌های مرجوعی/ضمانت (نیازمند تأیید حقوقی)', 'json'),
  ('platform.timezone',                'shared',   'منطقه زمانی مصوب گزارش‌ها',                         'text');
-- منطقه زمانی مصوب پیش‌فرض طراحی (قابل تغییر): ایران
INSERT INTO config.setting_values(key, value, state, set_by, reason)
VALUES ('platform.timezone', '"Asia/Tehran"', 'confirmed', 'migration:0001', 'فرض طراحی سند §۲۳: بازار ایران');

-- ───────── لاگ تغییرات (SEC-09 — پایه) ─────────
CREATE TABLE ops.audit_log (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  actor_type  text NOT NULL CHECK (actor_type IN ('user','seller_staff','system','migration')),
  actor_id    text,
  action      text NOT NULL,
  entity      text NOT NULL,
  entity_id   text,
  before      jsonb,
  after       jsonb,
  reason      text,
  request_id  text
);
CREATE INDEX ON ops.audit_log (entity, entity_id, occurred_at DESC);
CREATE TRIGGER audit_log_append_only BEFORE UPDATE OR DELETE ON ops.audit_log
  FOR EACH ROW EXECUTE FUNCTION shared.forbid_update_delete();
