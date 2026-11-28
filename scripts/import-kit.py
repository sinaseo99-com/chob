#!/usr/bin/env python3
"""وارد کردن بستهٔ طراحی «خانه‌آرا» بدون تغییر ظاهر.
استفاده: python3 scripts/import-kit.py /path/to/khanehara-design-kit [/path/to/panels-kit/storefront/shared/catalog.js]
اگر مسیر دوم داده شود، کاتالوگ همان (با فروشندهٔ پلتفرم «own») بدون تغییر استفاده می‌شود.
خروجی: web/public/kit (عکس، فونت، app.js، catalog.js)، web/src/styles/kit.css،
       web/src/kit/html/*.ts (بدنهٔ هر صفحه)، web/src/kit/catalog.ts
فقط مسیرها از «../x/index.html» به مسیرهای Next تبدیل می‌شوند؛ CSS و مارک‌آپ دست نمی‌خورد."""
import sys, re, json, shutil, os, glob, hashlib
from urllib.parse import urlparse, parse_qs, unquote
kit = sys.argv[1]; root = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); web = os.path.join(root, 'web')
pub = os.path.join(web, 'public', 'kit'); os.makedirs(pub + '/images', exist_ok=True); os.makedirs(pub + '/fonts', exist_ok=True); os.makedirs(pub + '/downloads', exist_ok=True)
htmldir = os.path.join(web, 'src', 'kit', 'html'); os.makedirs(htmldir, exist_ok=True)

# عکس‌ها: ۱۳ فایل یکتا (در پوشهٔ هر صفحه تکرار شده‌اند)
seen = {}
for f in sorted(glob.glob(kit + '/*/images/*.jpg') + glob.glob(kit + '/shared/cover-images/*.jpg')):
    n = os.path.basename(f); d = hashlib.md5(open(f, 'rb').read()).hexdigest()
    assert seen.setdefault(n, d) == d, 'عکس هم‌نام با محتوای متفاوت: ' + n
    shutil.copy(f, pub + '/images/' + n)
for f in glob.glob(kit + '/shared/fonts/*'): shutil.copy(f, pub + '/fonts/')
shutil.copy(kit + '/shared/downloads/measurement-checklist.txt', pub + '/downloads/')

# CSS: فقط آدرس فونت
css = open(kit + '/shared/style.css', encoding='utf8').read()
css, c = re.subn(r'url\(fonts/', 'url(/kit/fonts/', css); assert c == 2
open(os.path.join(web, 'src/styles/kit.css'), 'w', encoding='utf8').write(css)

# مسیرها
ROUTE = {'home': '/', 'category': '/category', 'blog-home': '/blog', 'author': '/author', 'search': '/search', 'compare': '/compare',
         'auth': '/login', 'cart': '/cart', 'checkout': '/checkout', 'payment-sandbox': '/pay/sandbox', 'order': '/order', 'article-category': '/blog/category'}
def route(page, query):
    q = parse_qs(query.replace('&amp;', '&')); idv = q.get('id', [None])[0]
    if page == 'product' and idv: return '/p/' + idv
    if page == 'product': return '/p/sofa-nava'
    if page == 'seller': return '/s/' + (idv or 'arman')
    if page == 'article': return '/blog/' + idv if idv else '/blog'
    return ROUTE[page]
def fix(html):
    def rep(m):
        attr, page, query, frag = m.group(1), m.group(2), m.group(3) or '', m.group(4) or ''
        base = route(page, query.lstrip('?'))
        keep = '' if (page in ('product', 'seller') or (page == 'article' and 'id=' in query)) else query
        if page == 'article' and 'id=' not in query: keep = ''
        return f'{attr}="{base}{keep}{frag}"'
    html = re.sub(r'(href|action)="(?:\.\./)?([a-z-]+)/index\.html(\?[^"#]*)?(#[^"]*)?"', rep, html)
    html = html.replace('src="images/', 'src="/kit/images/').replace('href="../shared/downloads/', 'href="/kit/downloads/')
    assert 'index.html' not in html.replace('/index.html"', ''), 'پیوند تبدیل‌نشده'
    return a11y(html)


def a11y(html):
    """اصلاح‌های دسترس‌پذیری بدون تغییر ظاهر (WCAG): نوار بالا ناحیه‌دار، فرم‌های جست‌وجوی متمایز، alt تکراری تصویر+برچسب."""
    html = html.replace('<div class="top-strip">', '<div class="top-strip" role="region" aria-label="پیام فروشگاه">')
    html = html.replace('<form class="header-search"', '<form class="header-search" aria-label="جست‌وجوی سریع"')
    html = re.sub(r'<form((?:(?!class="header-search")[^>])*?)action="/search"((?:(?!aria-label)[^>])*?)role="search"', r'<form\1action="/search"\2role="search" aria-label="جست‌وجو در محصولات"', html)
    html = re.sub(r'(<img [^>]*?)alt="([^"]+)"([^>]*>)(<span>)\2(</span>)', r'\1alt=""\3\4\2\5', html)
    return html

