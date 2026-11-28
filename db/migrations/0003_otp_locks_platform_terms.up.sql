-- بستهٔ ۲ / اصلاحات: (۱) قفل‌های اتمی محدودیت OTP؛ (۲) قید فروشگاه پلتفرم با NULL‌ناپذیری صریح.
-- قفل‌ها: هر شماره و هر IP (هش‌شده) یک ردیف؛ SELECT … FOR UPDATE درخواست‌های هم‌زمان را پشت‌سرهم می‌کند (بین چند نمونهٔ API هم معتبر است).
CREATE TABLE iam_rate_locks (
  lock_key   CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--//
-- CHECK با نتیجهٔ UNKNOWN (ناشی از NULL) پذیرفته می‌شود؛ پس برای پلتفرم NOT NULL را صریح می‌گیریم.
ALTER TABLE sellers_sellers DROP CONSTRAINT chk_sellers_platform_terms;
--//
ALTER TABLE sellers_sellers ADD CONSTRAINT chk_sellers_platform_terms_v2 CHECK (
  kind <> 'platform' OR (commission_bp IS NOT NULL AND commission_bp = 0 AND subscription_state IS NOT NULL AND subscription_state = 'exempt'));
