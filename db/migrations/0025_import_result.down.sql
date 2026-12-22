ALTER TABLE sub_subscriptions DROP COLUMN plan_code, DROP COLUMN plan_title, DROP COLUMN price_rial, DROP COLUMN period_days, DROP COLUMN terms;
--//
ALTER TABLE msg_messages DROP INDEX uq_msg_client_key, DROP COLUMN client_key;
--//
ALTER TABLE imp_jobs DROP COLUMN result;
