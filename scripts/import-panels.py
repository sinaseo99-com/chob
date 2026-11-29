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
function serverError(f,res,fallback){const e=res.data?.error||{};const map={sku:'sku',slug:'seoSlug',category:'category',seller:'seller',stock:'stock',onHand:'stock',seenOnHand:'stock',price:'price',title:'title',material:'material',width:'width',height:'height',depth:'depth'};if(res.status===401){location.href='/login?return='+encodeURIComponent(location.pathname+location.search);return}if(Array.isArray(e.issues)&&e.issues.length){markErrors(f,e.issues.map(i=>[map[i.field]||i.field,i.message]),'برای انتشار یا ارسال برای بررسی، این موارد را کامل کن:');return}const fld=e.field||(e.fields||[])[0];const name=map[String(fld).split('.')[0]];if(name&&$('[name='+name+']',f)){markErrors(f,[[name,e.message||'مقدار معتبر نیست.']]);return}toast(e.message||fallback||'ذخیره انجام نشد؛ دوباره تلاش کن.')}
function clearErrors(f){$$('[aria-invalid="true"]',f).forEach(e=>{e.removeAttribute('aria-invalid');e.removeAttribute('aria-describedby')});$$('.field-error',f).forEach(x=>{if(x.id&&x.id.endsWith('-error')||x.dataset.live)x.textContent=''});const o=$('[data-form-error]',f);if(o)o.textContent=''}
function openTabOf(e){const p=e.closest('[role=tabpanel]');if(p&&p.hidden){const t=document.getElementById('tab-'+p.id);if(t)t.click()}return p?(document.getElementById('tab-'+p.id)?.textContent||'').trim():''}
function markErrors(f,list,prefix){clearErrors(f);const msgs=[];let first=null;for(const [name,msg] of list){const e=[...f.elements].find(x=>x.name===name);if(!e){msgs.push(msg);continue}const tab=openTabOf(e);e.setAttribute('aria-invalid','true');let span=document.getElementById(name+'-error');if(!span){span=document.createElement('span');span.className='field-error';span.id=name+'-error';span.dataset.live='1';span.setAttribute('aria-live','polite');e.insertAdjacentElement('afterend',span)}span.textContent=msg;e.setAttribute('aria-describedby',span.id);msgs.push(msg+(tab?' (تب «'+tab+'»)':''));if(!first)first=e}let out=$('[data-form-error]',f);if(!out){out=document.createElement('p');out.className='field-error';out.dataset.formError='';out.setAttribute('role','alert');f.append(out)}out.textContent=(prefix?prefix+' ':'')+msgs.join('؛ ');toast(msgs[0]||'خطا');if(first){openTabOf(first);first.focus();first.scrollIntoView({block:'center'})}return false}
function mapServerSeller(s){const t=s.terms||{},c=t.commission||{},d=t.deposit||{},own=s.kind==='platform';return{id:s.slug,uuid:s.id,name:s.name,city:s.city,status:s.status,own,commission_bp:own?0:(c.source==='custom'||c.source==='custom_zero'?c.bp:null),deposit:!!d.enabled,depositRateOverride:d.source==='custom'?d.bp/100:null,rate:d.bp==null?0:d.bp/100,shipping:s.shippingRial,subscription:own?'exempt':t.subscription,initial:(s.name||'ف')[0]}}
function applyServerSellers(){const ps=window.PanelServer;if(!ps||!ps.sellers)return;const bySlug=new Map(ps.sellers.map(x=>[x.slug,x]));db.sellers=ps.sellers.map(mapServerSeller).concat(SEED.sellers.filter(x=>!bySlug.has(x.id)).map(x=>({...x,local:true})));const d=ps.defaults||{};if(d.commissionBp!=null)db.settings.commissionDefault=d.commissionBp;if(d.depositBp!=null)db.settings.depositDefault=d.depositBp/100}
async function sellerSave(f,s,url,body,after){const btn=$('button[type=submit]',f);if(btn)btn.disabled=true;try{if(s.local||!s.uuid){markErrors(f,[['name','این فروشنده فقط نمونهٔ محلی است و در سرور وجود ندارد؛ چیزی ذخیره نشد.']]);return}const res=await API(url,{method:'PATCH',body:JSON.stringify(body)});if(res.status===401){location.href='/login?return='+encodeURIComponent(location.pathname+location.search);return}if(!res.ok){const e=res.data?.error||{};const map={name:'name',city:'city',shippingRial:'shipping',status:'status',subscription:'subscription'};const fld=(e.issues&&e.issues[0]?.field)||e.field;markErrors(f,[[map[fld]||'name',e.message||'ذخیره انجام نشد؛ دوباره تلاش کن.']]);return}clearErrors(f);const ns=res.data.seller;const i=db.sellers.findIndex(x=>x.id===s.id);if(i>=0)db.sellers[i]={...db.sellers[i],...mapServerSeller(ns)};if(window.PanelServer&&window.PanelServer.sellers){const k=window.PanelServer.sellers.findIndex(x=>x.id===ns.id);if(k>=0)window.PanelServer.sellers[k]=ns}persist('ذخیره فروشنده',ns.name);const msg=$('.save-state',f);if(msg)msg.textContent='در سرور ذخیره شد · '+dateLabel();toast('در سرور ذخیره شد');if(after)after()}catch{toast('ارتباط با سرور برقرار نشد؛ چیزی ذخیره نشد.')}finally{if(btn)btn.disabled=false}}
function putLocal(saved){const i=db.products.findIndex(x=>x.id===saved.id);if(i>=0)db.products[i]=saved;else db.products.unshift(saved)}
async function serverSaveProduct(f,old,obj,v){const btn=$('button[type=submit]',f);if(btn)btn.disabled=true;try{const rows=$$('.variant-table tbody tr',f);const variants=rows.map(tr=>{const price=norm($('[name^=variant-price-]',tr)?.value||'');return{...(tr.dataset.variantId?{id:tr.dataset.variantId}:{}),name:($('[name^=variant-name-]',tr)?.value||'تنوع').trim()||'تنوع',sku:($('[name^=variant-sku-]',tr)?.value||'').trim(),onHand:Number(norm($('[name^=variant-stock-]',tr)?.value||'0')),...(tr.dataset.variantId?{seenOnHand:Number(tr.dataset.seenOnHand)}:{}),price:price&&price!=='0'?price:null}});const img=v.image||old?.image||'cream-sofa';const extra={};EXTRA_KEYS.forEach(k=>{if(!(k in v))return;const x=v[k];if(typeof x==='boolean'){if(x)extra[k]=true}else{const t=String(x??'').slice(0,2000);if(t!=='')extra[k]=t}});const body={title:v.title.trim(),category:v.category,status:v.status,price:norm(v.price),sku:v.sku.trim(),onHand:Number(norm(v.stock)),...(old?{seenOnHand:old.baseOnHand}:{}),image:img,gallery:[img,...((old&&old.gallery)||[]).filter(x=>x!==img)].slice(0,12),style:old?.style||'modern',material:(v.material||'').trim(),color:obj.color||'',width:Number(norm(v.width))||0,height:Number(norm(v.height))||0,depth:Number(norm(v.depth))||0,ready:v.supply==='ready',description:v.description||'',seoTitle:v.seoTitle||'',seoDescription:v.seoDescription||'',seoKeyword:v.seoKeyword||'',variants,extra};if(old){body.version=old.version}else{if(!C.seller)body.seller=v.seller;f.dataset.idem=f.dataset.idem||(crypto.randomUUID().replace(/-/g,''));body.idempotencyKey=f.dataset.idem;const sl=norm(v.seoSlug||'');if(/^[a-z0-9]+(-[a-z0-9]+)*$/.test(sl)&&sl.length<=80)body.slug=sl}const res=await API(old?'/api/panel/products/'+encodeURIComponent(old.id):'/api/panel/products',{method:old?'PATCH':'POST',body:JSON.stringify(body)});if(!res.ok){serverError(f,res);return}const saved=res.data.product;putLocal(saved);persist('ذخیره product',saved.title);toast(saved.status!==v.status&&v.status==='published'?'ذخیره شد؛ انتشار پس از تأیید مدیر انجام می‌شود':'ذخیره شد');if(!old){location.href=path((C.seller?'panel':'admin')+'/products/edit','id='+encodeURIComponent(saved.id))}else{f.dataset.id=saved.id;const st=$('[name=status]',f);if(st)st.value=saved.status;fillVariants(f,saved);const pf=$('[name=price]',f);if(pf)pf.value=saved.basePrice;const sf=$('[name=stock]',f);if(sf)sf.value=saved.baseOnHand;const msg=$('.save-state',f);if(msg)msg.textContent='ذخیره شد · '+dateLabel()}}catch{toast('ارتباط با سرور برقرار نشد؛ چیزی ذخیره نشد.')}finally{if(btn)btn.disabled=false}}
async function inventorySaveServer(b){const slug=b.dataset.inventorySave,sku=b.dataset.sku,i=$('[data-stock="'+slug+'"][data-sku="'+sku+'"]');if(!i)return;if(!validInteger(i.value)||Number(norm(i.value))>1000000){toast('موجودی باید عدد صحیح معتبر باشد.');i.focus();return}b.disabled=true;try{const res=await API('/api/panel/products/'+encodeURIComponent(slug)+'/stock',{method:'PUT',body:JSON.stringify({sku,onHand:Number(norm(i.value)),seenOnHand:Number(i.dataset.seen)})});if(!res.ok){const e=res.data?.error||{};if(res.status===401){location.href='/login?return='+encodeURIComponent(location.pathname+location.search);return}toast(res.status===409?(e.message||'موجودی تغییر کرده است؛ صفحه را تازه کن.'):(e.message||'ذخیره انجام نشد.'));return}putLocal(res.data.product);const el=i.closest('[data-table]');if(el)renderTable(el);toast('موجودی ذخیره شد')}catch{toast('ارتباط با سرور برقرار نشد؛ چیزی ذخیره نشد.')}finally{b.disabled=false}}
async function bulkProducts(el,ids,target){const s=tableStates.get(el);let ok=0,bad=0;for(const id of ids){const p=db.products.find(x=>x.id===id);if(!p||(C.seller&&p.seller!==MY))continue;const res=await API('/api/panel/products/'+encodeURIComponent(id)+'/status',{method:'POST',body:JSON.stringify({status:target,version:p.version})});if(res.ok){putLocal(res.data.product);ok++}else bad++}persist('عملیات گروهی','products',target);s.selected.clear();renderTable(el);toast(bad?fa(ok)+' مورد به‌روز شد، '+fa(bad)+' مورد انجام نشد (نسخه قدیمی یا دسترسی).':'وضعیت ردیف‌های انتخاب‌شده در سرور به‌روز شد')}
async function importProductsServer(valid,btn){let ok=0,bad=0;for(const r of valid){const v=r.data;const body={title:v.title,category:'sofa',status:'draft',price:norm(v.price),sku:v.sku,onHand:Number(norm(v.stock)),material:'نیازمند تکمیل',color:'نیازمند تکمیل',description:'',...(C.seller?{}:{seller:v.seller}),idempotencyKey:('imp'+Date.now()+'x'+r.line+Math.random().toString(36).slice(2,8)).slice(0,60)};const res=await API('/api/panel/products',{method:'POST',body:JSON.stringify(body)});if(res.ok){putLocal(res.data.product);ok++}else bad++}persist('درون‌ریزی',fa(ok)+' محصول');importRows=[];if(btn)btn.disabled=true;$('[data-import-summary]').textContent=fa(ok)+' محصول پیش‌نویس در سرور ذخیره شد'+(bad?'؛ '+fa(bad)+' ردیف رد شد (SKU تکراری یا فروشندهٔ نامعتبر).':'.');toast(ok?'ردیف‌های معتبر ذخیره شدند':'هیچ ردیفی ذخیره نشد')}

