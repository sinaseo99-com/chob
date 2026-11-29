#!/usr/bin/env python3
"""وارد کردن کیت فروشندگان خانه‌آرا (لندینگ، راهنماها، جرنی ثبت‌نام، مرکز تکمیل حساب) بدون تغییر ظاهر.
استفاده: python3 scripts/import-sellkit.py /path/to/khanehara-seller-onboarding-kit
خروجی: web/public/sellkit (styles.css، fonts، app.js، validation.js، تصاویر هر صفحه)، web/src/sellkit/html/*.ts و web/src/sellkit/pages.ts
فقط لینک‌های نسبی (../x/index.html) به مسیر محصول و آدرس تصاویر عوض می‌شود. صفحه‌های admin-* در پنل مدیر پیاده می‌شوند و اینجا وارد نمی‌شوند."""
import sys, os, re, json, shutil
kit = sys.argv[1]; root = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); web = os.path.join(root, 'web')
man = json.load(open(os.path.join(kit, 'page-manifest.json'), encoding='utf8'))
route = {p['slug']: p['route'] for p in man if p['route'].startswith('/')}
dyn = {p['slug']: p['route'] for p in man if ':id' in p['route']}
pub = os.path.join(web, 'public', 'sellkit'); out = os.path.join(web, 'src', 'sellkit', 'html')
KEEP = ('seller-api.js', 'admin-api.js')  # فایل‌های دستی؛ دوباره‌واردکردن کیت نباید آن‌ها را پاک کند
keep = {k: open(os.path.join(pub, k), 'rb').read() for k in KEEP if os.path.exists(os.path.join(pub, k))}
shutil.rmtree(pub, ignore_errors=True); os.makedirs(pub)
for k, v in keep.items(): open(os.path.join(pub, k), 'wb').write(v); os.makedirs(out, exist_ok=True)
for f in ('styles.css',): shutil.copy(os.path.join(kit, '_shared', f), pub)
shutil.copytree(os.path.join(kit, '_shared', 'fonts'), os.path.join(pub, 'fonts'))
shutil.copy(os.path.join(kit, '_shared', 'app.js'), os.path.join(pub, 'kit-app.js')); _k = open(os.path.join(pub, 'kit-app.js'), encoding='utf-8').read().replace("if(page==='admin-seller-detail'&&!detailSeller){", "if(page==='admin-seller-detail'&&!detailSeller&&!window.__khRealAdmin){"); open(os.path.join(pub, 'kit-app.js'), 'w', encoding='utf-8').write(_k); shutil.copy(os.path.join(kit, '_shared', 'validation.js'), os.path.join(pub, 'validation.js'))
WANT = [p['slug'] for p in man if p['mode'] in ('journey', 'public', 'admin') and p['route'].startswith('/')]
reg = []
for slug in WANT:
    s = open(os.path.join(kit, slug, 'index.html'), encoding='utf8').read()
    title = re.search(r'<title>(.*?)</title>', s, re.S).group(1); desc = (re.search(r'<meta name="description" content="([^"]*)"', s) or [None, ''])[1]
    body = s[s.index('<body'):]; attrs = re.match(r'<body([^>]*)>', body).group(1); body = body[body.index('>') + 1: body.rindex('</body>')]
    body = re.sub(r'<script\b[^>]*></script>', '', body)
    def lnk(m):
        t, frag = m.group(1), m.group(2) or ''
        if t == '' or t == 'index.html': return f'href="/{frag}"'
        return f'href="{route.get(t, "/admin/sellers").replace("/:id", "")}{frag}"'
    body = re.sub(r'href="\.\./index\.html(#[^"]*)?"', lambda m: 'href="/' + (m.group(1) or '') + '"', body)
    body = re.sub(r'href="\.\./([a-z0-9-]*)(?:/index\.html)?(#[^"]*)?"', lnk, body)
    body = re.sub(r'data-next="\.\./([a-z0-9-]+)/index\.html"', lambda m: 'data-next="' + route.get(m.group(1), '/') + '"', body)
    body = re.sub(r'(src|href)="images/', lambda m: f'{m.group(1)}="/sellkit/{slug}/images/', body)
    if os.path.isdir(os.path.join(kit, slug, 'images')): shutil.copytree(os.path.join(kit, slug, 'images'), os.path.join(pub, slug, 'images'))
    mode = re.search(r'data-mode="([^"]*)"', attrs).group(1); step = re.search(r'data-step="([^"]*)"', attrs).group(1)
    name = slug.replace('-', '_')
    open(os.path.join(out, name + '.ts'), 'w', encoding='utf8').write('// تولیدشده توسط scripts/import-sellkit.py؛ دستی ویرایش نشود\nexport const body = ' + json.dumps(body, ensure_ascii=False) + ';\n')
    reg.append({'slug': slug, 'name': name, 'route': route[slug], 'title': title, 'description': desc, 'mode': mode, 'step': int(step)})
imp = '\n'.join(f'import { "{ body as " + r["name"] + " }" } from "./html/{r["name"]}";' for r in reg)
open(os.path.join(web, 'src', 'sellkit', 'pages.ts'), 'w', encoding='utf8').write('// تولیدشده توسط scripts/import-sellkit.py\n' + imp + '\nexport type SellPage = { slug: string; route: string; title: string; description: string; mode: string; step: number; body: string };\nexport const sellPages: SellPage[] = [\n' + ',\n'.join('  ' + json.dumps({k: r[k] for k in ('slug', 'route', 'title', 'description', 'mode', 'step')}, ensure_ascii=False)[:-1] + ', body: ' + r['name'] + ' }' for r in reg) + '\n];\n')
print('ok', len(reg), 'صفحه')
