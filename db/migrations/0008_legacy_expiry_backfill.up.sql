-- سفارش‌های قدیمیِ پرداخت‌نشده که پیش از migration 0007 ثبت شده‌اند expires_at=NULL دارند و هرگز منقضی نمی‌شدند.
-- سیاست صریح: مهلت ۶۰ دقیقه‌ای از لحظهٔ اجرای این migration (نه تاریخ ثبت، تا آزادسازی ناگهانی و بی‌اطلاع رخ ندهد)؛ پس از آن job عادی
-- آن‌ها را منقضی و موجودی را یک‌بار آزاد می‌کند. سفارش دارای هر پرداخت یا لغو/منقضی‌شده دست نمی‌خورد.
UPDATE orders_orders SET expires_at = DATE_ADD(UTC_TIMESTAMP(6), INTERVAL 60 MINUTE) WHERE status = 'placed' AND payment_status = 'unpaid' AND expires_at IS NULL;