function applyServerOrders(){const PAYMAP={unpaid:'pending',deposit_paid:'deposit',paid:'paid',refunded:'refunded'},FULMAP={new:'new',processing:'making',ready:'ready',cancelled:'cancelled'},SHIPMAP={not_shipped:'pending',shipped:'shipped',delivered:'delivered'};const ps=window.PanelServer;if(!ps||!ps.orders)return;const bySeller=new Map((ps.sellers||[]).map(x=>[x.id,x.slug])),imgOf=slug=>(db.products.find(p=>p.id===slug)||{}).image||'cream-sofa';db.orders=ps.orders.map(o=>{const created=new Date(String(o.createdAt).replace(' ','T')+(String(o.createdAt).includes('Z')?'':'Z')),groups=o.groups.map(g=>({id:g.number,seller:bySeller.get(g.seller.id)||g.seller.id,goods:g.subtotal,shipping:g.shipping,discount:'0',commission_bp:g.commission?g.commission.bp:0,commission:g.commission?g.commission.rial:'0',mode:g.deposit&&g.deposit.enabled?'deposit':'full',payment:PAYMAP[g.paymentStatus]||g.paymentStatus,processing:o.status==='placed'?(FULMAP[g.fulfillmentStatus]||g.fulfillmentStatus):o.status,shipment:SHIPMAP[g.shippingStatus]||g.shippingStatus,paid:g.paymentStatus==='paid'?g.total:g.paymentStatus==='deposit_paid'&&g.deposit?g.deposit.rial:'0',lines:g.items.map(i=>({id:i.product,title:i.title,image:imgOf(i.product),qty:i.qty,price:i.unitPrice,color:i.variant||''}))}));const a=o.address||{};return{id:o.number,uuid:o.id,server:true,date:new Intl.DateTimeFormat('fa-IR',{dateStyle:'short',timeZone:'Asia/Tehran'}).format(created),dayAgo:Math.max(0,Math.floor((Date.now()-created.getTime())/864e5)),customer:'',buyer:a.recipient||'—',city:a.city||'',payment:o.paymentStatus?PAYMAP[o.paymentStatus]||o.paymentStatus:'pending',total:o.total||'0',paid:'0',remaining:o.total||'0',groups,notes:[]}})}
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

