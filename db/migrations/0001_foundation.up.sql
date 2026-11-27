-- بسته ۰ (بازنویسی برای MariaDB/MySQL، ADR-015): پایه.
-- MySQL/MariaDB «schema» جدا ندارد؛ مرز ماژول‌ها با پیشوند نام جدول نشان داده می‌شود:
--   config_ iam_ sellers_ catalog_ inventory_ orders_ payments_ finance_ content_ seo_ ops_
-- جدول‌های دامنه (کاتالوگ، سفارش، ...) در بسته‌های بعدی با مهاجرت‌های خودشان و همین پیشوندها اضافه می‌شوند.
-- جداکنندهٔ دستورها: خط `--//` (migrate.ts). قراردادها: ENGINE=InnoDB، utf8mb4، پول BIGINT ریال، زمان DATETIME(6) به UTC.

-- ───────── تنظیمات قابل پیکربندی ─────────
-- مقدارهای تعیین‌نشده (نام برند، نرخ کمیسیون، مبلغ اشتراک، شرایط بیعانه ...) «تعریف» دارند و «مقدار» ندارند.
-- مقدار نمونه باید state='sample' باشد و هرگز تنظیم واقعی انتشار حساب نشود.
CREATE TABLE config_setting_definitions (
  setting_key          VARCHAR(100) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  module               VARCHAR(50)  NOT NULL,
  description_fa       VARCHAR(500) NOT NULL,
  value_type           VARCHAR(10)  NOT NULL,
  required_for_launch  BOOLEAN      NOT NULL DEFAULT 1,
  CONSTRAINT chk_setting_def_type CHECK (value_type IN ('text','int','bool','json','rial','bp'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--//
CREATE TABLE config_setting_values (
  id             CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  seq            BIGINT NOT NULL AUTO_INCREMENT,
  setting_key    VARCHAR(100) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  scope_type     VARCHAR(10)  NOT NULL DEFAULT 'platform',
  scope_id       CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  value          JSON NOT NULL,
  state          VARCHAR(10)  NOT NULL,
  effective_from DATETIME(6)  NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  set_by         VARCHAR(100) NOT NULL,
  reason         VARCHAR(500) NULL,
  created_at     DATETIME(6)  NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  UNIQUE KEY uq_setting_values_seq (seq),
  KEY ix_setting_values_lookup (setting_key, scope_type, scope_id, effective_from),
  CONSTRAINT fk_setting_values_def FOREIGN KEY (setting_key) REFERENCES config_setting_definitions(setting_key),
  CONSTRAINT chk_setting_values_scope_type CHECK (scope_type IN ('platform','seller')),
  CONSTRAINT chk_setting_values_state CHECK (state IN ('sample','confirmed')),
  CONSTRAINT chk_setting_values_scope CHECK ((scope_type = 'platform' AND scope_id IS NULL) OR (scope_type = 'seller' AND scope_id IS NOT NULL))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--//
-- نسخه‌دار و بدون ویرایش: تغییر = ردیف جدید (FIN-01، SEL-11).
CREATE TRIGGER trg_setting_values_no_update BEFORE UPDATE ON config_setting_values FOR EACH ROW
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'جدول config_setting_values فقط‌افزودنی است؛ ویرایش/حذف مجاز نیست';
--//
CREATE TRIGGER trg_setting_values_no_delete BEFORE DELETE ON config_setting_values FOR EACH ROW
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'جدول config_setting_values فقط‌افزودنی است؛ ویرایش/حذف مجاز نیست';
--//
-- مقدار مؤثر فعلی هر (کلید، دامنه): آخرین ردیف با effective_from ≤ اکنون. (به‌جای تابع جدولی PostgreSQL، یک view)
CREATE VIEW config_effective_values AS
  SELECT setting_key, scope_type, scope_id, value, state, effective_from FROM (
    SELECT v.*, ROW_NUMBER() OVER (PARTITION BY v.setting_key, v.scope_type, v.scope_id ORDER BY v.effective_from DESC, v.seq DESC) AS rn
    FROM config_setting_values v WHERE v.effective_from <= CURRENT_TIMESTAMP(6)
  ) ranked WHERE rn = 1;
--//
-- آمادگی انتشار: هر تنظیم لازم یا مقدار ندارد (missing) یا نمونه است (sample).
CREATE VIEW config_launch_blockers AS
  SELECT d.setting_key AS setting_key, CASE WHEN e.state IS NULL THEN 'missing' ELSE 'sample' END AS problem
  FROM config_setting_definitions d
  LEFT JOIN config_effective_values e ON e.setting_key = d.setting_key AND e.scope_type = 'platform'
  WHERE d.required_for_launch = 1 AND (e.state IS NULL OR e.state <> 'confirmed');
--//
INSERT INTO config_setting_definitions(setting_key, module, description_fa, value_type) VALUES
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
--//
-- منطقه زمانی مصوب پیش‌فرض طراحی (قابل تغییر): ایران. زمان‌ها در پایگاه داده همیشه UTC ذخیره می‌شوند.
INSERT INTO config_setting_values(id, setting_key, value, state, set_by, reason)
VALUES (UUID(), 'platform.timezone', '"Asia/Tehran"', 'confirmed', 'migration:0001', 'فرض طراحی سند §۲۳: بازار ایران');
--//
-- ───────── لاگ تغییرات (SEC-09 — پایه) ─────────
CREATE TABLE ops_audit_log (
  id          BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  occurred_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  actor_type  VARCHAR(20) NOT NULL,
  actor_id    VARCHAR(100) NULL,
  action      VARCHAR(100) NOT NULL,
  entity      VARCHAR(100) NOT NULL,
  entity_id   VARCHAR(100) NULL,
  before_json JSON NULL,
  after_json  JSON NULL,
  reason      VARCHAR(500) NULL,
  request_id  VARCHAR(100) NULL,
  KEY ix_audit_entity (entity, entity_id, occurred_at),
  CONSTRAINT chk_audit_actor CHECK (actor_type IN ('user','seller_staff','system','migration'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--//
CREATE TRIGGER trg_audit_no_update BEFORE UPDATE ON ops_audit_log FOR EACH ROW
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'جدول ops_audit_log فقط‌افزودنی است؛ ویرایش/حذف مجاز نیست';
--//
CREATE TRIGGER trg_audit_no_delete BEFORE DELETE ON ops_audit_log FOR EACH ROW
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'جدول ops_audit_log فقط‌افزودنی است؛ ویرایش/حذف مجاز نیست';