meta = {}
for d in sorted(os.listdir(kit)):
    f = os.path.join(kit, d, 'index.html')
    if d in ('shared', 'qa') or not os.path.isfile(f): continue
    h = open(f, encoding='utf8').read()
    title = re.search(r'<title>(.*?)</title>', h, re.S).group(1)
    desc = (re.search(r'<meta name="description" content="(.*?)"', h) or [None, ''])[1]
    page = re.search(r'<body data-page="([^"]+)"', h).group(1)
    body = h[h.find('>', h.find('<body')) + 1: h.rfind('</body>')]
    body = fix(body)
    name = d.replace('-', '_')
    open(os.path.join(htmldir, d + '.ts'), 'w', encoding='utf8').write('// تولیدشده با scripts/import-kit.py — دست نزنید\nexport const page = ' + json.dumps({'dir': d, 'page': page, 'title': title, 'description': desc}, ensure_ascii=False) + ';\nexport const body = ' + json.dumps(body, ensure_ascii=False) + ';\n')
    meta[d] = {'page': page, 'title': title, 'description': desc}
open(os.path.join(web, 'src/kit/pages.ts'), 'w', encoding='utf8').write('// تولیدشده با scripts/import-kit.py\nexport const kitPages = ' + json.dumps(meta, ensure_ascii=False, indent=1) + ' as const;\n')

# catalog.js — اگر کاتالوگ بستهٔ پنل داده شده باشد همان استفاده می‌شود (فروشندهٔ چهارم own از خود کیت است)؛
# وگرنه فروشندهٔ چهارم «own» با همان مشخصات به کاتالوگ بستهٔ فروشگاه اضافه می‌شود.
cat = open(sys.argv[2] if len(sys.argv) > 2 else kit + '/shared/catalog.js', encoding='utf8').read()
data = json.loads(re.search(r'window\.KH=(\{.*\});?\s*$', cat, re.S).group(1))
if not any(x['id'] == 'own' for x in data['sellers']):
    data['sellers'].append({'id': 'own', 'name': 'فروشگاه خانه‌آرا', 'city': 'تهران', 'deposit': False, 'rate': 0, 'shipping': '3500000', 'initial': 'خ', 'own': True, 'commission_bp': 0, 'status': 'active', 'subscription': 'exempt'})
    for pr in data['products']:
        if pr['id'] == 'drawer-nava': pr['seller'] = 'own'
open(pub + '/catalog.js', 'w', encoding='utf8').write('window.KH=' + json.dumps(data, ensure_ascii=False, separators=(',', ':')) + ';\n')
ts = '// تولیدشده از shared/catalog.js بستهٔ طراحی — دادهٔ نمونه\nexport type KitProduct = { id: string; title: string; category: string; seller: string; price: string; image: string; ready: boolean; material: string; width: number; height: number; depth: number; color: string; stock: number; categoryName: string; style: string; sku: string; gallery: string[] };\nexport type KitSeller = { id: string; name: string; city: string; deposit: boolean; rate: number; shipping: string; initial: string; own?: boolean; commission_bp?: number; status?: string; subscription?: string };\nexport type KitArticle = { id: string; title: string; category: string; categoryName: string; image: string; excerpt: string; minutes: number };\n'
ts += 'export const kitProducts: KitProduct[] = ' + json.dumps(data['products'], ensure_ascii=False, indent=1) + ';\nexport const kitSellers: KitSeller[] = ' + json.dumps(data['sellers'], ensure_ascii=False, indent=1) + ';\nexport const kitArticles: KitArticle[] = ' + json.dumps(data['articles'], ensure_ascii=False, indent=1) + ';\nexport const kitAuthor = ' + json.dumps(data['author'], ensure_ascii=False) + ';\n'
open(os.path.join(web, 'src/kit/catalog.ts'), 'w', encoding='utf8').write(ts)

# app.js: سه اصلاح مسیر (بقیه بدون تغییر)
js = open(kit + '/shared/app.js', encoding='utf8').read()
def sub(old, new, count=None):
    global js
    n = js.count(old); assert n >= 1 and (count is None or n == count), (old, n); js = js.replace(old, new)
sub("new URLSearchParams(location.search).get('id')", "idParam()", 5)
sub("ROOT=PAGE==='kit'?'.':'..';", "ROOT='';")
sub("const path=(p,q='')=>`${ROOT}/${p}/index.html${q?'?'+q:''}`,image=n=>`images/${n}.jpg`;",
    "const ROUTES={home:'/',category:'/category','blog-home':'/blog',author:'/author',search:'/search',compare:'/compare',auth:'/login',cart:'/cart',checkout:'/checkout','payment-sandbox':'/pay/sandbox',order:'/order','article-category':'/blog/category'};"
    "const path=(p,q='')=>{const sp=new URLSearchParams(q),id=sp.get('id');if(p==='product')return id?'/p/'+encodeURIComponent(id):'/category';if(p==='seller')return '/s/'+encodeURIComponent(id||'arman');if(p==='article')return id?'/blog/'+encodeURIComponent(id):'/blog';return (ROUTES[p]||'/')+(q?'?'+q:'')},image=n=>`/kit/images/${n}.jpg`;"
    "const idParam=()=>new URLSearchParams(location.search).get('id')||(['product','seller','article'].includes(PAGE)?decodeURIComponent(location.pathname.split('/').filter(Boolean).pop()||''):null);")
open(pub + '/app.js', 'w', encoding='utf8').write(js)
print('ok', len(seen), 'عکس،', len(meta), 'صفحه')