sub("function markError(f,name,msg){const e=[...f.elements].find(x=>x.name===name);if(e){e.setAttribute('aria-invalid','true');e.focus()}let out=$('[data-form-error]',f)||$('.save-state',f);if(!out){out=document.createElement('p');out.className='field-error';out.setAttribute('role','alert');f.append(out)}out.textContent=msg;toast(msg);return false}",
    "function markError(f,name,msg){return markErrors(f,[[name,msg]])}")
sub("$$('form[data-form]').forEach(f=>{const key=f.dataset.form;", "$$('form[data-form]').forEach(f=>{const key=f.dataset.form;if(key==='product')f.noValidate=true;")
sub("if(key==='product'){if(!validInteger(v.price,false))return markError(f,'price','قیمت باید یک عدد صحیح مثبت به ریال باشد.');if(!validInteger(v.stock)||Number(norm(v.stock))>1000000)return markError(f,'stock','موجودی باید عدد صحیح صفر یا بیشتر باشد.');",
    "if(key==='product'){const full=['published','pending'].includes(v.status),iss=[];const pr=norm(v.price);if(pr!==''&&pr!=='0'&&!validInteger(v.price,false))iss.push(['price','قیمت باید یک عدد صحیح مثبت به ریال باشد.']);else if(full&&(pr===''||pr==='0'))iss.push(['price','قیمت را وارد کن.']);if(norm(v.stock)!==''&&(!validInteger(v.stock)||Number(norm(v.stock))>1000000))iss.push(['stock','موجودی باید عدد صحیح صفر یا بیشتر باشد.']);if(full){if(!(v.sku||'').trim())iss.push(['sku','SKU واقعی محصول را وارد کن.']);if(!(v.material||'').trim())iss.push(['material','متریال را وارد کن.']);[['width','عرض'],['height','ارتفاع'],['depth','عمق']].forEach(([k,l])=>{if(!(Number(norm(v[k]))>0))iss.push([k,l+' را (بیشتر از صفر) وارد کن.'])})}if(iss.length)return markErrors(f,iss,full?'برای انتشار یا ارسال برای بررسی، این موارد را کامل کن:':'');")
