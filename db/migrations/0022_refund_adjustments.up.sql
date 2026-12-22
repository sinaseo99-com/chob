-- تفکیک اثر مالی انواع بازپرداخت: total_rial هرگز بازنویسی نمی‌شود.
-- adjusted_rial: کاهش تعهد مرسوله به‌خاطر اقلام لغوشده/برگشتی (تعدیل تعهد).
-- reversed_rial: بخشی از refunded_rial که پرداخت مربوط به همان تعهدِ کاسته‌شده را برگردانده است
--   (لغو/مرجوعی). بازپرداخت جبرانی (compensation) هیچ‌کدام را تغییر نمی‌دهد و تعهد باقی‌مانده را نمی‌بندد.
-- تعهد باقی‌مانده = max(0, total - adjusted - (paid - reversed)) و برای مرسولهٔ لغوشده صفر است.
ALTER TABLE orders_groups
  ADD COLUMN adjusted_rial BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN reversed_rial BIGINT NOT NULL DEFAULT 0,
  ADD CONSTRAINT chk_orders_groups_adj CHECK (adjusted_rial >= 0 AND reversed_rial >= 0 AND adjusted_rial <= total_rial);
--//
ALTER TABLE pay_refunds ADD COLUMN adjusted_rial BIGINT NOT NULL DEFAULT 0;
--//
UPDATE pay_refunds r SET r.adjusted_rial = COALESCE((SELECT SUM(l.qty * i.unit_price_rial) FROM pay_refund_lines l JOIN orders_items i ON i.id = l.item_id WHERE l.refund_id = r.id), 0) WHERE r.kind IN ('cancel', 'goods');
--//
UPDATE orders_groups g SET g.adjusted_rial = LEAST(g.total_rial, COALESCE((SELECT SUM(r.adjusted_rial) FROM pay_refunds r WHERE r.group_id = g.id), 0)), g.reversed_rial = COALESCE((SELECT SUM(LEAST(r.amount_rial, r.adjusted_rial)) FROM pay_refunds r WHERE r.group_id = g.id), 0);
--//
UPDATE orders_groups SET adjusted_rial = total_rial WHERE fulfillment_status = 'cancelled';
