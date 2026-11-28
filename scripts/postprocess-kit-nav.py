#!/usr/bin/env python3
"""مسیر ثابت «فروشنده شوید» و چهار راهنمای فوتر (idempotent).
خروجی‌های web/src/kit/html/*.ts را اصلاح می‌کند: دکمهٔ مودال فروشنده → لینک /sell؛ لینک‌های راهنما در فوتر.
import-kit.py این اسکریپت را پس از ساخت صفحه‌ها اجرا می‌کند تا import بعدی تغییر را پاک نکند."""
import os, re, glob
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BTN = re.compile(r'<button((?: class=\\"[^"\\]*\\")?)(?: type=\\"button\\")?((?: class=\\"[^"\\]*\\")?) data-open=\\"seller-join-modal\\">([^<]*)</button>')
GUIDE = [('<li><a href=\\"/checkout\\">روش‌های پرداخت</a></li><li><a href=\\"/p/sofa-nava#shipping\\">حمل و نصب</a></li><li><a href=\\"/blog/delivery\\">اندازه‌گیری</a></li><li><a href=\\"/p/sofa-nava#product-faq\\">شرایط بازگشت</a></li>',
          '<li><a href=\\"/buying-guide\\">راهنمای خرید</a></li><li><a href=\\"/payment-methods\\">روش‌های پرداخت</a></li><li><a href=\\"/shipping-methods\\">روش‌های ارسال</a></li><li><a href=\\"/faq\\">پرسش‌های متداول</a></li>')]
n = 0
for f in glob.glob(os.path.join(root, 'web/src/kit/html/*.ts')):
    s = open(f, encoding='utf8').read(); o = s
    s = BTN.sub(lambda m: f'<a{m.group(1)}{m.group(2)} href=\\"/sell\\">{m.group(3)}</a>', s)
    for a, b in GUIDE: s = s.replace(a, b)
    if s != o: open(f, 'w', encoding='utf8').write(s); n += 1
print('postprocess-kit-nav:', n, 'فایل')
