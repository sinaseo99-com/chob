#!/usr/bin/env python3
"""وصلهٔ «پنل زنده» روی web/public/panels/app.js (خروجی import-panels.py).
بخش‌های مالی/سفارش به web/public/panels/live.js سپرده می‌شوند و داده از سرور می‌آید؛ نمونه‌های محلی دیگر جای دادهٔ واقعی نمی‌نشینند.
ایدمپوتنت است (نشانهٔ /*live-panels*/) و import-panels.py آن را در پایان اجرا می‌کند تا ورود دوبارهٔ کیت وصله‌ها را پاک نکند.
استفاده: python3 scripts/patch-panels-live.py"""
import os
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
path = os.path.join(root, 'web', 'public', 'panels', 'app.js')
js = open(path, encoding='utf8').read()
MARK = '/*live-panels*/'
if MARK in js:
    print('already patched'); raise SystemExit(0)
def sub(old, new, count=1):
    global js
    n = js.count(old); assert n == count, (old[:80], n); js = js.replace(old, new)

LIVE = "window.PanelLive&&window.PanelServer&&!window.PanelServer.demo"
# ۱) داده‌های مالی از سرور؛ تابع نگاشت
sub("function applyServerOrders(){", "function applyServerFinance(){const ps=window.PanelServer;if(!ps||ps.demo||!window.PanelLive)return;window.PanelLive.mapFinance(db,new Map((ps.sellers||[]).map(x=>[x.id,x.slug])))}\nfunction applyServerOrders(){")
sub("applyServerSellers();applyServerOrders()}", "applyServerSellers();applyServerOrders();applyServerFinance()}")
# ۲) ارقام مرسولهٔ سرور فقط از سرور (بدون محاسبهٔ مالی در مرورگر)
sub("paid:g.paymentStatus==='paid'?g.total:g.paymentStatus==='deposit_paid'&&g.deposit?g.deposit.rial:'0',lines:", "paid:g.paid,srv:{total:g.total,commission:g.commission?g.commission.rial:'0',due:g.due,net:g.expectedNet,paid:g.paid},lines:")
sub("function groupMoney(g){", "function groupMoney(g){if(g.srv){const goods=BigInt(g.goods)-BigInt(g.discount||0),shipping=BigInt(g.shipping);return {goods,shipping,total:BigInt(g.srv.total),commission:BigInt(g.srv.commission),paid:BigInt(g.srv.paid),remaining:BigInt(g.srv.due),net:BigInt(g.srv.net)}}")
# ۳) رندرهای سفارش/دفتر/تسویه به live.js
sub("function renderOrder(){const root=$('[data-order-detail]');if(!root)return;", "function renderOrder(){const root=$('[data-order-detail]');if(!root)return;if("+LIVE+"){window.PanelLive.renderOrder();return}")
sub("function renderLedger(){const el=$('[data-ledger-detail]');if(!el)return;", "function renderLedger(){const el=$('[data-ledger-detail]');if(!el)return;if("+LIVE+"){window.PanelLive.renderLedger(db);return}")
sub("function renderSettlement(){const el=$('[data-settlement-detail]');if(!el)return;", "function renderSettlement(){const el=$('[data-settlement-detail]');if(!el)return;if("+LIVE+"){window.PanelLive.renderSettlement();return}")
# ۴) جدول تسویه: ستون‌ها و وضعیت‌های واقعی؛ شناسهٔ کوتاه نمایشی
sub("settlements:{rows:()=>db.settlements,cols:[['id','شناسه','settlement'],['seller','فروشنده','seller'],['period','دوره'],['gross','فروش','money'],['commission','کمیسیون','money'],['payable','قابل بررسی','money'],['status','وضعیت','status']],tabs:['all','ready','approved','demo-recorded']}",
    "settlements:{rows:()=>db.settlements,cols:[['id','شناسه','settlement'],['seller','فروشنده','seller'],['period','تاریخ ثبت'],['payable','مبلغ','money'],['status','وضعیت','status']],tabs:['all','requested','approved','needs_review','settled','rejected']}")
