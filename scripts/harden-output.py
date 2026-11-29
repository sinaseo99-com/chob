#!/usr/bin/env python3
"""ایمن‌سازی خروجی (XSS): در app.js کیت و پنل‌ها، هر درون‌یابی قالبی `${a.b.title}` که متن آزادِ قابل‌ویرایش است
با esc() پیچیده می‌شود. idempotent است و پس از هر import باید اجرا شود (مرحلهٔ آخر import-kit/import-panels)."""
import re, sys, os
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FREE = r'(?:title|name|material|color|style|city|initial|excerpt|categoryName|description|seoTitle|seoDescription|label|bio|short)'
# دستورهای textContent= امن‌اند (متن، نه HTML)؛ escape روی آن‌ها باعث دوبار-escape می‌شود، پس دست نمی‌خورند.
SAFE = r'\.textContent\s*=[^;]*;'
PAT = re.compile(SAFE + r'|\$\{\s*((?:[A-Za-z_]\w*)(?:\??\.[A-Za-z_]\w*)*\??\.' + FREE + r')\s*\}')
def harden(path):
    s = open(path, encoding='utf8').read()
    s2, n = PAT.subn(lambda m: m.group(0) if m.group(1) is None else '${esc(' + m.group(1) + ')}', s)
    open(path, 'w', encoding='utf8').write(s2); return n
def patch_kit_images():
    # تصویر مقاله می‌تواند نشانی (مثل پوشهٔ رسانه) باشد، نه فقط نام تصویر کیت. idempotent.
    p = os.path.join(root, 'web/public/kit/app.js'); s = open(p, encoding='utf8').read()
    a = "image=n=>`/kit/images/${n}.jpg`"; b = "image=n=>/^\\//.test(n)?n:`/kit/images/${n}.jpg`"
    if a in s: open(p, 'w', encoding='utf8').write(s.replace(a, b)); return 1
    return 0
if __name__ == '__main__':
    for rel in ['web/public/kit/app.js', 'web/public/panels/app.js']:
        print(rel, harden(os.path.join(root, rel)))
    print('kit image patch', patch_kit_images())
