-- نسخه‌های تنظیمات: پیشنهاد، تأییدِ جاری و تأییدِ زمان‌بندی‌شده مستقل‌اند و هیچ‌کدام دیگری را حذف نمی‌کند.
-- app_settings فقط «سرِ» نسخه‌هاست (شمارندهٔ نسخه برای همروندی خوش‌بینانه)؛ مقدار مؤثر از این جدول خوانده می‌شود.
-- effective_from همیشه UTC است.
CREATE TABLE app_setting_versions (
  skey        VARCHAR(60) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  version     INT NOT NULL,
  svalue      VARCHAR(500) NOT NULL,
  status      VARCHAR(10) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  effective_from DATETIME(6) NULL,
  created_by  CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  created_at  DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (skey, version),
  KEY idx_setting_versions_eff (skey, status, effective_from),
  CONSTRAINT chk_setting_versions_status CHECK (status IN ('proposed','confirmed'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--//
INSERT INTO app_setting_versions(skey, version, svalue, status, effective_from, created_by, created_at)
SELECT skey, version, svalue, status, effective_from, updated_by, updated_at FROM app_settings;