sub("'seller-settlements':{rows:()=>db.settlements.filter(x=>x.seller===MY),cols:[['id','شناسه','sellerSettlement'],['period','دوره'],['gross','فروش','money'],['commission','کمیسیون','money'],['payable','قابل بررسی','money'],['status','وضعیت','status']],tabs:['all','ready','approved','demo-recorded']}",
    "'seller-settlements':{rows:()=>db.settlements.filter(x=>x.seller===MY),cols:[['id','شناسه','sellerSettlement'],['period','تاریخ ثبت'],['payable','مبلغ','money'],['status','وضعیت','status']],tabs:['all','requested','approved','needs_review','settled','rejected']}")
sub("ledger:{rows:()=>db.ledger,cols:[['id','سند','ledger'],['date','تاریخ'],['order','سفارش']", "ledger:{rows:()=>db.ledger,cols:[['id','سند','ledger'],['date','تاریخ'],['kind','نوع'],['order','سفارش']")
sub("if(kind==='ledger')return link(v,'admin/finance/ledger/detail',v);", "if(kind==='ledger')return link(row.label||v,'admin/finance/ledger/detail',v);")
sub("if(kind==='sellerLedger')return `<button class=\"text-link\" data-seller-ledger=\"${row.id}\">${row.id}</button>`;", "if(kind==='sellerLedger')return `<button class=\"text-link\" data-seller-ledger=\"${row.id}\">${esc(row.label||row.id)}</button>`;")
sub("if(kind==='settlement')return link(v,'admin/finance/settlements/detail',v);", "if(kind==='settlement')return link(row.label||v,'admin/finance/settlements/detail',v);")
sub("if(kind==='sellerSettlement')return `<button class=\"text-link\" data-seller-settlement=\"${row.id}\">${row.id}</button>`;", "if(kind==='sellerSettlement')return `<button class=\"text-link\" data-seller-settlement=\"${row.id}\">${esc(row.label||row.id)}</button>`;")
sub("const s=db.settlements.find(x=>x.id===b.dataset.sellerSettlement&&x.seller===MY);if(s)openDialog('جزئیات تسویه',settlementBody(s))", "if("+LIVE+"){window.PanelLive.sellerSettlementDialog(b.dataset.sellerSettlement)}else{const s=db.settlements.find(x=>x.id===b.dataset.sellerSettlement&&x.seller===MY);if(s)openDialog('جزئیات تسویه',settlementBody(s))}")
# ۵) برچسب/رنگ وضعیت‌های تسویه
sub("waiting:'در انتظار بررسی'};", "waiting:'در انتظار بررسی',requested:'درخواست‌شده',rejected:'ردشده',needs_review:'نیازمند بازبینی',settled:'پرداخت‌شده'};")
sub("['published','active','approved','paid','complete','delivered','demo-recorded'].includes(s)?'green':['pending','deposit','making','ready','waiting'].includes(s)?'orange':['failed','suspended','spam','cancelled','expired'].includes(s)", "['published','active','approved','paid','complete','delivered','demo-recorded','settled'].includes(s)?'green':['pending','deposit','making','ready','waiting','requested','needs_review'].includes(s)?'orange':['failed','suspended','spam','cancelled','expired','rejected'].includes(s)")
# ۶) KPI داشبورد: «آمادهٔ تسویه» از سرور
sub("eligible=db.settlements.filter(s=>(!C.seller||s.seller===MY)&&s.status!=='demo-recorded').reduce((n,s)=>n+BigInt(s.payable),0n)", "eligible=("+LIVE+")?BigInt(((window.PanelServer.finance||{}).settleable)||((window.PanelServer.finance||{}).settlementsInFlight)||0):db.settlements.filter(s=>(!C.seller||s.seller===MY)&&s.status!=='demo-recorded').reduce((n,s)=>n+BigInt(s.payable),0n)")
# ۷) مقداردهی کاشی‌های مالی و پیش‌نمایش بعد از رندر اولیه
sub("palette();refreshKPIs();drawCharts();", "palette();refreshKPIs();drawCharts();if(window.PanelLive&&window.PanelServer&&!window.PanelServer.demo){window.PanelLive.stats();window.PanelLive.mountPreview();window.PanelLive.identity()}")
js = js.replace("(()=>{'use strict';", "(()=>{'use strict';"+MARK, 1)
assert MARK in js
open(path, 'w', encoding='utf8').write(js)
print('patched')
