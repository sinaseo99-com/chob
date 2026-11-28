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
# catalog.js دیگر فایل ایستا نیست: مسیر پویای /kit/catalog.js (web/src/app/kit/catalog.js/route.ts) از دیتابیس مشترک می‌سازد
if os.path.exists(pub + '/catalog.js'): os.remove(pub + '/catalog.js')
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
# ورود واقعی: فرم‌ها و مارک‌آپ بدون تغییر؛ فقط دو رویدادِ ارسال به API سرور وصل می‌شوند (کد ثابت فقط اگر سرور dev اعلام کند).
sub("f.addEventListener('submit',e=>{e.preventDefault();if(!validate(f))return;$('#otp-phone-label').textContent=normal($('#auth-mobile').value);$('#auth-stage-phone').hidden=true;$('#auth-stage-code').hidden=false;$('#otp-code').focus();startOTPCountdown()});",
    "f.addEventListener('submit',async e=>{e.preventDefault();if(!validate(f))return;const err=$('#otp-code-error');const r=await apiPost('/api/auth/otp/request',{mobile:normal($('#auth-mobile').value)});if(!r.ok){toast(r.message);return}devHint=r.data&&r.data.dev?r.data.dev.fixedCode:'';$('#otp-phone-label').textContent=normal($('#auth-mobile').value);$('#auth-stage-phone').hidden=true;$('#auth-stage-code').hidden=false;$('#otp-code').focus();startOTPCountdown();if(devHint)toast('محیط توسعه — کد ثابت: '+fa(devHint))});", 1)
sub("v.addEventListener('submit',e=>{e.preventDefault();if(normal($('#otp-code').value)!=='12345'){$('#otp-code').setAttribute('aria-invalid','true');$('#otp-code-error').textContent='کد آزمایشی این نسخه ۱۲۳۴۵ است.';$('#otp-code').focus();return}const name=$('#auth-name').value.trim()||'همراه خانه‌آرا';save('user',{name,mobile:normal($('#auth-mobile').value)});$('#auth-stage-code').hidden=true;$('#auth-stage-success').hidden=false;$('#auth-success-name').textContent=name;$('#auth-continue').href=new URLSearchParams(location.search).get('return')==='checkout'?path('checkout'):path('home');clearInterval(otpTimer);toast('ورود آزمایشی انجام شد')});",
    "v.addEventListener('submit',async e=>{e.preventDefault();const typed=$('#auth-name').value.trim();const r=await apiPost('/api/auth/otp/verify',{mobile:normal($('#auth-mobile').value),code:normal($('#otp-code').value),...(typed?{name:typed}:{})});if(!r.ok){$('#otp-code').setAttribute('aria-invalid','true');$('#otp-code-error').textContent=r.message;$('#otp-code').focus();return}const u=r.data.user;const name=u.name||typed||'همراه خانه‌آرا';save('user',{name,mobile:u.mobile});$('#auth-stage-code').hidden=true;$('#auth-stage-success').hidden=false;$('#auth-success-name').textContent=name;const ret=new URLSearchParams(location.search).get('return');$('#auth-continue').href=ret==='checkout'?path('checkout'):(ret&&/^\\/[A-Za-z0-9_\\/-]*$/.test(ret)&&!ret.startsWith('//')?ret:r.data.landing||path('home'));clearInterval(otpTimer);toast('وارد شدی')});", 1)
sub("if(b.id==='resend-code'){startOTPCountdown();toast('کد آزمایشی آماده است: ۱۲۳۴۵')}",
    "if(b.id==='resend-code'){apiPost('/api/auth/otp/request',{mobile:normal($('#auth-mobile').value)}).then(r=>{if(!r.ok){toast(r.message);return}startOTPCountdown();toast(r.data&&r.data.dev?'محیط توسعه — کد ثابت: '+fa(r.data.dev.fixedCode):'کد تازه ارسال شد')})}", 1)
sub("function startOTPCountdown(){", "let devHint='';async function apiPost(url,body){try{const res=await fetch(url,{method:'POST',headers:{'content-type':'application/json','x-requested-with':'khanehara'},credentials:'same-origin',body:JSON.stringify(body)});const data=await res.json().catch(()=>({}));return res.ok?{ok:true,data}:{ok:false,message:(data.error&&data.error.message)||'خطای ارتباط با سرور؛ دوباره تلاش کن.'}}catch{return{ok:false,message:'ارتباط با سرور برقرار نشد.'}}}function startOTPCountdown(){", 1)
sub("if(b.hasAttribute('data-logout')){save('user',null);location.href=path('auth')}",
    "if(b.hasAttribute('data-logout')){fetch('/api/auth/logout',{method:'POST',headers:{'x-requested-with':'khanehara'},credentials:'same-origin'}).finally(()=>{save('user',null);location.href=path('auth')})}", 1)

