-- بسته ۲ — مرحلهٔ ۱: هویت و دسترسی (iam_) + فروشندگان (sellers_) + نشانی مشتری (customers_).
-- قرارداد: ENGINE=InnoDB، utf8mb4، زمان DATETIME(6) به UTC، شناسه CHAR(36) سمت برنامه (UUID).
-- نقش‌ها: admin و customer در iam_user_roles؛ «فروشنده» نقش سراسری نیست و فقط با عضویت در sellers_members به‌دست می‌آید.

CREATE TABLE iam_users (
  id            CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  mobile        CHAR(11) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  display_name  VARCHAR(100) NOT NULL,
  status        VARCHAR(10) NOT NULL DEFAULT 'active',
  created_at    DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  last_login_at DATETIME(6) NULL,
  UNIQUE KEY uq_iam_users_mobile (mobile),
  CONSTRAINT chk_iam_users_mobile CHECK (mobile REGEXP '^09[0-9]{9}$'),
  CONSTRAINT chk_iam_users_status CHECK (status IN ('active','blocked'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--//
CREATE TABLE iam_user_roles (
  user_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  role    VARCHAR(20) NOT NULL,
  granted_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (user_id, role),
  CONSTRAINT fk_iam_user_roles_user FOREIGN KEY (user_id) REFERENCES iam_users(id),
  CONSTRAINT chk_iam_user_roles_role CHECK (role IN ('admin','customer'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--//
-- نشست: فقط هش HMAC توکن ذخیره می‌شود؛ کوکی ساده در پایگاه داده نیست.
CREATE TABLE iam_sessions (
  id           CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  token_hash   CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  user_id      CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  created_at   DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  last_seen_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  expires_at   DATETIME(6) NOT NULL,
  revoked_at   DATETIME(6) NULL,
  ip_hash      CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL,
  user_agent   VARCHAR(200) NULL,
  UNIQUE KEY uq_iam_sessions_token (token_hash),
  KEY ix_iam_sessions_user (user_id, revoked_at),
  CONSTRAINT fk_iam_sessions_user FOREIGN KEY (user_id) REFERENCES iam_users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--//
-- کد یک‌بارمصرف: فقط هش ذخیره می‌شود؛ تعداد تلاش و انقضا در خود ردیف.
CREATE TABLE iam_otp_challenges (
  id          CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  mobile      CHAR(11) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  code_hash   CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  attempts    INT NOT NULL DEFAULT 0,
  created_at  DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  expires_at  DATETIME(6) NOT NULL,
  consumed_at DATETIME(6) NULL,
  ip_hash     CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL,
  KEY ix_iam_otp_mobile (mobile, created_at),
  KEY ix_iam_otp_ip (ip_hash, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--//
-- فروشندگان. commission_bp: NULL = «استفاده از پیش‌فرض پلتفرم»؛ ۰ = «کمیسیون صفر اختصاصی» (دو حالت متفاوت).
-- deposit_bp: NULL = درصد پیش‌فرض بیعانه؛ deposit_enabled کلید مستقل فعال‌سازی بیعانه برای این فروشنده است.
CREATE TABLE sellers_sellers (
  id                 CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  slug               VARCHAR(60) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  name               VARCHAR(150) NOT NULL,
  city               VARCHAR(60) NOT NULL,
  kind               VARCHAR(12) NOT NULL DEFAULT 'third_party',
  status             VARCHAR(10) NOT NULL DEFAULT 'active',
  commission_bp      INT NULL,
  deposit_enabled    BOOLEAN NOT NULL DEFAULT 0,
  deposit_bp         INT NULL,
  subscription_state VARCHAR(10) NOT NULL DEFAULT 'none',
  shipping_rial      BIGINT NOT NULL DEFAULT 0,
  created_at         DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  only_platform      TINYINT AS (CASE WHEN kind = 'platform' THEN 1 ELSE NULL END) STORED,
  UNIQUE KEY uq_sellers_slug (slug),
  UNIQUE KEY uq_sellers_one_platform (only_platform),
  CONSTRAINT chk_sellers_kind CHECK (kind IN ('platform','third_party')),
  CONSTRAINT chk_sellers_status CHECK (status IN ('active','suspended')),
  CONSTRAINT chk_sellers_commission CHECK (commission_bp IS NULL OR commission_bp BETWEEN 0 AND 10000),
  CONSTRAINT chk_sellers_deposit_bp CHECK (deposit_bp IS NULL OR deposit_bp BETWEEN 1 AND 10000),
  CONSTRAINT chk_sellers_subscription CHECK (subscription_state IN ('none','active','expired','exempt')),
  CONSTRAINT chk_sellers_shipping CHECK (shipping_rial >= 0),
  -- فروشگاه خودمان: بدون کمیسیون، بدون اشتراک، بدون بیعانهٔ جداگانه (قاعده در پایگاه داده نیز اعمال می‌شود)
  CONSTRAINT chk_sellers_platform_terms CHECK (kind <> 'platform' OR (commission_bp = 0 AND subscription_state = 'exempt'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--//
CREATE TABLE sellers_members (
  seller_id   CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  user_id     CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  member_role VARCHAR(10) NOT NULL DEFAULT 'owner',
  created_at  DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (seller_id, user_id),
  KEY ix_sellers_members_user (user_id),
  CONSTRAINT fk_sellers_members_seller FOREIGN KEY (seller_id) REFERENCES sellers_sellers(id),
  CONSTRAINT fk_sellers_members_user FOREIGN KEY (user_id) REFERENCES iam_users(id),
  CONSTRAINT chk_sellers_members_role CHECK (member_role IN ('owner','staff'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--//
-- نشانی مشتری: مالک = کاربر؛ هر پرس‌وجو با user_id نشست فیلتر می‌شود.
CREATE TABLE customers_addresses (
  id          CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  user_id     CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  label       VARCHAR(60) NOT NULL,
  recipient   VARCHAR(100) NOT NULL,
  mobile      CHAR(11) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  city        VARCHAR(60) NOT NULL,
  address     VARCHAR(400) NOT NULL,
  postal_code CHAR(10) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  created_at  DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  KEY ix_customers_addresses_user (user_id),
  CONSTRAINT fk_customers_addresses_user FOREIGN KEY (user_id) REFERENCES iam_users(id),
  CONSTRAINT chk_customers_addresses_mobile CHECK (mobile REGEXP '^09[0-9]{9}$'),
  CONSTRAINT chk_customers_addresses_postal CHECK (postal_code REGEXP '^[0-9]{10}$')
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--//
-- تعریف تنظیم: درصد پیش‌فرض بیعانه جدا از «شرایط» کلی بیعانه (کمیسیون پیش‌فرض از قبل در 0001 تعریف شده).
INSERT INTO config_setting_definitions(setting_key, module, description_fa, value_type) VALUES
  ('payments.deposit.default_bp', 'payments', 'درصد پیش‌فرض بیعانه (نقطه مبنا) برای فروشندگانی که بیعانه را فعال کرده‌اند و نرخ اختصاصی ندارند', 'bp');
