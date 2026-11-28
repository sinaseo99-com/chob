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
# ---- اتصال به دیتابیس مشترک (بستهٔ ۲ مرحلهٔ ۲): محصول/تنوع/قیمت/موجودی/وضعیت فقط از طریق API سرور؛ طراحی و مارک‌آپ بدون تغییر
sub("KEY='khanehara-panels-v1',MY='arman';", "KEY='khanehara-panels-v1',MY=(window.PanelServer&&window.PanelServer.mySeller)||'arman';")
sub("if(!db?.products||!db?.settings)db=clone(SEED);", "if(!db?.products||!db?.settings)db=clone(SEED);if(window.PanelServer)db.products=clone(window.PanelServer.products);")
# لینک «نمایش»: فقط وقتی محصول واقعاً در فروشگاه منتشر است
sub("${row.image?(SEED.products.some(x=>x.id===row.id)?link('نمایش','storefront/product',row.id,''):", "${row.image?(row.status==='published'?link('نمایش','storefront/product',row.id,''):", 1)
js = js.replace("title=\"این محصول فقط در پنل ذخیره شده و تا اتصال داده‌های مشترک صفحهٔ فروشگاه ندارد.\">بدون صفحهٔ فروشگاه تا اتصال داده</span>", "title=\"تا وقتی وضعیت «منتشرشده» نشود، این محصول در فروشگاه دیده نمی‌شود.\">در فروشگاه نیست</span>")
SERVER_FUNCS = r"""const API=async(url,opt={})=>{const r=await fetch(url,{credentials:'same-origin',...opt,headers:{'content-type':'application/json','x-requested-with':'khanehara',...(opt.headers||{})}});const data=await r.json().catch(()=>({}));return{ok:r.ok,status:r.status,data}};
const EXTRA_KEYS=['excerpt','oldPrice','capacity','leadTime','weight','shipping','installation','warranty','included','colors','wood','fabric','ownership','ogTitle','ogDescription','twitterCard','canonical','noindex','nofollow','cornerstone','tags','imageAlt'];
function fillVariants(f,r){const tb=$('.variant-table tbody',f);if(!tb)return;const list=(r?.variants||[]).filter(v=>!v.isDefault&&v.status==='active');tb.innerHTML=list.map((v,i)=>`<tr data-variant-id="${esc(v.id)}" data-seen-on-hand="${Number(v.onHand)}"><td><input aria-label="نام تنوع ${fa(i+1)}" name="variant-name-${i+1}" value="${esc(v.name)}"></td><td><input aria-label="SKU تنوع ${fa(i+1)}" name="variant-sku-${i+1}" value="${esc(v.sku)}"></td><td><input aria-label="موجودی تنوع ${fa(i+1)}" name="variant-stock-${i+1}" value="${Number(v.onHand)}" title="موجودی فیزیکی؛ رزرو‌شده: ${Number(v.reserved)}" type="number"></td><td><input aria-label="قیمت تنوع ${fa(i+1)}" name="variant-price-${i+1}" value="${v.price||''}" placeholder="قیمت پایه"></td></tr>`).join('')}
function serverError(f,res,fallback){const e=res.data?.error||{};const map={sku:'sku',slug:'seoSlug',category:'category',seller:'seller',stock:'stock',price:'price',title:'title'};const fld=e.field||(e.fields||[])[0];const name=map[String(fld).split('.')[0]];if(res.status===401){location.href='/login?return='+encodeURIComponent(location.pathname+location.search);return}if(name&&$('[name='+name+']',f)){markError(f,name,e.message||'مقدار معتبر نیست.');return}toast(e.message||fallback||'ذخیره انجام نشد؛ دوباره تلاش کن.')}
function putLocal(saved){const i=db.products.findIndex(x=>x.id===saved.id);if(i>=0)db.products[i]=saved;else db.products.unshift(saved)}
async function serverSaveProduct(f,old,obj,v){const btn=$('button[type=submit]',f);if(btn)btn.disabled=true;try{const rows=$$('.variant-table tbody tr',f);const variants=rows.map(tr=>{const price=norm($('[name^=variant-price-]',tr)?.value||'');return{...(tr.dataset.variantId?{id:tr.dataset.variantId}:{}),name:($('[name^=variant-name-]',tr)?.value||'تنوع').trim()||'تنوع',sku:($('[name^=variant-sku-]',tr)?.value||'').trim(),onHand:Number(norm($('[name^=variant-stock-]',tr)?.value||'0')),...(tr.dataset.variantId?{seenOnHand:Number(tr.dataset.seenOnHand)}:{}),price:price&&price!=='0'?price:null}});const img=v.image||old?.image||'cream-sofa';const extra={};EXTRA_KEYS.forEach(k=>{if(!(k in v))return;const x=v[k];if(typeof x==='boolean'){if(x)extra[k]=true}else{const t=String(x??'').slice(0,2000);if(t!=='')extra[k]=t}});const body={title:v.title.trim(),category:v.category,status:v.status,price:norm(v.price),sku:v.sku.trim(),onHand:Number(norm(v.stock)),...(old?{seenOnHand:old.baseOnHand}:{}),image:img,gallery:[img,...((old&&old.gallery)||[]).filter(x=>x!==img)].slice(0,12),style:old?.style||'modern',material:(v.material||'').trim(),color:obj.color||'',width:Number(norm(v.width))||0,height:Number(norm(v.height))||0,depth:Number(norm(v.depth))||0,ready:v.supply==='ready',description:v.description||'',seoTitle:v.seoTitle||'',seoDescription:v.seoDescription||'',seoKeyword:v.seoKeyword||'',variants,extra};if(old){body.version=old.version}else{if(!C.seller)body.seller=v.seller;f.dataset.idem=f.dataset.idem||(crypto.randomUUID().replace(/-/g,''));body.idempotencyKey=f.dataset.idem;const sl=norm(v.seoSlug||'');if(/^[a-z0-9]+(-[a-z0-9]+)*$/.test(sl)&&sl.length<=80)body.slug=sl}const res=await API(old?'/api/panel/products/'+encodeURIComponent(old.id):'/api/panel/products',{method:old?'PATCH':'POST',body:JSON.stringify(body)});if(!res.ok){serverError(f,res);return}const saved=res.data.product;putLocal(saved);persist('ذخیره product',saved.title);toast(saved.status!==v.status&&v.status==='published'?'ذخیره شد؛ انتشار پس از تأیید مدیر انجام می‌شود':'ذخیره شد');if(!old){location.href=path((C.seller?'panel':'admin')+'/products/edit','id='+encodeURIComponent(saved.id))}else{f.dataset.id=saved.id;const st=$('[name=status]',f);if(st)st.value=saved.status;fillVariants(f,saved);const pf=$('[name=price]',f);if(pf)pf.value=saved.basePrice;const sf=$('[name=stock]',f);if(sf)sf.value=saved.baseOnHand;const msg=$('.save-state',f);if(msg)msg.textContent='ذخیره شد · '+dateLabel()}}catch{toast('ارتباط با سرور برقرار نشد؛ چیزی ذخیره نشد.')}finally{if(btn)btn.disabled=false}}
async function inventorySaveServer(b){const slug=b.dataset.inventorySave,sku=b.dataset.sku,i=$('[data-stock="'+slug+'"][data-sku="'+sku+'"]');if(!i)return;if(!validInteger(i.value)||Number(norm(i.value))>1000000){toast('موجودی باید عدد صحیح معتبر باشد.');i.focus();return}b.disabled=true;try{const res=await API('/api/panel/products/'+encodeURIComponent(slug)+'/stock',{method:'PUT',body:JSON.stringify({sku,onHand:Number(norm(i.value)),seenOnHand:Number(i.dataset.seen)})});if(!res.ok){const e=res.data?.error||{};if(res.status===401){location.href='/login?return='+encodeURIComponent(location.pathname+location.search);return}toast(res.status===409?(e.message||'موجودی تغییر کرده است؛ صفحه را تازه کن.'):(e.message||'ذخیره انجام نشد.'));return}putLocal(res.data.product);const el=i.closest('[data-table]');if(el)renderTable(el);toast('موجودی ذخیره شد')}catch{toast('ارتباط با سرور برقرار نشد؛ چیزی ذخیره نشد.')}finally{b.disabled=false}}
async function bulkProducts(el,ids,target){const s=tableStates.get(el);let ok=0,bad=0;for(const id of ids){const p=db.products.find(x=>x.id===id);if(!p||(C.seller&&p.seller!==MY))continue;const res=await API('/api/panel/products/'+encodeURIComponent(id)+'/status',{method:'POST',body:JSON.stringify({status:target,version:p.version})});if(res.ok){putLocal(res.data.product);ok++}else bad++}persist('عملیات گروهی','products',target);s.selected.clear();renderTable(el);toast(bad?fa(ok)+' مورد به‌روز شد، '+fa(bad)+' مورد انجام نشد (نسخه قدیمی یا دسترسی).':'وضعیت ردیف‌های انتخاب‌شده در سرور به‌روز شد')}
async function importProductsServer(valid,btn){let ok=0,bad=0;for(const r of valid){const v=r.data;const body={title:v.title,category:'sofa',status:'draft',price:norm(v.price),sku:v.sku,onHand:Number(norm(v.stock)),material:'نیازمند تکمیل',color:'نیازمند تکمیل',description:'',...(C.seller?{}:{seller:v.seller}),idempotencyKey:('imp'+Date.now()+'x'+r.line+Math.random().toString(36).slice(2,8)).slice(0,60)};const res=await API('/api/panel/products',{method:'POST',body:JSON.stringify(body)});if(res.ok){putLocal(res.data.product);ok++}else bad++}persist('درون‌ریزی',fa(ok)+' محصول');importRows=[];if(btn)btn.disabled=true;$('[data-import-summary]').textContent=fa(ok)+' محصول پیش‌نویس در سرور ذخیره شد'+(bad?'؛ '+fa(bad)+' ردیف رد شد (SKU تکراری یا فروشندهٔ نامعتبر).':'.');toast(ok?'ردیف‌های معتبر ذخیره شدند':'هیچ ردیفی ذخیره نشد')}
"""
sub("function persist(action,target='',detail=''){", SERVER_FUNCS + "function persist(action,target='',detail=''){")
sub("\n obj.id=old?.id||((key==='product'?'p':'content')+'-'+Date.now());", "\n if(key==='product'){serverSaveProduct(f,old,obj,v);return}obj.id=old?.id||((key==='product'?'p':'content')+'-'+Date.now());")
sub("f.dataset.id=r.id;setFields(f,{...r,seoKeyword:r.seoKeyword||r.title,seoSlug:r.slug||r.id,slug:r.slug||r.id,supply:r.ready?'ready':'custom',excerpt:r.excerpt||r.description});",
    "f.dataset.id=r.id;if(key==='product')EXTRA_KEYS.forEach(k=>{const e=[...f.elements].find(x=>x.name===k);if(e&&!(k in (r.extra||{})))setFields(f,{[k]:e.type==='checkbox'?false:''})});setFields(f,{...r,...(r.extra||{}),price:r.basePrice??r.price,stock:r.baseOnHand??r.stock,seoKeyword:key==='product'?r.seoKeyword:(r.seoKeyword||r.title),seoSlug:r.slug||r.id,slug:r.slug||r.id,supply:r.ready?'ready':'custom',excerpt:(r.extra&&r.extra.excerpt)||r.excerpt||r.description});if(key==='product')fillVariants(f,r);")
