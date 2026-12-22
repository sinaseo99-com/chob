-- نتیجهٔ ثبت‌شدهٔ اعمال درون‌ریزی: تکرار اعمال همان نتیجه و شمارش را بازمی‌گرداند
ALTER TABLE imp_jobs ADD COLUMN result LONGTEXT NULL;
--//
ALTER TABLE msg_messages ADD COLUMN client_key CHAR(36) NULL, ADD UNIQUE KEY uq_msg_client_key (sender_id, client_key);
--//
ALTER TABLE sub_subscriptions ADD COLUMN plan_code VARCHAR(30) CHARACTER SET ascii COLLATE ascii_bin NULL, ADD COLUMN plan_title VARCHAR(100) NULL, ADD COLUMN price_rial BIGINT NULL, ADD COLUMN period_days INT NULL, ADD COLUMN terms VARCHAR(1000) NULL;
--//
UPDATE sub_subscriptions u JOIN sub_plans p ON p.id = u.plan_id SET u.plan_code = p.code, u.plan_title = p.title, u.price_rial = p.price_rial, u.period_days = p.period_days, u.terms = p.features WHERE u.price_rial IS NULL;