sub("p.seller===owner&&p.sku===v.sku.trim()))return markError(f,'sku'","v.sku.trim()&&p.seller===owner&&p.sku===v.sku.trim()))return markError(f,'sku'")
sub("stock:r.baseOnHand??r.stock,","stock:r.baseOnHand??r.stock,sku:/^DRAFT-/.test(r.sku||'')?'':r.sku,")

sub("if(window.PanelServer)db.products=clone(window.PanelServer.products);", "if(window.PanelServer){db.products=clone(window.PanelServer.products);applyServerSellers();applyServerOrders()}")
# سفارش‌های واقعی (سرور): خواندنی؛ تغییر مرحلهٔ آماده‌سازی/ارسال تا تحویل بعدی به سرور وصل نیست و صادقانه غیرفعال می‌ماند
sub("const controls=`<div class=\"order-status\">", "const controls=o.server?`<div class=\"order-status\">${pill(g.payment)}${pill(g.processing)}${pill(g.shipment,g.shipment==='pending'?'ارسال‌نشده':null)}</div><p class=\"small muted\" data-server-order-note>تغییر مرحلهٔ آماده‌سازی و ثبت اطلاعات ارسال در تحویل بعدی به سرور وصل می‌شود؛ فعلاً این سفارش فقط خواندنی است.</p>`:`<div class=\"order-status\">", 1)
# صادقانه‌بودن پیام ذخیرهٔ محلی (فرم‌هایی که هنوز به سرور وصل نیستند)
sub("function saved(f,text='تغییرات در همین مرورگر ذخیره شد')", "function saved(f,text='فقط پیش‌نمایش محلی ثبت شد؛ به سرور ارسال نشد')")
# مدیر: جزئیات فروشنده
sub("if(key==='seller-detail'){const s=sBy(f.dataset.id);", "if(key==='seller-detail'){const s=sBy(f.dataset.id);if(s.local)return markError(f,'name','این فروشنده فقط نمونهٔ محلی است و در سرور وجود ندارد؛ چیزی ذخیره نشد.');if(!(v.name||'').trim()||v.name.trim().length<2)return markError(f,'name','نام فروشگاه را کامل بنویس.');if(!s.own&&v.subscription==='exempt')return markError(f,'subscription','معافیت اشتراک فقط برای فروشگاه خود سایت است.');")
sub("Object.assign(s,{name:v.name,city:v.city,status:v.status,commission_bp:s.own?0:v.commissionMode==='default'?null:rate,deposit:s.own?false:!!v.deposit,depositRateOverride:v.depositMode==='default'?null:dep,subscription:s.own?'exempt':v.subscription});saved(f);renderSeller();return}",
    "(async()=>{const prof={name:v.name.trim(),city:(v.city||'').trim()||s.city};if(!s.own){prof.status=v.status;prof.subscription=v.subscription}await sellerSave(f,s,'/api/admin/sellers/'+s.uuid+'/profile',prof,null);if(f.querySelector('[aria-invalid=true]'))return;if(!s.own){const t={commission:v.commissionMode==='default'?{mode:'default'}:{mode:'custom',bp:rate},deposit:{enabled:!!v.deposit,...(v.depositMode==='custom'?{mode:'custom',bp:Math.round(dep*100)}:{mode:'default'})}};await sellerSave(f,s,'/api/admin/sellers/'+s.uuid+'/terms',t,null)}renderSeller()})();return}")