sub("else{setFields(f,{seoTitle:'',seoDescription:'',seoKeyword:'',seoSlug:'',slug:''});", "else{setFields(f,{seoTitle:'',seoDescription:'',seoKeyword:'',seoSlug:'',slug:''});if(key==='product')fillVariants(f,null);")
sub("db[d.entity].filter(x=>s.selected.has(x.id)).forEach(x=>{if(!C.seller||x.seller===MY)x.status=target});persist('عملیات گروهی',d.entity,target);s.selected.clear();renderTable(el);toast('وضعیت ردیف‌های انتخاب‌شده به‌روز شد')}",
    "if(d.entity==='products'){bulkProducts(el,[...s.selected],target);return}db[d.entity].filter(x=>s.selected.has(x.id)).forEach(x=>{if(!C.seller||x.seller===MY)x.status=target});persist('عملیات گروهی',d.entity,target);s.selected.clear();renderTable(el);toast('وضعیت ردیف‌های انتخاب‌شده به‌روز شد')}")
sub("if(b.hasAttribute('data-import-apply')){const valid=importRows.filter(x=>!x.error);for(const r of valid){const v=r.data;db.products.push({id:'import-'+Date.now()+'-'+r.line,title:v.title,sku:v.sku,price:norm(v.price),stock:Number(norm(v.stock)),seller:v.seller,status:'draft',image:'cream-sofa',category:'sofa',categoryName:'مبل و کاناپه',ready:true,material:'نیازمند تکمیل',color:'نیازمند تکمیل',width:0,height:0,depth:0,seoTitle:'',seoDescription:''})}persist('درون‌ریزی نمونه',fa(valid.length)+' محصول');importRows=[];b.disabled=true;$('[data-import-summary]').textContent=fa(valid.length)+' محصول پیش‌نویس وارد شد؛ اعمال دوباره این پیش‌نمایش بسته شد.';toast('ردیف‌های معتبر به نمونه اضافه شدند')}",
    "if(b.hasAttribute('data-import-apply')){importProductsServer(importRows.filter(x=>!x.error),b)}")

