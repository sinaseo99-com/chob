/* پنل‌های مدیر/فروشنده: بخش‌های «زنده». همهٔ ارقام و وضعیت‌ها از سرور می‌آیند؛ هیچ محاسبهٔ مالی یا ذخیرهٔ محلی در مرورگر نیست.
   این فایل بعد از data.js و قبل از app.js بارگذاری می‌شود و window.PanelLive را می‌سازد؛ app.js فقط render را به آن می‌سپارد. */
(() => {
  'use strict';
  const PS = window.PanelServer, C = window.PANEL_CONFIG;
  if (!PS || PS.demo) return; // حالت نمایشی: رفتار قدیمی (با برچسب «نمونه») بدون تغییر
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = (x) => String(x ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fa = (x) => new Intl.NumberFormat('fa-IR').format(x);
  // نمایش ریال به‌صورت تومان (فقط قالب‌بندی؛ جمع/تفریق مالی همیشه در سرور است)
  const money = (x) => { const n = BigInt(x || 0), a = n < 0n ? -n : n; return (n < 0n ? '−' : '') + fa(a / 10n) + (a % 10n ? '٫' + fa(a % 10n) : '') + ' <small class="unit">تومان</small>'; };
  const toRial = (toman) => { const t = String(toman).replace(/[۰-۹]/g, (c) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(c)).replace(/[,٬\s]/g, ''); return /^[1-9]\d{0,16}$/.test(t) ? t + '0' : null; };
  const when = (v) => { if (!v) return '—'; const d = new Date(String(v).replace(' ', 'T') + (/[zZ]|[+-]\d\d:?\d\d$/.test(String(v)) ? '' : 'Z')); return isNaN(d) ? '—' : new Intl.DateTimeFormat('fa-IR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Tehran' }).format(d); };
  const key = () => (crypto.randomUUID ? crypto.randomUUID().replace(/-/g, '') : String(Date.now()) + Math.random().toString(36).slice(2, 12));
  const ico = (n) => `<svg class="icon" aria-hidden="true"><use href="#i-${n}"></use></svg>`;
  const query = new URLSearchParams(location.search);

  const L = {
    pay: { unpaid: 'پرداخت‌نشده', deposit_paid: 'بیعانه پرداخت‌شده', paid: 'پرداخت کامل', refunded: 'بازپرداخت‌شده', partially_refunded: 'بازپرداخت جزئی' },
    ful: { new: 'جدید', processing: 'در حال آماده‌سازی', ready: 'آماده ارسال', cancelled: 'لغوشده' },
    ship: { not_shipped: 'ارسال‌نشده', shipped: 'ارسال‌شده', delivered: 'تحویل‌شده' },
    ret: { requested: 'درخواست‌شده', approved: 'تأییدشده', rejected: 'ردشده', received: 'دریافت‌شده', closed: 'بسته‌شده' },
    pm: { pending: 'در انتظار', succeeded: 'موفق', failed: 'ناموفق', unknown: 'نامشخص', expired: 'منقضی', cancelled: 'لغوشده' },
    pk: { deposit: 'بیعانه', full: 'کامل', remaining: 'مانده' },
    st: { requested: 'درخواست‌شده', approved: 'تأییدشده', rejected: 'ردشده', paid: 'پرداخت‌شده', needs_review: 'نیازمند بازبینی' },
    acc: { gateway_funds: 'وجه نزد درگاه', seller_payable: 'بدهی به فروشنده', platform_commission: 'کمیسیون پلتفرم', unapplied_funds: 'وجه اعمال‌نشده' },
    kind: { payment: 'پرداخت', refund: 'بازپرداخت', payout: 'تسویه با فروشنده', unapplied_return: 'بازگشت وجه اعمال‌نشده' },
    order: { placed: 'ثبت‌شده', cancelled: 'لغوشده', expired: 'منقضی', completed: 'تکمیل' },
  };
  const tone = (s) => (['paid', 'succeeded', 'delivered', 'approved', 'closed', 'received'].includes(s) ? 'green' : ['unpaid', 'pending', 'requested', 'processing', 'ready', 'shipped', 'deposit_paid', 'needs_review', 'unknown', 'new'].includes(s) ? 'orange' : ['failed', 'cancelled', 'rejected', 'expired', 'refunded'].includes(s) ? 'red' : 'gray');
  const pill = (map, s) => `<span class="pill ${tone(s)}">${esc((L[map] || {})[s] || s)}</span>`;
  const card = (title, body, cls = '') => `<section class="card ${cls}"><div class="card-head"><h2>${title}</h2></div><div class="card-body">${body}</div></section>`;
  const dl = (rows) => '<dl class="detail-list">' + rows.map(([t, v]) => `<dt>${t}</dt><dd>${v}</dd>`).join('') + '</dl>';
  const btn = (label, attrs = '', cls = 'secondary sm') => `<button type="button" class="btn ${cls}" ${attrs}>${label}</button>`;
  let fc = 0;
  const field = (label, name, value = '', type = 'text', opts = null, extra = '') => {
    const id = 'lv-' + name + '-' + (++fc); let x = `<label for="${id}">${label}</label>`;
    if (type === 'select') x += `<select id="${id}" name="${name}" ${extra}>${opts.map(([v, t]) => `<option value="${esc(v)}" ${String(value) === String(v) ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>`;
    else if (type === 'textarea') x += `<textarea id="${id}" name="${name}" ${extra}>${esc(value)}</textarea>`;
    else x += `<input id="${id}" name="${name}" type="${type}" value="${esc(value)}" ${extra}>`;
    return `<div class="field">${x}</div>`;
  };
  const formVals = (f) => Object.fromEntries(new FormData(f).entries());

  async function api(method, url, body) {
    try {
      const r = await fetch(url, { method, credentials: 'same-origin', headers: { 'content-type': 'application/json', 'x-requested-with': 'khanehara' }, body: body === undefined ? undefined : JSON.stringify(body) });
      if (r.status === 401) { location.href = '/login?return=' + encodeURIComponent(location.pathname + location.search); return { ok: false, status: 401, data: {} }; }
      const data = await r.json().catch(() => ({}));
      return { ok: r.ok, status: r.status, data };
    } catch { return { ok: false, status: 0, data: { error: { message: 'ارتباط با سرور برقرار نشد؛ چیزی تغییر نکرد.' } } }; }
  }
  const errText = (r) => (r.data && r.data.error && r.data.error.message) || (r.status === 0 ? 'ارتباط با سرور برقرار نشد؛ چیزی تغییر نکرد.' : 'عملیات انجام نشد (' + r.status + ').');
  let toastTimer;
  const toast = (t) => { $('.toast')?.remove(); const e = document.createElement('div'); e.className = 'toast'; e.setAttribute('role', 'status'); e.innerHTML = ico('check') + `<span>${esc(t)}</span>`; document.body.append(e); clearTimeout(toastTimer); toastTimer = setTimeout(() => e.remove(), 4600); };
  const dialog = (title, body) => { $('#dialog-title').textContent = title; $('#dialog-body').innerHTML = body; const d = $('#app-dialog'); if (!d.open) d.showModal(); };
  const closeDialog = () => { const d = $('#app-dialog'); if (d.open) d.close(); };
  const setErr = (f, msg) => { const e = $('[data-form-error]', f); if (e) { e.textContent = msg; e.hidden = !msg; } else if (msg) toast(msg); };

  /* ───────────── بارگیری داده (قبل از app.js) ───────────── */
  async function load() {
    const isAdmin = !C.seller;
    const [led, sum, set] = await Promise.all([
      api('GET', '/api/finance/ledger'), api('GET', '/api/finance/summary'),
      api('GET', isAdmin ? '/api/admin/settlements' : '/api/seller/settlements'),
    ]);
    PS.ledger = led.ok ? led.data.entries : []; PS.finance = sum.ok ? sum.data : null; PS.settlements = set.ok ? set.data.settlements : [];
    PS.financeError = [led, sum, set].find((r) => !r.ok) ? errText([led, sum, set].find((r) => !r.ok)) : '';
  }

  /* ───────────── خلاصه‌های مالی (کاشی‌های بالای صفحه) ───────────── */
  const metric = (label, value, hint = '', mark = 'neutral') => `<article class="metric"><div class="metric-label">${label}<span class="metric-mark ${mark}">${ico('chart')}</span></div><strong>${value}</strong>${hint ? `<p>${hint}</p>` : ''}</article>`;
  function stats() {
    const holder = $('.grid3.mb'); const f = PS.finance; if (!holder || !$('[data-table="ledger"],[data-table="settlements"],[data-table="seller-ledger"],[data-table="seller-settlements"]')) return;
    if (PS.financeError || !f) { holder.innerHTML = `<div class="alert bad" role="alert" style="grid-column:1/-1">${esc(PS.financeError || 'خلاصهٔ مالی در دسترس نیست.')}</div>`; return; }
    if (f.scope === 'seller') {
      holder.className = 'grid4 mb';
      holder.innerHTML = metric('در انتظار آزادسازی', money(f.held), 'مرسوله‌هایی که هنوز شرایط تسویه را ندارند', 'orange') + metric('قابل تسویه', money(f.settleable), 'در صورت مجاز بودن تسویه', 'green')
        + metric('در جریان تسویه', money(f.inFlight), 'درخواست‌شده یا تأییدشده') + metric('پرداخت‌شده', money(f.paidOut), 'مجموع تسویه‌های پرداخت‌شده') + (BigInt(f.debt) > 0n ? metric('بدهی به پلتفرم', money(f.debt), 'ناشی از بازپرداخت پس از تسویه', 'red') : '');
    } else {
      holder.className = 'grid4 mb';
      holder.innerHTML = metric('وجه نزد درگاه', money(f.gatewayFunds), 'مانده حساب درگاه در دفتر') + metric('بدهی به فروشندگان', money(f.sellerPayable), 'مانده حساب فروشندگان', 'orange') + metric('کمیسیون پلتفرم', money(f.platformCommission), 'ثبت‌شده در دفتر', 'green')
        + metric('وجه اعمال‌نشده', money(f.unappliedFunds), fa(f.unappliedPayments) + ' پرداخت منتظر تعیین تکلیف', f.unappliedPayments ? 'red' : 'neutral') + metric('در جریان تسویه', money(f.settlementsInFlight), fa(f.settlementsNeedingReview) + ' مورد نیازمند بازبینی') + metric('تسویه‌شده', money(f.settlementsPaid), f.balanced ? 'دفتر کل متوازن است' : 'هشدار: دفتر متوازن نیست', f.balanced ? 'neutral' : 'red');
    }
  }

  /* ───────────── نگاشت به قالب جدول‌های app.js ───────────── */
  function mapFinance(db, sellersById) {
    const slugOf = (id) => sellersById.get(id) || id;
    db.ledger = (PS.ledger || []).map((e) => {
      const sid = (e.lines.find((l) => l.sellerId) || {}).sellerId;
      return { id: e.id, label: 'سند ' + fa(e.seq), kind: L.kind[e.kind] || e.kind, date: when(e.createdAt), order: e.order || '—', seller: sid ? slugOf(sid) : '', debit: e.debit, credit: e.credit, amount: e.amount, description: (L.kind[e.kind] || e.kind) + (e.memo ? ' · ' + e.memo : ''),
        lines: e.lines.map((l) => ({ account: L.acc[l.account] || l.account, debit: l.debit, credit: l.credit })) };
    });
    db.settlements = (PS.settlements || []).map((s) => ({ id: s.id, label: s.id.slice(0, 8), seller: slugOf(s.sellerId), period: when(s.createdAt), gross: s.amount, commission: '0', payable: s.amount, status: s.status === 'paid' ? 'settled' : s.status, order: '' }));
  }

  /* ───────────── دفتر کل ───────────── */
  function renderLedger(db) {
    const el = $('[data-ledger-detail]'); if (!el) return;
    const d = db.ledger.find((x) => x.id === query.get('id')) || null;
    if (!d) { el.innerHTML = '<div class="empty">سند پیدا نشد.</div>'; return; }
    el.innerHTML = card('سند ' + esc(d.id.slice(0, 8)), `<p class="small">${esc(d.description)}</p><div class="table-wrap mt"><table><caption class="sr-only">ردیف‌های سند</caption><thead><tr><th>حساب</th><th>بدهکار</th><th>بستانکار</th></tr></thead><tbody>${d.lines.map((l) => `<tr><td>${esc(l.account)}</td><td class="num">${money(l.debit)}</td><td class="num">${money(l.credit)}</td></tr>`).join('')}</tbody></table></div><div class="detail-total"><span>جمع متوازن</span><span>${money(d.debit)}</span></div><p class="hint mt">مرجع سفارش: ${esc(d.order)} · ${esc(d.date)}</p>`);
  }

  /* ───────────── تسویه: جزئیات و اقدام‌ها ───────────── */
  async function renderSettlement() {
    const el = $('[data-settlement-detail]'); if (!el) return;
    const id = query.get('id'); if (!id) { el.innerHTML = '<div class="empty">شناسهٔ تسویه مشخص نیست.</div>'; return; }
    const r = await api('GET', '/api/settlements/' + encodeURIComponent(id));
    if (!r.ok) { el.innerHTML = `<div class="empty" role="alert">${esc(r.status === 404 ? 'تسویه پیدا نشد.' : errText(r))}</div>`; return; }
    const s = r.data.settlement, items = r.data.items;
    const acts = C.seller ? '<p class="small">بررسی و پرداخت با مدیر است.</p>' : actionsFor(s);
    el.innerHTML = `<div class="detail-layout"><div class="stack">${card('تسویه ' + esc(s.sellerName), dl([['وضعیت', pill('st', s.status)], ['مبلغ', money(s.amount)], ['ثبت', esc(when(s.createdAt))], ['فروشنده', esc(s.sellerName)], ['مهلت نگهداشت ثبت‌شده', s.holdDaysSnapshot == null ? '—' : fa(s.holdDaysSnapshot) + ' روز'],
      ...(s.status === 'needs_review' ? [['علت بازبینی', esc(s.staleReason || '—')]] : []), ...(s.status === 'rejected' ? [['دلیل رد', esc(s.rejectReason || '—')]] : []), ...(s.status === 'paid' ? [['مرجع پرداخت', `<bdi dir="ltr">${esc(s.payoutRef || '—')}</bdi>`], ['زمان پرداخت', esc(when(s.paidAt))]] : [])]))}
      ${card('مرسوله‌های داخل تسویه', items.length ? `<div class="table-wrap"><table><caption class="sr-only">مرسوله‌ها</caption><thead><tr><th>سفارش</th><th>مرسوله</th><th>مبلغ سهم فروشنده</th><th>وضعیت</th></tr></thead><tbody>${items.map((i) => `<tr><td>${esc(i.order)}</td><td>${esc(i.group)}</td><td class="num">${money(i.amount)}</td><td>${i.active ? 'فعال' : 'خارج‌شده'}</td></tr>`).join('')}</tbody></table></div>` : '<p class="small">مرسوله‌ای ثبت نشده است.</p>')}</div>
      <aside class="stack">${card('اقدام‌ها', acts + '<p class="hint mt">آداپتر پرداخت «sandbox» است: ثبت پرداخت فقط مرجع را در دفتر می‌نویسد و هیچ انتقال بانکی واقعی انجام نمی‌شود.</p>')}</aside></div>`;
  }
  function actionsFor(s) {
    if (s.status === 'requested') return btn('تأیید', `data-live-settle="approve" data-id="${s.id}"`, 'block') + btn('رد', `data-live-settle="reject" data-id="${s.id}"`, 'secondary block mt');
    if (s.status === 'approved') return btn('ثبت پرداخت (sandbox)', `data-live-settle="pay" data-id="${s.id}"`, 'block') + btn('رد', `data-live-settle="reject" data-id="${s.id}"`, 'secondary block mt');
    if (s.status === 'needs_review') return '<p class="small mb">مبلغ یا شرایط تغییر کرده است؛ باید رد شود تا فروشنده درخواست تازه ثبت کند.</p>' + btn('رد', `data-live-settle="reject" data-id="${s.id}"`, 'secondary block');
    return '<p class="small">این تسویه نهایی شده است.</p>';
  }
  async function settleAct(action, id) {
    if (action === 'approve') { const r = await api('POST', `/api/admin/settlements/${id}/approve`, {}); return done(r, 'تسویه تأیید شد.'); }
    const pay = action === 'pay';
    dialog(pay ? 'ثبت پرداخت تسویه (sandbox)' : 'رد تسویه', `<form data-live-form="settle-${action}" data-id="${id}">${pay ? field('مرجع پرداخت (شمارهٔ پیگیری)', 'payoutRef', '', 'text', null, 'required minlength="3" maxlength="80" dir="ltr"') : field('دلیل رد', 'reason', '', 'textarea', null, 'required minlength="5" maxlength="300"')}<p class="field-error mt" data-form-error role="alert" hidden></p><div class="dialog-actions"><button class="btn" type="submit">${pay ? 'ثبت پرداخت' : 'رد تسویه'}</button>${btn('انصراف', 'data-close-dialog')}</div></form>`);
  }
  function done(r, okMsg, f) {
    if (r.ok) { toast(okMsg); closeDialog(); renderSettlement(); return r; }
    const msg = errText(r) + (r.data && r.data.error && r.data.error.code === 'settlement_stale' ? ' — تسویه به «نیازمند بازبینی» رفت.' : '');
    if (f) setErr(f, msg); else toast(msg);
    if (r.status === 409) renderSettlement();
    return r;
  }

  async function sellerSettlementDialog(id) {
    const r = await api('GET', '/api/settlements/' + encodeURIComponent(id));
    if (!r.ok) { dialog('جزئیات تسویه', `<p role="alert">${esc(errText(r))}</p><div class="dialog-actions">${btn('بستن', 'data-close-dialog')}</div>`); return; }
    const s = r.data.settlement, items = r.data.items;
    dialog('جزئیات تسویه', dl([['وضعیت', pill('st', s.status)], ['مبلغ', money(s.amount)], ['ثبت', esc(when(s.createdAt))], ...(s.status === 'needs_review' ? [['علت بازبینی', esc(s.staleReason || '—')]] : []), ...(s.status === 'rejected' ? [['دلیل رد', esc(s.rejectReason || '—')]] : []), ...(s.status === 'paid' ? [['مرجع پرداخت', `<bdi dir="ltr">${esc(s.payoutRef || '—')}</bdi>`]] : [])])
      + `<div class="table-wrap mt"><table><caption class="sr-only">مرسوله‌ها</caption><thead><tr><th>سفارش</th><th>مرسوله</th><th>مبلغ</th></tr></thead><tbody>${items.map((i) => `<tr><td>${esc(i.order)}</td><td>${esc(i.group)}</td><td class="num">${money(i.amount)}</td></tr>`).join('')}</tbody></table></div><div class="dialog-actions">${btn('بستن', 'data-close-dialog')}</div>`);
  }
  /* پیش‌نمایش تسویه (فروشنده برای خودش؛ مدیر برای فروشنده‌ی انتخابی) و ثبت درخواست */
  function previewCard(pv, title) {
    return card(title, dl([['مجاز بودن تسویه', pv.settlementAllowed ? 'بله' : 'خیر'], ['در انتظار آزادسازی', money(pv.held)], ['آمادهٔ بررسی', money(pv.eligible)], ['قابل تسویه', money(pv.settleable)], ['در جریان', money(pv.inFlight)], ['پرداخت‌شده', money(pv.paidOut)], ['مهلت نگهداشت', fa(pv.holdDays) + ' روز'], ...(BigInt(pv.debt) > 0n ? [['بدهی', money(pv.debt)]] : [])])
      + (pv.blockers && pv.blockers.length ? `<p class="small mt" role="note">موانع: ${pv.blockers.map(esc).join('، ')}</p>` : ''));
  }
  async function renderPreview() {
    const slot = $('[data-live-preview]'); if (!slot) return;
    const sid = slot.dataset.seller || '';
    const r = await api('GET', C.seller ? '/api/seller/settlements/preview' + (sid ? '?sellerId=' + sid : '') : '/api/admin/sellers/' + sid + '/settlements/preview');
    slot.innerHTML = r.ok ? previewCard(r.data, C.seller ? 'وضعیت تسویهٔ من' : 'پیش‌نمایش تسویه') : `<div class="alert bad" role="alert">${esc(errText(r))}</div>`;
  }
  function mountPreview() {
    const t = $('[data-table="seller-settlements"],[data-table="settlements"]'); if (!t || $('[data-live-preview]')) return;
    const holder = document.createElement('div'); holder.className = 'mb';
    if (C.seller) { holder.innerHTML = '<div data-live-preview></div>'; }
    else {
      const sellers = (PS.sellers || []).filter((s) => s.kind !== 'platform');
      holder.innerHTML = `<div class="card mb"><div class="card-body"><label for="lv-seller-pick">پیش‌نمایش تسویهٔ فروشنده</label><select id="lv-seller-pick" data-live-pick><option value="">انتخاب فروشنده</option>${sellers.map((s) => `<option value="${esc(s.id)}">${esc(s.name)}</option>`).join('')}</select></div></div><div data-live-preview data-seller=""></div>`;
    }
    t.before(holder); if (C.seller) renderPreview();
  }
  async function requestSettlement(btnEl) {
    btnEl.disabled = true;
    const k = btnEl.dataset.idem || (btnEl.dataset.idem = key());
    const r = await api('POST', '/api/seller/settlements', { idempotencyKey: k });
    btnEl.disabled = false;
    if (r.ok) { delete btnEl.dataset.idem; toast(r.data.replayed ? 'این درخواست قبلاً ثبت شده بود.' : 'درخواست بررسی تسویه ثبت شد.'); setTimeout(() => location.reload(), 700); return; }
    delete btnEl.dataset.idem; dialog('درخواست بررسی تسویه', `<p role="alert">${esc(errText(r))}</p><div class="dialog-actions">${btn('بستن', 'data-close-dialog')}</div>`);
  }

  /* ───────────── جزئیات سفارش ───────────── */
  const st = { order: null, returns: [], notes: [], qty: {}, loadedFor: '' };
  async function reloadOrder() {
    const o = await api('GET', '/api/panel/orders');
    if (o.ok) PS.orders = o.data.orders;
    const num = query.get('id'); const cur = (PS.orders || []).find((x) => x.number === num);
    st.order = cur || null; if (!cur) return;
    const [rt, nt] = await Promise.all([api('GET', '/api/panel/returns'), api('GET', `/api/panel/orders/${cur.id}/notes`)]);
    st.returns = rt.ok ? rt.data.returns.filter((x) => x.orderId === cur.id) : []; st.notes = nt.ok ? nt.data.notes : [];
    st.qty = {};
    await Promise.all(cur.groups.map(async (g) => { const q = await api('GET', `/api/panel/groups/${g.id}/quantities`); if (q.ok) st.qty[g.id] = q.data.items; }));
  }
  const itemRows = (g) => g.items.map((i) => `<div class="order-line"><div><h3>${esc(i.title)}</h3><p>${esc(i.variant || '')} · ${fa(i.qty)} عدد · <bdi dir="ltr">${esc(i.sku || '')}</bdi></p></div><strong class="num">${money(BigInt(i.unitPrice) * BigInt(i.qty))}</strong></div>`).join('');
  function groupCard(o, g) {
    const sName = esc(g.seller.name);
    const canFul = g.shippingStatus === 'not_shipped' && g.fulfillmentStatus !== 'cancelled' && o.status === 'placed';
    const nextFul = g.fulfillmentStatus === 'processing' ? 'ready' : g.fulfillmentStatus === 'ready' ? '' : 'processing';
    const ctl = [];
    if (canFul && nextFul) ctl.push(btn(nextFul === 'ready' ? 'آماده ارسال شد' : 'شروع آماده‌سازی', `data-live-ful="${nextFul}" data-group="${g.id}"`, 'secondary sm'));
    if (canFul && g.fulfillmentStatus === 'ready') ctl.push(btn('ثبت ارسال', `data-live-ship="${g.id}"`, 'sm'));
    if (g.shippingStatus === 'shipped') ctl.push(btn('ثبت رویداد/رهگیری', `data-live-track="${g.id}"`, 'secondary sm'), btn('ثبت تحویل', `data-live-deliver="${g.id}"`, 'sm'));
    const sh = g.shipment ? dl([['روش حمل', esc(g.shipment.carrier || '—')], ['کد رهگیری', `<bdi dir="ltr">${esc(g.shipment.trackingCode || '—')}</bdi>`], ['ارسال', esc(when(g.shipment.shippedAt))], ['تحویل', esc(when(g.shipment.deliveredAt))]]) : '';
    const q = (st.qty[g.id] || []); const qt = q.length ? `<div class="table-wrap mt"><table><caption class="sr-only">تعداد اقلام</caption><thead><tr><th>کالا</th><th>سفارش</th><th>ارسال‌شده</th><th>لغو</th><th>مرجوعی</th><th>دریافت</th><th>سالم</th><th>معیوب</th></tr></thead><tbody>${q.map((x) => `<tr><td>${esc(x.title)}</td>${[x.ordered, x.shipped, x.cancelled, x.returnRequested, x.received, x.resellable, x.damaged].map((n) => `<td class="num">${fa(n)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>` : '';
    const comm = g.commission ? [['کمیسیون (' + fa(g.commission.bp / 100) + '٪)', money(g.commission.rial)]] : [];
    return card('مرسوله ' + sName, `<div class="order-status">${pill('pay', g.paymentStatus)}${pill('ful', g.fulfillmentStatus)}${pill('ship', g.shippingStatus)}</div>${itemRows(g)}<div class="divider"></div>`
      + dl([['شمارهٔ مرسوله', `<bdi dir="ltr">${esc(g.number)}</bdi>`], ['کالا', money(g.subtotal)], ['تخفیف', money(g.discount)], ['حمل', money(g.shipping)], ['جمع مرسوله', money(g.total)], ['پرداخت‌شده', money(g.paid)], ['بازپرداخت‌شده', money(g.refunded)], ['مانده', money(g.due)], ...comm, ['سهم فروشنده تا اکنون', money(g.sellerNet)]])
      + (g.deposit && g.deposit.enabled ? `<p class="hint mt">بیعانه: ${money(g.deposit.rial)}</p>` : '') + sh + qt + (ctl.length ? `<div class="divider"></div><div class="form-actions" data-live-actions>${ctl.join(' ')}</div>` : ''));
  }
  function paymentsCard(o) {
    if (C.seller || !o.payments) return '';
    const rows = o.payments.map((p) => `<tr><td>${esc(L.pk[p.kind] || p.kind)}</td><td class="num">${money(p.amount)}</td><td>${pill('pm', p.status)}${p.late ? ' <span class="pill gray">دیرهنگام</span>' : ''}</td><td class="num">${BigInt(p.unapplied || 0) > 0n ? money(p.unapplied) : '—'}</td><td>${esc(when(p.createdAt))}</td><td>${['pending', 'unknown'].includes(p.status) ? btn('تطبیق با درگاه', `data-live-reconcile="${p.id}"`) : ''}${BigInt(p.unapplied || 0) > 0n ? btn('بازگشت وجه', `data-live-unapplied="${p.id}"`, 'secondary sm') : ''}</td></tr>`).join('');
    return card('پرداخت‌ها', o.payments.length ? `<div class="table-wrap"><table><caption class="sr-only">پرداخت‌های سفارش</caption><thead><tr><th>نوع</th><th>مبلغ</th><th>وضعیت</th><th>اعمال‌نشده</th><th>زمان</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>` : '<p class="small">هنوز پرداختی شروع نشده است.</p>');
  }
  function refundCard(o) {
    if (C.seller) return '';
    const gs = o.groups.filter((g) => BigInt(g.paid) - BigInt(g.refunded) > 0n);
    if (!gs.length) return card('بازپرداخت', '<p class="small">مبلغ قابل بازپرداختی در این سفارش نیست.</p>');
    return card('بازپرداخت', `<form data-live-form="refund" data-key="${key()}"><div class="form-grid">${field('مرسوله', 'groupId', gs[0].id, 'select', gs.map((g) => [g.id, g.seller.name + ' · ' + g.number]))}${field('مبلغ (تومان؛ خالی = تمام مانده‌ی قابل بازپرداخت مرسوله)', 'amount', '', 'text', null, 'inputmode="numeric"')}${field('مرجوعی مرتبط (برای بازپرداخت کالا)', 'returnId', '', 'select', [['', 'بدون مرجوعی'], ...st.returns.filter((r) => ['received', 'closed'].includes(r.status)).map((r) => [r.id, 'مرجوعی ' + r.id.slice(0, 8) + ' · ' + (L.ret[r.status] || r.status)])])}${field('دلیل', 'reason', '', 'text', null, 'required minlength="5" maxlength="300"')}</div><p class="hint">نوع بازپرداخت را سرور تعیین می‌کند: مرسولهٔ ارسال‌نشده = لغو و آزادسازی رزرو؛ ارسال‌شده بدون مرجوعی = جبرانی (بدون تغییر موجودی)؛ با مرجوعی = بازپرداخت کالا.</p><p class="field-error mt" data-form-error role="alert" hidden></p><div class="form-actions"><button class="btn secondary sm" type="submit">ثبت بازپرداخت</button></div></form>`);
  }
  function returnsCard(o) {
    if (!st.returns.length) return card('مرجوعی‌ها', '<p class="small">مرجوعی ثبت نشده است.</p>');
    return card('مرجوعی‌ها', st.returns.map((r) => {
      const a = [];
      if (r.status === 'requested') a.push(btn('تأیید', `data-live-ret="approve" data-id="${r.id}"`), btn('رد', `data-live-ret="reject" data-id="${r.id}"`));
      if (r.status === 'approved') a.push(btn('دریافت و بازرسی', `data-live-ret="receive" data-id="${r.id}"`));
      if (r.status === 'received' && !C.seller) a.push(btn('بستن (تعیین تکلیف مالی)', `data-live-ret="close" data-id="${r.id}"`));
      return `<div class="mb"><div class="order-status">${pill('ret', r.status)}<span class="small">${esc(when(r.createdAt))}</span></div><p class="small">${esc(r.reason)}</p>${r.reviewNote ? `<p class="hint">یادداشت: ${esc(r.reviewNote)}</p>` : ''}<ul class="timeline">${r.items.map((i) => `<li>${esc(i.title)} · درخواست ${fa(i.qty)}${r.inspectedAt ? ` · دریافت ${fa(i.receivedQty)} · سالم ${fa(i.resellableQty)} · معیوب ${fa(i.damagedQty)}` : ''}</li>`).join('')}</ul>${r.resolution ? `<p class="hint">تعیین تکلیف: ${r.resolution === 'refund' ? 'با بازپرداخت' : 'بدون بازپرداخت'}</p>` : ''}${a.length ? `<div class="form-actions">${a.join(' ')}</div>` : ''}</div>`;
    }).join('<div class="divider"></div>'));
  }
  function notesCard(o) {
    const list = st.notes.map((n) => `<li>${n.kind === 'discrepancy' ? '<span class="pill ' + (n.resolved ? 'green' : 'red') + '">' + (n.resolved ? 'مغایرت رفع‌شده' : 'مغایرت باز') + '</span> ' : ''}${esc(n.body)}<p>${esc(when(n.createdAt))} · ${esc(n.author)}${n.resolved ? ' · رفع: ' + esc(n.resolution) : ''}</p>${n.kind === 'discrepancy' && !n.resolved && !C.seller ? btn('رفع مغایرت', `data-live-resolve="${n.id}"`) : ''}</li>`).join('');
    return card('یادداشت‌ها و مغایرت‌ها', `<ul class="timeline">${list || '<li>یادداشتی ثبت نشده است.</li>'}</ul><form data-live-form="note" data-key="${key()}" class="mt"><div class="form-grid">${field('نوع', 'kind', 'note', 'select', [['note', 'یادداشت'], ['discrepancy', 'مغایرت (مرسوله را از تسویه کنار می‌گذارد)']])}${field('مرسوله', 'groupId', o.groups[0] ? o.groups[0].id : '', 'select', o.groups.map((g) => [g.id, g.seller.name + ' · ' + g.number]))}</div>${field('متن', 'body', '', 'textarea', null, 'required minlength="3" maxlength="1000"')}<p class="field-error mt" data-form-error role="alert" hidden></p><div class="form-actions"><button class="btn secondary sm" type="submit">ثبت</button></div></form>`);
  }
  async function renderOrder() {
    const root = $('[data-order-detail]'); if (!root) return;
    await reloadOrder(); const o = st.order;
    if (!o) { root.innerHTML = '<div class="empty"><h2>سفارش در دسترس نیست</h2><p>شناسه یا محدودهٔ فروشنده را بررسی کن.</p></div>'; return; }
    const a = o.address || {};
    const sum = C.seller ? '' : card('خلاصهٔ مالی سفارش', dl([['جمع', money(o.total)], ['تخفیف', money(o.discount)], ['پرداخت‌شده', money(o.paid)], ['بازپرداخت‌شده', money(o.refunded)], ['مانده', money(o.due)], ['وضعیت پرداخت', pill('pay', o.paymentStatus)]]));
    root.innerHTML = `<div class="detail-hero"><div><span class="eyebrow">${esc(when(o.createdAt))}</span><h2>سفارش <bdi dir="ltr">${esc(o.number)}</bdi></h2><p>${C.seller ? 'فقط مرسوله‌های همین فروشگاه' : 'همهٔ مرسوله‌ها'} · وضعیت سفارش: ${esc(L.order[o.status] || o.status)}</p></div></div>
      <div class="detail-layout"><div class="stack">${o.groups.map((g) => groupCard(o, g)).join('')}${returnsCard(o)}${notesCard(o)}</div><aside class="stack">${sum}${paymentsCard(o)}${refundCard(o)}${card(C.seller ? 'مقصد' : 'گیرنده', dl([['نام', esc(a.recipient || '—')], ['شهر', esc(a.city || '—')], ...(C.seller ? [] : [['نشانی', esc(a.address || '—')], ['موبایل', `<bdi dir="ltr">${esc(a.mobile || '—')}</bdi>`]])]))}</aside></div>`;
  }

  /* ───────────── رویدادها ───────────── */
  async function submit(f) {
    const kind = f.dataset.liveForm, v = formVals(f), id = f.dataset.id; setErr(f, '');
    const b = f.querySelector('button[type=submit]'); if (b) b.disabled = true;
    let r;
    try {
      if (kind === 'settle-pay') r = await api('POST', `/api/admin/settlements/${id}/pay`, { payoutRef: v.payoutRef });
      else if (kind === 'settle-reject') r = await api('POST', `/api/admin/settlements/${id}/reject`, { reason: v.reason });
      else if (kind === 'ship') r = await api('POST', `/api/panel/groups/${id}/ship`, { carrier: v.carrier, ...(v.trackingCode ? { trackingCode: v.trackingCode } : {}), ...(v.note ? { note: v.note } : {}) });
      else if (kind === 'track') r = await api('POST', `/api/panel/groups/${id}/tracking`, { note: v.note, ...(v.carrier ? { carrier: v.carrier } : {}), ...(v.trackingCode ? { trackingCode: v.trackingCode } : {}) });
      else if (kind === 'deliver') r = await api('POST', `/api/panel/groups/${id}/deliver`, v.note ? { note: v.note } : {});
      else if (kind === 'refund') {
        const body = { groupId: v.groupId, idempotencyKey: f.dataset.key, reason: v.reason, ...(v.returnId ? { returnId: v.returnId } : {}) };
        if (v.amount && v.amount.trim()) { const ri = toRial(v.amount); if (!ri) { setErr(f, 'مبلغ باید عدد صحیح مثبت (تومان) باشد.'); return; } body.amount = ri; }
        r = await api('POST', `/api/admin/orders/${st.order.id}/refunds`, body);
      } else if (kind === 'note') r = await api('POST', `/api/panel/orders/${st.order.id}/notes`, { kind: v.kind, groupId: v.groupId, body: v.body });
      else if (kind === 'resolve') r = await api('POST', `/api/admin/discrepancies/${id}/resolve`, { resolution: v.resolution });
      else if (kind === 'ret-reject') r = await api('POST', `/api/panel/returns/${id}/reject`, { note: v.note });
      else if (kind === 'ret-receive') {
        const lines = $$('[data-ret-line]', f).map((tr) => ({ sku: tr.dataset.retLine, received: Number(tr.querySelector('[name=received]').value), resellable: Number(tr.querySelector('[name=resellable]').value) }));
        r = await api('POST', `/api/panel/returns/${id}/receive`, { lines, ...(v.note ? { note: v.note } : {}) });
      } else if (kind === 'ret-close') r = await api('POST', `/api/panel/returns/${id}/close`, { resolution: v.resolution, ...(v.note ? { note: v.note } : {}) });
      else if (kind === 'unapplied') r = await api('POST', `/api/admin/payments/${id}/return-unapplied`, { reference: v.reference });
      else return;
    } finally { if (b) b.disabled = false; }
    if (kind.startsWith('settle-')) { done(r, kind === 'settle-pay' ? 'پرداخت (sandbox) ثبت شد.' : 'تسویه رد شد.', f); return; }
    if (!r.ok) { setErr(f, errText(r)); return; }
    f.dataset.key = key(); closeDialog(); toast('انجام شد.'); await renderOrder();
  }
  const retDialog = (kind, id) => {
    const r = st.returns.find((x) => x.id === id); if (!r) return;
    if (kind === 'reject') return dialog('رد مرجوعی', `<form data-live-form="ret-reject" data-id="${id}">${field('دلیل رد', 'note', '', 'textarea', null, 'required minlength="3" maxlength="300"')}<p class="field-error mt" data-form-error role="alert" hidden></p><div class="dialog-actions"><button class="btn" type="submit">رد</button>${btn('انصراف', 'data-close-dialog')}</div></form>`);
    if (kind === 'receive') return dialog('دریافت و بازرسی مرجوعی', `<form data-live-form="ret-receive" data-id="${id}"><p class="hint mb">فقط تعداد «سالم» به موجودی برمی‌گردد؛ دریافت فیزیکی خودبه‌خود بازپرداخت نیست.</p><div class="table-wrap"><table><thead><tr><th>کالا</th><th>درخواست</th><th>دریافت‌شده</th><th>سالم</th></tr></thead><tbody>${r.items.map((i) => `<tr data-ret-line="${esc(i.sku)}"><td>${esc(i.title)}</td><td class="num">${fa(i.qty)}</td><td><input name="received" type="number" min="0" max="${i.qty}" value="${i.qty}" aria-label="دریافت‌شده ${esc(i.title)}"></td><td><input name="resellable" type="number" min="0" max="${i.qty}" value="${i.qty}" aria-label="سالم ${esc(i.title)}"></td></tr>`).join('')}</tbody></table></div>${field('یادداشت بازرسی', 'note', '', 'text', null, 'maxlength="300"')}<p class="field-error mt" data-form-error role="alert" hidden></p><div class="dialog-actions"><button class="btn" type="submit">ثبت بازرسی</button>${btn('انصراف', 'data-close-dialog')}</div></form>`);
    if (kind === 'close') return dialog('بستن مرجوعی', `<form data-live-form="ret-close" data-id="${id}">${field('تعیین تکلیف مالی', 'resolution', 'refund', 'select', [['refund', 'با بازپرداخت (بازپرداخت مرتبط باید ثبت شده باشد)'], ['no_refund', 'بدون بازپرداخت (یادداشت لازم است)']])}${field('یادداشت', 'note', '', 'text', null, 'maxlength="300"')}<p class="field-error mt" data-form-error role="alert" hidden></p><div class="dialog-actions"><button class="btn" type="submit">بستن مرجوعی</button>${btn('انصراف', 'data-close-dialog')}</div></form>`);
  };

  document.addEventListener('submit', (e) => { const f = e.target; if (f instanceof HTMLFormElement && f.dataset.liveForm) { e.preventDefault(); e.stopImmediatePropagation(); submit(f); } }, true);
  document.addEventListener('click', async (e) => {
    const t = e.target instanceof Element ? e.target.closest('button,[data-live-pick]') : null; if (!t) return;
    const d = t.dataset;
    if (d.liveSettle) { settleAct(d.liveSettle, d.id); return; }
    if (t.hasAttribute('data-seller-settlement-request')) { e.stopImmediatePropagation(); e.preventDefault(); requestSettlement(t); return; }
    if (d.liveFul) { const r = await api('POST', `/api/panel/groups/${d.group}/fulfillment`, { status: d.liveFul }); if (r.ok) { toast('مرحله ثبت شد.'); renderOrder(); } else toast(errText(r)); return; }
    if (d.liveShip) { dialog('ثبت ارسال', `<form data-live-form="ship" data-id="${d.liveShip}">${field('روش حمل', 'carrier', '', 'text', null, 'required minlength="2" maxlength="80"')}${field('کد رهگیری (اختیاری)', 'trackingCode', '', 'text', null, 'maxlength="80" dir="ltr"')}${field('یادداشت', 'note', '', 'text', null, 'maxlength="300"')}<p class="field-error mt" data-form-error role="alert" hidden></p><div class="dialog-actions"><button class="btn" type="submit">ثبت ارسال</button>${btn('انصراف', 'data-close-dialog')}</div></form>`); return; }
    if (d.liveTrack) { dialog('رویداد رهگیری', `<form data-live-form="track" data-id="${d.liveTrack}">${field('توضیح رویداد', 'note', '', 'text', null, 'required minlength="2" maxlength="300"')}${field('روش حمل (اختیاری)', 'carrier', '', 'text', null, 'maxlength="80"')}${field('کد رهگیری (اختیاری)', 'trackingCode', '', 'text', null, 'maxlength="80" dir="ltr"')}<p class="field-error mt" data-form-error role="alert" hidden></p><div class="dialog-actions"><button class="btn" type="submit">ثبت</button>${btn('انصراف', 'data-close-dialog')}</div></form>`); return; }
    if (d.liveDeliver) { dialog('ثبت تحویل', `<form data-live-form="deliver" data-id="${d.liveDeliver}"><p class="hint mb">پس از ثبت تحویل، مهلت نگهداشت تسویه شروع می‌شود و تغییر وضعیت ارسال ممکن نیست.</p>${field('یادداشت (اختیاری)', 'note', '', 'text', null, 'maxlength="300"')}<p class="field-error mt" data-form-error role="alert" hidden></p><div class="dialog-actions"><button class="btn" type="submit">ثبت تحویل</button>${btn('انصراف', 'data-close-dialog')}</div></form>`); return; }
    if (d.liveRet) { if (d.liveRet === 'approve') { const r = await api('POST', `/api/panel/returns/${d.id}/approve`, {}); if (r.ok) { toast('مرجوعی تأیید شد.'); renderOrder(); } else toast(errText(r)); } else retDialog(d.liveRet, d.id); return; }
    if (d.liveResolve) { dialog('رفع مغایرت', `<form data-live-form="resolve" data-id="${d.liveResolve}">${field('شرح رفع مغایرت', 'resolution', '', 'textarea', null, 'required minlength="5" maxlength="300"')}<p class="field-error mt" data-form-error role="alert" hidden></p><div class="dialog-actions"><button class="btn" type="submit">ثبت</button>${btn('انصراف', 'data-close-dialog')}</div></form>`); return; }
    if (d.liveReconcile) { const r = await api('POST', `/api/admin/payments/${d.liveReconcile}/reconcile`, {}); if (r.ok) { toast('پرداخت با درگاه تطبیق داده شد.'); renderOrder(); } else toast(errText(r)); return; }
    if (d.liveUnapplied) { dialog('بازگشت وجه اعمال‌نشده', `<form data-live-form="unapplied" data-id="${d.liveUnapplied}">${field('مرجع بازگشت وجه', 'reference', '', 'text', null, 'required minlength="3" maxlength="80" dir="ltr"')}<p class="hint">آداپتر sandbox است؛ فقط ثبت دفتر انجام می‌شود، نه انتقال واقعی.</p><p class="field-error mt" data-form-error role="alert" hidden></p><div class="dialog-actions"><button class="btn" type="submit">ثبت</button>${btn('انصراف', 'data-close-dialog')}</div></form>`); return; }
  }, true);
  document.addEventListener('change', (e) => { const s = e.target; if (s instanceof HTMLElement && s.hasAttribute('data-live-pick')) { const slot = $('[data-live-preview]'); slot.dataset.seller = s.value; if (s.value) renderPreview(); else slot.innerHTML = ''; } });

  /* هویت فروشگاه/کاربر در سرصفحهٔ پنل فروشنده از سرور (کیت نام یک فروشندهٔ نمونه را ثابت نوشته بود) */
  function identity() {
    // پاورقی کیت می‌گفت «طرح تعاملی · داده‌های محلی و آزمایشی»؛ در حالت زنده درست نیست
    $$('.footer span:nth-child(2)').forEach((e) => { e.textContent = 'پنل عملیاتی · داده‌ها از سرور'; });
    if (!C.seller) return;
    const me = (PS.sellers || []).find((x) => x.slug === PS.mySeller); if (!me) return;
    const first = (me.name || '؟').trim()[0] || '؟';
    $$('.workspace-badge .avatar,.topbar-profile .avatar').forEach((e) => { e.textContent = first; });
    $$('.workspace-badge strong,.topbar-profile strong').forEach((e) => { e.textContent = me.name; });
    $$('.workspace-badge p').forEach((e) => { e.textContent = (me.city || '') + (me.city ? ' · ' : '') + (me.kind === 'platform' ? 'فروشگاه خود سایت' : 'فروشندهٔ مستقل'); });
  }
  const h = { esc, api, toast, dialog, closeDialog, field, formVals, errText, key, setErr, btn, pill, card, when, ico, toRial, fa, query };
  window.PanelLive = { h, identity, load, sellerSettlementDialog, mapFinance, stats, renderOrder, renderLedger, renderSettlement, mountPreview, renderPreview, L, money, when };
})();
