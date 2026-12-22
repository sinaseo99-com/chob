-- قفل مشترک دیتابیسی برای محافظ «حداقل یک مدیر فعال»: هر تراکنشی که مدیر را مسدود یا تنزل می‌دهد، پیش از هر قفل دیگر
-- این ردیف را FOR UPDATE می‌گیرد؛ پس شمارش مدیران فعال بین همهٔ نمونه‌های API سریال می‌شود (ترتیب قفل: guard ← کاربر هدف).
CREATE TABLE iam_admin_guard (
  id TINYINT NOT NULL PRIMARY KEY,
  CONSTRAINT chk_iam_admin_guard CHECK (id = 1)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
--//
INSERT INTO iam_admin_guard(id) VALUES (1);
