#!/usr/bin/env python3
"""وارد کردن بستهٔ طراحی «پنل مدیریت و فروشنده» بدون تغییر ظاهر.
استفاده: python3 scripts/import-panels.py /path/to/khanehara-panels-kit
خروجی: web/public/panels (data.js، app.js)، web/public/kit/images (عکس‌های تازه)،
       web/src/styles/panels.css، web/src/panels/html/*.ts و web/src/panels/pages.ts
فقط مسیرها (index.html نسبی → مسیر Next)، آدرس عکس و فونت عوض می‌شود؛ CSS و مارک‌آپ دست نمی‌خورد.
مسیرهای ویرایش/جزئیات همان الگوی کیت را نگه می‌دارند: /admin/orders/detail?id=S-1002"""
import sys, re, json, os, glob, hashlib, shutil, posixpath

kit = sys.argv[1]
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
web = os.path.join(root, 'web')
pub = os.path.join(web, 'public', 'panels'); os.makedirs(pub, exist_ok=True)
img = os.path.join(web, 'public', 'kit', 'images'); os.makedirs(img, exist_ok=True)
htmldir = os.path.join(web, 'src', 'panels', 'html'); os.makedirs(htmldir, exist_ok=True)
for old in glob.glob(htmldir + '/*.ts'): os.remove(old)

# ---- عکس‌ها: یکتا و مشترک با فروشگاه (همان فایل‌ها)
seen = {}
for f in sorted(glob.glob(kit + '/admin/**/images/*', recursive=True) + glob.glob(kit + '/panel/**/images/*', recursive=True)):
    n = os.path.basename(f); d = hashlib.md5(open(f, 'rb').read()).hexdigest()
    assert seen.setdefault(n, d) == d, 'عکس هم‌نام با محتوای متفاوت: ' + n
    dst = os.path.join(img, n)
    if os.path.exists(dst): assert hashlib.md5(open(dst, 'rb').read()).hexdigest() == d, 'ناسازگار با عکس فروشگاه: ' + n
    else: shutil.copy(f, dst)

# ---- CSS: فقط آدرس فونت
css = open(kit + '/shared/panel.css', encoding='utf8').read()
css, c = re.subn(r'url\(fonts/', 'url(/kit/fonts/', css); assert c == 2, c
open(os.path.join(web, 'src/styles/panels.css'), 'w', encoding='utf8').write(css)
for f in glob.glob(kit + '/shared/fonts/*.ttf'):
    assert os.path.exists(os.path.join(web, 'public/kit/fonts', os.path.basename(f))), 'فونت ناموجود'

# ---- data.js بدون تغییر؛ app.js فقط مسیرها
shutil.copy(kit + '/shared/data.js', pub + '/data.js')
js = open(kit + '/shared/app.js', encoding='utf8').read()
def sub(old, new, count=1):
    global js
    n = js.count(old); assert n == count, (old[:60], n); js = js.replace(old, new)
sub("const path=(r,q='')=>C.root+'/'+(r?r+'/':'')+'index.html'+(q?'?'+q:'')",
    "const path=(r,q='')=>{if(r&&r.startsWith('storefront/')){const n=r.slice(11),id=new URLSearchParams(q).get('id');if(n==='home')return '/';if(n==='product')return id?'/p/'+encodeURIComponent(id):'/category';if(n==='seller')return '/s/'+encodeURIComponent(id||'arman');if(n==='article')return id?'/blog/'+encodeURIComponent(id):'/blog';return '/'+n}return '/'+r+(q?'?'+q:'')}")
sub("dataUrl||'images/'+", "dataUrl||'/kit/images/'+")
sub("`images/${n}.jpg`", "`/kit/images/${n}.jpg`")
# لینک «نمایش» فقط برای رکوردهایی که صفحهٔ فروشگاه دارند (شناسه‌های دادهٔ اولیه)؛ رکورد ساخته‌شدهٔ محلی ۴۰۴ نمی‌دهد
sub("${row.image?link('نمایش','storefront/product',row.id,''):''}",
    "${row.image?(SEED.products.some(x=>x.id===row.id)?link('نمایش','storefront/product',row.id,''):'<span class=\"small\" title=\"این محصول فقط در پنل ذخیره شده و تا اتصال داده‌های مشترک صفحهٔ فروشگاه ندارد.\">بدون صفحهٔ فروشگاه تا اتصال داده</span>'):''}")
sub("${link('نمایش فروشگاه','storefront/seller',s.id,'btn secondary')}",
    "${SEED.sellers.some(x=>x.id===s.id)?link('نمایش فروشگاه','storefront/seller',s.id,'btn secondary'):'<span class=\"small\" title=\"این فروشنده فقط در پنل ذخیره شده و تا اتصال داده‌های مشترک صفحهٔ فروشگاه ندارد.\">بدون صفحهٔ فروشگاه تا اتصال داده</span>'}")