sub("if(kind==='inventory')return `<div class=\"row\"><input aria-label=\"موجودی ${esc(row.title)}\" type=\"number\" value=\"${row.stock}\" min=\"0\" data-stock=\"${row.id}\" style=\"width:85px;min-height:36px;padding:5px 8px\"><button class=\"btn secondary sm\" data-inventory-save=\"${row.id}\">ذخیره</button></div>`;",
    "if(kind==='inventory')return (row.variants||[]).filter(x=>x.status==='active').map(x=>`<div class=\"row inv-row\" data-inv-row=\"${esc(row.id)}\"><input aria-label=\"موجودی فیزیکی ${esc(row.title)}${x.isDefault?'':' — '+esc(x.name)}\" type=\"number\" value=\"${Number(x.onHand)}\" min=\"0\" data-stock=\"${esc(row.id)}\" data-sku=\"${esc(x.sku)}\" data-seen=\"${Number(x.onHand)}\" style=\"width:85px;min-height:36px;padding:5px 8px\"><button class=\"btn secondary sm\" data-inventory-save=\"${esc(row.id)}\" data-sku=\"${esc(x.sku)}\">ذخیره</button><small>${x.isDefault?'':esc(x.name)+' · '}رزرو ${fa(x.reserved)} · قابل فروش ${fa(x.available)}</small></div>`).join('');")
