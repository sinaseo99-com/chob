-- همهٔ دستورها idempotent هستند (DDL تراکنشی نیست).
DELETE FROM config_setting_definitions WHERE setting_key = 'payments.deposit.default_bp' AND NOT EXISTS (SELECT 1 FROM config_setting_values v WHERE v.setting_key = 'payments.deposit.default_bp');
--//
DROP TABLE IF EXISTS customers_addresses;
--//
DROP TABLE IF EXISTS sellers_members;
--//
DROP TABLE IF EXISTS sellers_sellers;
--//
DROP TABLE IF EXISTS iam_otp_challenges;
--//
DROP TABLE IF EXISTS iam_sessions;
--//
DROP TABLE IF EXISTS iam_user_roles;
--//
DROP TABLE IF EXISTS iam_users;
