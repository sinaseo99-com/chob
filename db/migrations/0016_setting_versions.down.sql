-- بازگردانی: مقدار «سر» را با آخرین نسخهٔ تأییدشدهٔ مؤثر (یا آخرین نسخه) هم‌تراز می‌کند و جدول نسخه‌ها را حذف می‌کند.
UPDATE app_settings a JOIN app_setting_versions v ON v.skey = a.skey AND v.version = (
  SELECT MAX(v2.version) FROM app_setting_versions v2 WHERE v2.skey = a.skey AND v2.status = 'confirmed' AND (v2.effective_from IS NULL OR v2.effective_from <= UTC_TIMESTAMP(6))
) SET a.svalue = v.svalue, a.status = 'confirmed', a.effective_from = v.effective_from;
--//
DROP TABLE app_setting_versions;