# فروشنده: پروفایل و تنظیمات ارسال
sub("if(key==='seller-settings'){const s=sBy(MY),d=Number(norm(v.depositRate));", "if(key==='seller-settings'){const s=sBy(MY),d=Number(norm(v.depositRate));if(!!v.deposit!==!!s.deposit||(v.depositMode==='custom'?d:null)!==(s.depositRateOverride??null))return markError(f,'deposit','بیعانه و درصد آن را فقط مدیر پلتفرم تغییر می‌دهد؛ این مقدار ذخیره نشد.');")
sub("Object.assign(s,{deposit:!!v.deposit,depositRateOverride:v.depositMode==='custom'?d:null,shipping:norm(v.shipping)})}", "sellerSave(f,s,'/api/seller/'+s.uuid+'/profile',{shippingRial:norm(v.shipping)});return}")
sub("Object.assign(sBy(MY),{name:v.name,city:v.city})}", "{const s=sBy(MY);sellerSave(f,s,'/api/seller/'+s.uuid+'/profile',{name:v.name.trim(),city:(v.city||'').trim()||s.city});return}}")
# «در انتظار بررسی» وضعیتی در سرور ندارد
js = js.replace("['active','فعال'],['waiting','در انتظار بررسی'],['suspended','تعلیق‌شده']","['active','فعال'],['suspended','تعلیق‌شده']").replace("['active','فعال'],['waiting','در انتظار بررسی'],['suspended','تعلیق']","['active','فعال'],['suspended','تعلیق']").replace("['active','فعال'],['expired','منقضی'],['exempt','بدون اشتراک']","['active','فعال'],['expired','منقضی'],['none','اشتراک‌نشده'],['exempt','معاف (فقط فروشگاه خود سایت)']")
# فرم افزودن/ویرایش فروشنده در جدول: افزودن هنوز API ندارد
sub("if(['users','sellers'].includes(kind)&&v.name?.trim().length<3)return markError(f,'name','نام را کامل بنویس.');", "if(kind==='sellers'){const sr=row;if(!sr)return markError(f,'name','ساخت فروشندهٔ جدید هنوز به سرور وصل نیست؛ چیزی ذخیره نشد.');if(sr.local)return markError(f,'name','این فروشنده فقط نمونهٔ محلی است و در سرور وجود ندارد؛ چیزی ذخیره نشد.');if(v.name?.trim().length<2)return markError(f,'name','نام را کامل بنویس.');const body={name:v.name.trim(),city:(v.city||'').trim()||sr.city,...(sr.own?{}:{status:v.status})};API('/api/admin/sellers/'+sr.uuid+'/profile',{method:'PATCH',body:JSON.stringify(body)}).then(res=>{if(!res.ok){markErrors(f,[['name',res.data?.error?.message||'ذخیره انجام نشد.']]);return}Object.assign(sr,mapServerSeller(res.data.seller));persist('ویرایش فروشنده',sr.name);$('#app-dialog').close();renderTables();toast('در سرور ذخیره شد')}).catch(()=>toast('ارتباط با سرور برقرار نشد؛ چیزی ذخیره نشد.'));return false}if(['users'].includes(kind)&&v.name?.trim().length<3)return markError(f,'name','نام را کامل بنویس.');")
sub("const invalid=$(':invalid',f);if(invalid){const hidden", "const invalid=f.dataset.form==='product'?null:$(':invalid',f);if(invalid){const hidden")
sub("$$('[aria-invalid]',f).forEach(x=>x.removeAttribute('aria-invalid'));const v=fieldsObject(f),key=f.dataset.form;", "clearErrors(f);const v=fieldsObject(f),key=f.dataset.form;")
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

# ---- وصلهٔ «پنل زنده» (سفارش/مالی از سرور) روی app.js؛ ورود دوبارهٔ کیت آن را پاک نمی‌کند
import subprocess
subprocess.run([sys.executable, os.path.join(root, 'scripts', 'patch-panels-live.py')], check=True)