sub("if(b.dataset.inventorySave){const p=pBy(b.dataset.inventorySave),i=$('[data-stock=\"'+p.id+'\"]');if(!validInteger(i.value)||Number(i.value)>1000000){toast('موجودی باید عدد صحیح معتبر باشد.');i.focus();return}if(p.seller!==MY)return;p.stock=Number(norm(i.value));persist('تغییر موجودی',p.title);toast('موجودی نمونه به‌روز شد')}",
    "if(b.dataset.inventorySave){inventorySaveServer(b);return}")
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
    # کد ورود ثابت فقط ابزار توسعه است و نباید در رابط محصول دیده شود
    body = body.replace('کد ثابت ۱۲۳۴۵؛ بدون ارسال پیام واقعی.', 'آداپتر sandbox؛ بدون ارسال پیام واقعی.')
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
# دادهٔ نمونهٔ کاتالوگ برای seed محلی (فقط development/test؛ با is_sample=1 علامت می‌خورد و «واقعی» به حساب نمی‌آید)
_d = open(os.path.join(pub, 'data.js'), encoding='utf8').read()
_seed, _ = json.JSONDecoder().raw_decode(_d[_d.index('{'):])
os.makedirs(os.path.join(root, 'src', 'dev'), exist_ok=True)
json.dump({'categories': [{'slug': c['id'], 'title': c['title']} for c in _seed['categories']],
           'products': [{k: p.get(k) for k in ('id','title','category','seller','price','image','gallery','ready','material','color','style','width','height','depth','stock','sku','status','description','seoTitle','seoDescription','seoKeyword')} for p in _seed['products']]},
          open(os.path.join(root, 'src', 'dev', 'sample-catalog.json'), 'w', encoding='utf8'), ensure_ascii=False, indent=1)
print('ok', len(seen), 'عکس،', len(pages), 'صفحه')

# ایمن‌سازی خروجی (XSS) به‌عنوان آخرین مرحله
import subprocess
subprocess.check_call([sys.executable, os.path.join(root, 'scripts', 'harden-output.py')])