assert "'images/" not in js.replace("'/kit/images/", '') and '`images/' not in js
open(pub + '/app.js', 'w', encoding='utf8').write(js)

# ---- صفحه‌ها
INDEX = {p['route'].strip('/'): p for p in json.load(open(kit + '/PAGE-INVENTORY.json', encoding='utf8'))}
pages = {}
files = sorted(set(glob.glob(kit + '/admin/**/index.html', recursive=True) + glob.glob(kit + '/panel/**/index.html', recursive=True)))
assert len(files) == 65 == len(INDEX), (len(files), len(INDEX))

def fix_links(body, rt, scope):
    def rep(m):
        attr, v = m.group(1), m.group(2)
        pth, _, q = v.partition('?')
        tgt = posixpath.normpath(posixpath.join(rt, pth))  # مثل admin/orders/index.html
        assert tgt.endswith('index.html') or tgt == '.', v
        tgt = tgt[:-len('index.html')].rstrip('/') if tgt.endswith('index.html') else ''
        if tgt.startswith('storefront/'):
            name = tgt[len('storefront/'):]
            ids = dict(x.split('=', 1) for x in q.split('&') if '=' in x)
            if name == 'home': u = '/'
            elif name == 'product': u = '/p/' + ids.get('id', 'sofa-nava')
            elif name == 'seller': u = '/s/' + ids.get('id', 'arman')
            elif name == 'article': u = '/blog/' + ids['id'] if 'id' in ids else '/blog'
            else: u = '/' + name
            return f'{attr}="{u}"'
        if tgt == '': return f'{attr}="/{scope}"'   # فهرست طرح‌ها → پیشخوان همان پنل
        assert tgt in INDEX, (rt, v, tgt)
        return f'{attr}="/{tgt}{"?" + q if q else ""}"'
    body = re.sub(r'(href|action)="((?:\.\./|\./)*(?:[a-z0-9-]+/)*index\.html(?:\?[^"#]*)?)"', rep, body)
    body = body.replace('src="images/', 'src="/kit/images/')
    assert 'index.html' not in body, [m for m in re.findall(r'[^"]*index\.html[^"]*', body)[:3]]
    return body

for f in files:
    h = open(f, encoding='utf8').read()
    rt = os.path.relpath(os.path.dirname(f), kit).replace(os.sep, '/')
    bt = re.search(r'<body[^>]*>', h).group(0)
    assert f'data-route="{rt}"' in bt, (rt, bt)
    scope = re.search(r'data-scope="([^"]+)"', bt).group(1)
    cfg = json.loads(re.search(r'window\.PANEL_CONFIG=(\{.*?\});', h).group(1))
    assert cfg['route'] == rt and cfg['seller'] == (scope == 'seller')
    title = re.search(r'<title>(.*?)</title>', h, re.S).group(1)
    desc = (re.search(r'<meta name="description" content="(.*?)"', h) or [None, ''])[1]
    body = h[h.find('>', h.find('<body')) + 1: h.rfind('</body>')]
    assert '<script' not in body
    body = fix_links(body, rt, 'panel' if scope == 'seller' else 'admin')
    name = rt.replace('/', '__')
    meta = {'route': rt, 'scope': scope, 'seller': cfg['seller'], 'title': title, 'description': desc, 'body': body}
    open(os.path.join(htmldir, name + '.ts'), 'w', encoding='utf8').write('// تولیدشده با scripts/import-panels.py — دست نزنید\nexport const page = ' + json.dumps(meta, ensure_ascii=False) + ' as const;\n')
    pages[rt] = {'name': name, 'title': title, 'scope': scope}

lines = ['// تولیدشده با scripts/import-panels.py', 'export type PanelMeta = { route: string; scope: "admin" | "seller"; seller: boolean; title: string; description: string; body: string };',
         'export const panelRoutes = ' + json.dumps(sorted(pages), ensure_ascii=False) + ' as const;',
         'export const panelLoaders: Record<string, () => Promise<{ page: PanelMeta }>> = {']
for rt, p in sorted(pages.items()): lines.append(f'  {json.dumps(rt)}: () => import("./html/{p["name"]}") as unknown as Promise<{{ page: PanelMeta }}>,')
lines.append('};')
open(os.path.join(web, 'src/panels/pages.ts'), 'w', encoding='utf8').write('\n'.join(lines) + '\n')
print('ok', len(seen), 'عکس،', len(pages), 'صفحه')
