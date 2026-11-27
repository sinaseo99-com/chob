-- همهٔ دستورها idempotent هستند تا پس از مهاجرت ناتمام هم قابل اجرا باشند (DDL تراکنشی نیست).
DROP TABLE IF EXISTS ops_audit_log;
--//
DROP VIEW IF EXISTS config_launch_blockers;
--//
DROP VIEW IF EXISTS config_effective_values;
--//
DROP TABLE IF EXISTS config_setting_values;
--//
DROP TABLE IF EXISTS config_setting_definitions;