# سبد/تسویه/سفارش: داده از API سرور است (web/public/kit/shop-api.js). حالت localStorage و دادهٔ نمونهٔ کیت برای سبد حذف می‌شود:
# سبد اولیهٔ نمونه نداریم، شمارندهٔ سبد از سرور می‌آید و رندرهای محلی cart/checkout/sandbox/order اجرا نمی‌شوند.
sub("const INITIAL_CART=[{id:'sofa-nava',qty:1,color:'کرم'},{id:'table-gardo',qty:1,color:'گردویی'}];", "const INITIAL_CART=[];", 1)
sub("const c=cart.reduce((n,x)=>n+x.qty,0);$$('[data-cart-count]')", "const c=window.__khCartCount||0;$$('[data-cart-count]')", 1)
sub("if(PAGE==='cart')renderCart();if(PAGE==='checkout')renderCheckout();if(PAGE==='compare')renderCompare();if(PAGE==='payment-sandbox')renderSandbox();if(PAGE==='order')renderOrder();counters();", "if(PAGE==='compare')renderCompare();counters();", 1)

# صفحهٔ محصول: توضیح ذخیره‌شده و مشخصات عمومی (فقط textContent، بدون innerHTML)
sub("const categoryCell=$('#p-specs td');",
    "const dr=$('#p-description');if(dr&&p.description&&p.description.trim()){const h=$('h2',dr);[...dr.querySelectorAll('p,h3')].forEach(x=>x.remove());let at=h;p.description.split(/\\n+/).map(x=>x.trim()).filter(Boolean).forEach(t=>{const el=document.createElement('p');el.textContent=t;at.after(el);at=el});if(h)h.textContent='درباره این محصول'}const ex=p.extra||{},sp=$('#p-specs tbody');if(sp){const setRow=(label,val)=>{if(!val)return;const th=[...sp.querySelectorAll('th')].find(x=>x.textContent.trim()===label);let td=th&&th.nextElementSibling;if(!td){const tr=document.createElement('tr'),h=document.createElement('th');h.scope='row';h.textContent=label;td=document.createElement('td');tr.append(h,td);sp.append(tr)}td.textContent=val};setRow('اقلام همراه',ex.included);setRow('حمل و نصب',ex.installation);setRow('ضمانت',ex.warranty?(/^\\d+$/.test(ex.warranty)?fa(ex.warranty)+' ماه':ex.warranty):'');setRow('زمان تحویل',ex.leadTime);setRow('وزن',ex.weight);setRow('چوب',ex.wood);setRow('پارچه',ex.fabric);setRow('ظرفیت',ex.capacity)}const categoryCell=$('#p-specs td');", 1)
open(pub + '/app.js', 'w', encoding='utf8').write(js)
# نکتهٔ کد ثابت در صفحهٔ ورود نباید در محیط واقعی دیده شود؛ متن عمومی می‌شود و کد ثابت فقط با اعلام سرور dev (toast) نشان داده می‌شود.
_a = os.path.join(htmldir, 'auth.ts'); _t = open(_a, encoding='utf8').read()
for old, new in [("کد آزمایشی این بسته: <strong>۱۲۳۴۵</strong> · پیامک واقعی ارسال نمی‌شود.", "کد تأیید را وارد کن؛ در نسخهٔ نمایشی پیامکی ارسال نمی‌شود و کد نمایشی داده می‌شود."),
                 ("در این بسته پیامکی ارسال نمی‌شود. برای بررسی مسیر ورود، کد ۱۲۳۴۵ را وارد کن.", "کد تأییدی را که برایت ارسال شده وارد کن. در نسخهٔ نمایشی، کد نمایشی را بنویس.")]:
    assert old in _t, old; _t = _t.replace(old, new)
open(_a, 'w', encoding='utf8').write(_t)
print('ok', len(seen), 'عکس،', len(meta), 'صفحه')

# ایمن‌سازی خروجی (XSS) به‌عنوان آخرین مرحله
import subprocess
subprocess.check_call([sys.executable, os.path.join(root, 'scripts', 'postprocess-kit-nav.py')])
subprocess.check_call([sys.executable, os.path.join(root, 'scripts', 'harden-output.py')])
