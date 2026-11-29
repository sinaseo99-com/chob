/* صفحه‌های مدیریت فروشندگان/درخواست‌ها به API واقعی وصل می‌شوند. دادهٔ نمونهٔ کیت (جدول‌های ساختگی) حذف می‌شود.
   همهٔ اعتبارسنجی و مجوزها سروری است؛ این فایل فقط نمایش و ارسال درخواست است. */
(() => {
  'use strict';
  if (window.__khAdminApi) return; window.__khAdminApi = true;
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fa = (n) => new Intl.NumberFormat('fa-IR').format(n);
  const page = document.body.dataset.page, parts = location.pathname.split('/').filter(Boolean), lastId = parts[parts.length - 1];
  const ST = { draft: 'پیش‌نویس', submitted: 'در انتظار بررسی', under_review: 'در حال بررسی', changes_requested: 'نیازمند اصلاح', resubmitted: 'ارسال دوباره', approved: 'پذیرفته‌شده', rejected: 'پذیرفته نشد', withdrawn: 'انصراف' };
  const SS = { active: 'فعال', suspended: 'تعلیق‌شده' }, KIND = { platform: 'فروشگاه خودمان', third_party: 'مستقل' };
  const DOCFA = { identity_document: 'مدرک هویتی', company_registration: 'ثبت شرکت', authority_letter: 'اختیار نماینده', activity_license: 'مجوز فعالیت', workplace_photo: 'عکس محل کار', catalog: 'کاتالوگ', bank_ownership: 'مالکیت حساب', representative_identity: 'هویت نماینده', latest_changes: 'آخرین تغییرات' };
  const ERRS = { defaults_changed: 'پیش‌فرض‌های سکو بعد از پیش‌نمایش تغییر کرده؛ دوباره پیش‌نمایش بگیر.', preview_expired: 'پیش‌نمایش منقضی شده؛ دوباره بگیر.', preview_not_found: 'پیش‌نمایش معتبر پیدا نشد.', activation_blocked: 'پیش‌نیازهای فعال‌سازی فروش کامل نیست.', settlement_blocked: 'پیش‌نیازهای تسویه کامل نیست.', terms_changed: 'متن تغییر کرده؛ دوباره ببین.', two_person_rule: 'تأیید مالک باید توسط شخصی غیر از سازندهٔ متن باشد.', owner_approval_required: 'بدون تأیید مالک منتشر نمی‌شود.', terms_immutable: 'نسخهٔ منتشرشده قابل ویرایش نیست؛ نسخهٔ جدید بسازید.', reason_required: 'دلیل لازم است.', stale_version: 'پرونده در این فاصله تغییر کرده؛ صفحه را تازه کن.', bad_transition: 'این اقدام در وضعیت فعلی مجاز نیست.', reason_required: 'دلیل لازم است.', forbidden: 'دسترسی نداری.', platform_terms_fixed: 'شرایط فروشگاه خودمان ثابت است.', application_incomplete: 'پرونده کامل نیست.' };
  const toast = (t) => { $('.toast')?.remove(); const n = document.createElement('div'); n.className = 'toast'; n.setAttribute('role', 'status'); n.textContent = t; document.body.append(n); setTimeout(() => n.remove(), 6000); };
  async function api(method, url, body) {
    try {
      const r = await fetch(url, { method, credentials: 'same-origin', headers: { ...(body ? { 'content-type': 'application/json' } : {}), 'x-requested-with': 'khanehara' }, body: body ? JSON.stringify(body) : undefined });
      let j = null; try { j = await r.json(); } catch { /* */ }
      return { ok: r.ok, status: r.status, j };
    } catch { return { ok: false, status: 0, j: null }; }
  }
  const errText = (r) => r.status === 0 ? 'خطای ارتباط با سرور؛ دوباره تلاش کن.' : r.status === 404 && !r.j ? 'API در این استقرار در دسترس نیست (نسخهٔ نمایشی بدون سرور).' : r.status >= 500 ? 'سرویس فعلاً در دسترس نیست.' : (ERRS[r.j?.error?.code] || r.j?.error?.message || 'درخواست انجام نشد.');
  const strip = (sel) => { const e = typeof sel === 'string' ? $(sel) : sel; if (!e) return null; const c = e.cloneNode(true); e.replaceWith(c); return c; };
  const pct = (bp) => bp == null ? '—' : fa(bp / 100) + '٪';
  const commText = (t) => !t ? '—' : t.commission.source === 'platform_exempt' ? 'فروش مستقیم · معاف' : t.commission.bp == null ? 'تعیین‌نشده' : pct(t.commission.bp) + (t.commission.source === 'default' ? ' (پیش‌فرض)' : t.commission.source === 'custom_zero' ? ' (صفر اختصاصی)' : ' (اختصاصی)');
  const depText = (t) => !t ? '—' : !t.deposit.enabled ? 'غیرفعال' : t.deposit.bp == null ? 'تعیین‌نشده' : pct(t.deposit.bp) + (t.deposit.source === 'default' ? ' (پیش‌فرض)' : ' (اختصاصی)');
  const demoNotes = () => { $$('.demo-note').forEach((n) => { n.textContent = 'این صفحه به API واقعی وصل است؛ اگر در استقرار نمایشی بدون سرور بازش کرده‌ای، داده‌ای نمی‌آید.'; $('main')?.append(n); }); const sb = $('#admin-sidebar'); if (sb && !sb.getAttribute('aria-label')) sb.setAttribute('aria-label', 'منوی مدیریت'); };
  const failBox = (host, r) => { host.innerHTML = `<tr><td colspan="9"><div class="notice amber" role="alert">${esc(errText(r))} <button class="btn secondary sm" type="button" data-reload>تلاش دوباره</button></div></td></tr>`; };
  document.addEventListener('click', (e) => { if (e.target.closest?.('[data-reload]')) location.reload(); });

  /* ───── فهرست فروشندگان ───── */
  async function sellers() {
    const body = $('[data-sellers-body]'); const search = strip('[data-seller-search]'), st = strip('[data-seller-status]'), kind = strip('[data-seller-kind]');
    const prev = strip('[data-prev-page]'), next = strip('[data-next-page]'), selAll = strip('[data-select-page]'), clr = strip('[data-clear-selection]');
    if (st) st.innerHTML = '<option value="">همهٔ وضعیت‌ها</option><option value="active">فعال</option><option value="suspended">تعلیق‌شده</option>';
    $$('.metrics').forEach((m) => m.remove()); const cap = $('caption'); if (cap) cap.textContent = 'فروشندگان و شرایط مؤثر فعلی';
    const sel = new Set(); let pg = 1, total = 0, size = 20, timer;
    const bar = $('[data-bulkbar]'), cnt = $('[data-selected-count]'), openBulk = $('[data-open-bulk]');
    const sync = () => { bar.hidden = !sel.size; cnt.textContent = fa(sel.size); openBulk.href = '/admin/sellers/bulk-edit?ids=' + encodeURIComponent([...sel].join(',')); };
    async function load() {
      const q = new URLSearchParams({ page: String(pg), size: String(size) }); if (search.value.trim()) q.set('q', search.value.trim()); if (st.value) q.set('status', st.value); if (kind.value && kind.value !== 'all') q.set('kind', kind.value);
      body.innerHTML = '<tr><td colspan="8">در حال بارگذاری…</td></tr>';
      const r = await api('GET', '/api/admin/sellers/search?' + q); if (!r.ok) { failBox(body, r); return; }
      total = r.j.total; const pages = Math.max(1, Math.ceil(total / size));
      body.innerHTML = r.j.items.map((s) => `<tr><td><input type="checkbox" value="${esc(s.id)}" data-sel aria-label="انتخاب ${esc(s.name)}" ${sel.has(s.id) ? 'checked' : ''} ${s.kind === 'platform' ? 'disabled' : ''}></td><td><strong>${esc(s.name)}</strong><p>${esc(s.city)} · <bdi>${esc(s.slug)}</bdi> · ${KIND[s.kind]}</p></td><td><span class="tag ${s.status === 'active' ? 'green' : 'amber'}">${SS[s.status] || esc(s.status)}</span></td><td>${commText(s.terms)}</td><td>${depText(s.terms)}</td><td>${s.terms.subscription === 'exempt' ? 'بدون اشتراک' : s.terms.subscription === 'active' ? 'فعال' : s.terms.subscription === 'expired' ? 'منقضی' : 'غیرفعال'}</td><td>—</td><td><a class="text-link" href="/admin/sellers/${encodeURIComponent(s.id)}">پرونده</a></td></tr>`).join('') || '<tr><td colspan="8">فروشنده‌ای پیدا نشد.</td></tr>';
      $('[data-results-label]').textContent = fa(total) + ' فروشنده · ' + fa(sel.size) + ' انتخاب'; $('[data-page-label]').textContent = fa(pg) + ' از ' + fa(pages);
      prev.disabled = pg === 1; next.disabled = pg >= pages; sync();
    }
    body.addEventListener('change', (e) => { const c = e.target.closest('[data-sel]'); if (!c) return; c.checked ? sel.add(c.value) : sel.delete(c.value); sync(); });
    selAll.addEventListener('change', () => { $$('[data-sel]:not([disabled])', body).forEach((c) => { c.checked = selAll.checked; selAll.checked ? sel.add(c.value) : sel.delete(c.value); }); sync(); });
    clr.addEventListener('click', () => { sel.clear(); $$('[data-sel]', body).forEach((c) => { c.checked = false; }); sync(); });
    [search, st, kind].forEach((el) => el?.addEventListener(el.tagName === 'INPUT' ? 'input' : 'change', () => { clearTimeout(timer); timer = setTimeout(() => { pg = 1; load(); }, 250); }));
    prev.addEventListener('click', () => { pg--; load(); }); next.addEventListener('click', () => { pg++; load(); });
    await load();
  }

  /* ───── درخواست‌ها ───── */
  async function applications() {
    const tb = $('tbody'); const search = strip('[data-application-search]'); $$('.metrics').forEach((m) => m.remove()); $('.tag.rose', $('.toolbar'))?.remove();
    const foot = $('.table-foot'); let timer;
    async function load() {
      const q = new URLSearchParams({ size: '50' }); if (search.value.trim()) q.set('q', search.value.trim());
      tb.innerHTML = '<tr><td colspan="6">در حال بارگذاری…</td></tr>'; const r = await api('GET', '/api/admin/seller-applications?' + q); if (!r.ok) { failBox(tb, r); return; }
      tb.innerHTML = r.j.items.map((a) => `<tr><td><strong class="ltr">${esc(a.id.slice(0, 8))}</strong><p><bdi>${esc(a.mobile)}</bdi></p></td><td><strong>${esc(a.storeSlug || '—')}</strong></td><td>${a.entityType === 'company' ? 'حقوقی' : a.entityType === 'personal' ? 'حقیقی' : '—'}</td><td>${a.awaitingFinalTerms ? 'در انتظار متن نهایی شرایط' : '—'}</td><td><span class="tag ${['submitted', 'resubmitted', 'under_review', 'changes_requested'].includes(a.status) ? 'amber' : a.status === 'approved' ? 'green' : 'rose'}">${ST[a.status] || esc(a.status)}</span></td><td><a class="text-link" href="/admin/sellers/applications/${encodeURIComponent(a.id)}">بررسی پرونده</a></td></tr>`).join('') || '<tr><td colspan="6">درخواستی ثبت نشده است.</td></tr>';
      if (foot) foot.innerHTML = `<span>${fa(r.j.total)} درخواست</span><span>ثبت درخواست ≠ فعال‌سازی فروش</span>`;
    }
    search.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(load, 250); }); await load();
  }

  /* ───── بررسی یک درخواست ───── */
  async function review() {
    const main = $('main'); const r = await api('GET', '/api/admin/seller-applications/' + encodeURIComponent(lastId));
    if (!r.ok) { main.insertAdjacentHTML('afterbegin', `<div class="notice amber" role="alert">${esc(errText(r))}</div>`); return; }
    let a = r.j.application; const s = a.sections || {};
    $('.notice.amber', main)?.remove();
    const render = () => {
      const b = $('.profile-banner', main); if (b) b.innerHTML = `<div class="seller-logo">${esc((s.store?.storeName || '؟')[0])}</div><div><h2>${esc(s.store?.storeName || 'بدون نام')}</h2><p>${a.entityType === 'company' ? 'شخصیت حقوقی' : 'شخص حقیقی'} · <bdi>${esc(a.id.slice(0, 8))}</bdi></p><span class="tag amber">${ST[a.status] || esc(a.status)}</span></div>`;
      const dl = (k, v) => v ? `<div><dt>${k}</dt><dd><bdi>${esc(v)}</bdi></dd></div>` : '';
      const miss = Object.entries(a.missing || {}).map(([k, v]) => `${k}: ${fa(v.length)}`).join('، ');
      const docs = $$('.panel', main).find((p) => /مدارک/.test($('h2', p)?.textContent || ''));
      if (docs) docs.innerHTML = '<h2 style="font-size:22px">مدارک</h2><div class="stack mt">' + (a.documents.map((d) => `<div class="document-card"><div><h3>${DOCFA[d.type] || esc(d.type)}</h3><p>${esc(d.mime)} · ${fa(Math.ceil(d.size / 1024))} کیلوبایت · ${d.status === 'needs_fix' ? 'نیازمند اصلاح' : d.status === 'accepted' ? 'تأییدشده' : 'بارگذاری‌شده'}</p></div><button class="btn secondary sm" type="button" data-open-doc="${esc(d.id)}">باز کردن (لینک ۵ دقیقه‌ای)</button></div>`).join('') || '<p>مدرکی بارگذاری نشده است.</p>') + '</div>';
      const chk = $$('.panel', main).find((p) => /چک‌لیست/.test($('h2', p)?.textContent || ''));
      if (chk) { chk.insertAdjacentHTML('beforeend', `<div class="mt"><dl class="data-list">${dl('فروشگاه', s.store?.storeName)}${dl('نامک', s.store?.storeSlug)}${dl('کد ملی', s.identity?.nationalId)}${dl('شبا', s.bank?.iban)}${dl('شهر', s.locations?.city)}${dl('همراه تماس', s.locations?.contactMobile)}<div><dt>بخش‌های ناقص</dt><dd>${esc(miss || 'ندارد')}</dd></div><div><dt>شرایط</dt><dd>${a.terms ? (a.terms.accepted ? 'پذیرفته‌شده' : a.terms.status === 'published' ? 'پذیرفته نشده' : 'متن نهایی منتشر نشده') : '—'}</dd></div></dl><button class="btn secondary sm mt" type="button" data-reveal>مشاهدهٔ کامل اطلاعات حساس (با ثبت دلیل و ممیزی)</button></div>`); chk.querySelectorAll('.demo-note,.readiness-row small').forEach(() => { /* */ }); }
    };
    // فرم تصمیم: انتخاب‌های واقعی
    const form = strip($('form[data-preview-form]', main)); form.removeAttribute('data-preview-form');
    const dec = $('#applicationDecision', form); const sel = document.createElement('select'); sel.id = dec.id; sel.name = dec.name; sel.setAttribute('aria-describedby', dec.getAttribute('aria-describedby') || '');
    const OPT = { start_review: 'شروع بررسی', request_changes: 'درخواست اصلاح', approve: 'پذیرش (ساخت فروشندهٔ معلق)', reject: 'عدم پذیرش' };
    sel.innerHTML = Object.entries(OPT).map(([k, v]) => `<option value="${k}">${v}</option>`).join(''); dec.replaceWith(sel);
    $('button[type=submit]', form).textContent = 'ثبت تصمیم'; $('.tiny', form).textContent = 'پذیرش، فقط فروشندهٔ «معلق» و عضویت مالک می‌سازد؛ فعال‌سازی فروش و شرایط مالی جداست.';
    $('label[for=applicationPublicReason]', form).innerHTML = 'پیام قابل مشاهده برای متقاضی <span class="muted tiny">(برای اصلاح/رد الزامی)</span>'; $('#applicationPublicReason', form).required = false;
    form.addEventListener('submit', async (e) => {
      e.preventDefault(); const action = sel.value, pub = $('#applicationPublicReason', form).value.trim(), note = $('#applicationInternalNote', form).value.trim();
      const sm = $('.form-summary', form) || document.createElement('div'); if (['request_changes', 'reject'].includes(action) && pub.length < 5) { toast('برای اصلاح یا رد، پیام عمومی بنویس.'); return; }
      if (action === 'reject' && !confirm('رد درخواست قابل بازگشت نیست. ادامه؟')) return;
      const x = await api('POST', `/api/admin/seller-applications/${encodeURIComponent(a.id)}/decision`, { action, expectedVersion: a.version, ...(pub ? { publicMessage: pub } : {}), ...(note ? { internalNote: note } : {}) });
      if (!x.ok) { toast(errText(x)); return; } toast('تصمیم ثبت شد.'); const rr = await api('GET', '/api/admin/seller-applications/' + encodeURIComponent(a.id)); if (rr.ok) { a = rr.j.application; Object.assign(s, a.sections); render(); }
    });
    render();
    main.addEventListener('click', async (e) => {
      const od = e.target.closest('[data-open-doc]'); if (od) { const l = await api('GET', `/api/seller/application/documents/${encodeURIComponent(od.dataset.openDoc)}/link`); if (l.ok) window.open(l.j.url, '_blank', 'noopener'); else toast(errText(l)); }
      if (e.target.closest('[data-reveal]')) { const reason = prompt('دلیل مشاهدهٔ کامل اطلاعات حساس (در ممیزی ثبت می‌شود):'); if (!reason) return; const f = await api('GET', `/api/admin/seller-applications/${encodeURIComponent(a.id)}?reveal=1&reason=${encodeURIComponent(reason)}`); if (!f.ok) { toast(errText(f)); return; } a = f.j.application; Object.assign(s, a.sections); render(); toast('مشاهده در ممیزی ثبت شد.'); }
    });
  }

  /* ───── پروندهٔ فروشنده ───── */
  async function detail() {
    const main = $('main'); const sid = lastId === 'detail' ? (new URLSearchParams(location.search).get('id') || '') : lastId; let realId = sid; if (!/^[0-9a-f-]{36}$/i.test(sid)) { const f = await api('GET', '/api/admin/sellers/search?size=100&q=' + encodeURIComponent(sid)); realId = f.ok ? (f.j.items.find((i) => i.slug === sid)?.id || sid) : sid; } const r = await api('GET', '/api/admin/sellers/' + encodeURIComponent(realId));
    if (!r.ok) { main.insertAdjacentHTML('afterbegin', `<div class="notice amber" role="alert">${esc(errText(r))}</div>`); return; }
    const s = r.j.seller; const b = $('.profile-banner', main);
    if (b) b.innerHTML = `<div class="seller-logo">${esc(s.name[0])}</div><div><h2>${esc(s.name)}</h2><p>${KIND[s.kind] || ''} · ${esc(s.city)} · شناسه <bdi>${esc(s.slug)}</bdi></p><div class="row wrap mt"><span class="tag ${s.status === 'active' ? 'green' : 'amber'}">${SS[s.status] || esc(s.status)}</span></div></div>`;
    $$('[data-profile-panel]').forEach((p) => { if (p.dataset.profilePanel !== 'terms' && p.dataset.profilePanel !== 'activity') p.innerHTML = '<div class="panel"><p>این بخش از پروندهٔ درخواست همکاری خوانده می‌شود؛ برای دیدن مدارک و اطلاعات هویتی به «درخواست‌های همکاری» برو (نمایش کامل فقط با دلیل و ممیزی).</p><a class="btn secondary sm mt" href="/admin/sellers/applications">درخواست‌ها</a></div>'; });
    const act = $('[data-profile-panel=activity]');
    let ver = s.version; const tp = $('[data-profile-panel=terms]'); const sub0 = s.subscription || s.terms?.subscription || 'none';
    if (tp) {
      const pf = document.createElement('form'); pf.className = 'panel'; pf.setAttribute('data-form', 'seller-detail'); pf.noValidate = true;
      const lock = s.kind === 'platform';
      pf.innerHTML = `<h2 style="font-size:22px">مشخصات فروشنده</h2><div class="form-summary" role="alert"></div><div class="field-grid mt"><div class="field"><label for="pfName">نام فروشگاه</label><input id="pfName" name="name" value="${esc(s.name)}"></div><div class="field"><label for="pfCity">شهر</label><input id="pfCity" name="city" value="${esc(s.city)}"></div><div class="field"><label for="pfStatus">وضعیت</label><select id="pfStatus" name="status" ${lock ? 'disabled' : ''}><option value="active">فعال</option><option value="suspended">تعلیق‌شده</option></select></div><div class="field"><label for="pfSub">اشتراک</label><select id="pfSub" name="subscription" ${lock ? 'disabled' : ''}><option value="none">بدون اشتراک</option><option value="active">فعال</option><option value="expired">منقضی</option></select></div><div class="field"><label for="pfSubStart">شروع اشتراک</label><input id="pfSubStart" name="subStart" type="datetime-local" ${lock ? 'disabled' : ''}></div><div class="field"><label for="pfSubEnd">پایان اشتراک</label><input id="pfSubEnd" name="subEnd" type="datetime-local" ${lock ? 'disabled' : ''}></div><div class="field"><label for="pfReason">دلیل تغییر</label><input id="pfReason" name="reason" maxlength="300" placeholder="برای تغییر وضعیت/اشتراک الزامی نیست اما در ممیزی ثبت می‌شود"></div></div><div class="form-actions"><button class="btn" type="submit">ذخیرهٔ مشخصات</button></div>`;
      tp.prepend(pf); const loc = (v) => { if (!v) return ''; const d = new Date(v); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16); }; $('[name=subStart]', pf).value = loc(s.subscriptionStartsAt); $('[name=subEnd]', pf).value = loc(s.subscriptionEndsAt); $('[name=status]', pf).value = s.status; $('[name=subscription]', pf).value = ['none', 'active', 'expired'].includes(sub0) ? sub0 : 'none';
      pf.addEventListener('submit', async (e) => {
        e.preventDefault(); const sm = $('.form-summary', pf); const name = $('[name=name]', pf).value.trim(), city = $('[name=city]', pf).value.trim();
        const iso2 = (v) => v ? new Date(v).toISOString() : null; const subState = $('[name=subscription]', pf).value; const rs = $('[name=reason]', pf).value.trim();
        const body = { name, city, expectedVersion: ver, ...(rs ? { reason: rs } : {}), ...(lock ? {} : { status: $('[name=status]', pf).value, subscription: subState === 'active' ? { state: 'active', startsAt: iso2($('[name=subStart]', pf).value), endsAt: iso2($('[name=subEnd]', pf).value) } : { state: subState } }) };
        const x = await api('PATCH', `/api/admin/sellers/${encodeURIComponent(s.id)}/profile`, body);
        if (x.ok) { sm.textContent = ''; ver = x.j.seller.version; toast('مشخصات ذخیره شد.'); loadReadiness(); } else { sm.textContent = errText(x); (x.j?.error?.fields || []).forEach((f) => $(`[name=${f}]`, pf)?.setAttribute('aria-invalid', 'true')); toast(errText(x)); }
      });
    }

    const FAC = { application_not_approved: 'درخواست همکاری پذیرفته نشده', application_rejected: 'درخواست رد شده', identity_not_verified: 'هویت تأیید نشده', identity_rejected: 'هویت رد شده', bank_not_verified: 'حساب بانکی تأیید نشده', bank_rejected: 'حساب بانکی رد شده', terms_not_published: 'قرارداد منتشر نشده', terms_not_accepted: 'قرارداد پذیرفته نشده', seller_not_active: 'فروشنده فعال نیست' };
    const reasonFa = (c) => c.startsWith('document_not_accepted:') ? 'مدرک «' + (DOCFA[c.split(':')[1]] || c.split(':')[1]) + '» پذیرفته نشده' : FAC[c] || c;
    const DST = { uploaded: 'بارگذاری‌شده', accepted: 'پذیرفته‌شده', needs_fix: 'نیازمند اصلاح' };
    let rd = null; const sec = document.createElement('section'); sec.className = 'panel mt'; sec.setAttribute('data-readiness', ''); main.append(sec);
    async function loadReadiness() {
      const x = await api('GET', `/api/admin/sellers/${encodeURIComponent(s.id)}/readiness`); if (!x.ok) { sec.innerHTML = `<p>${esc(errText(x))}</p>`; return; } rd = x.j;
      const g = rd.gate; const list = (a) => a.length ? '<ul>' + a.map((c) => `<li>${esc(reasonFa(c))}</li>`).join('') + '</ul>' : '<p class="tiny">همهٔ پیش‌نیازها کامل است.</p>';
      const exempt = g.exempt ? `<p class="tiny">${g.exempt === 'platform' ? 'فروشگاه خودمان از دروازهٔ فعال‌سازی معاف است.' : 'فروشندهٔ پیش از دروازه؛ پروندهٔ هویتی ندارد و معاف است.'}</p>` : '';
      sec.innerHTML = `<h2 style="font-size:22px">آمادگی فعال‌سازی</h2>${exempt}<div class="admin-two"><div><h3>فروش ${g.sales.ok ? '<span class="tag green">آماده</span>' : '<span class="tag amber">ناقص</span>'}</h3>${list(g.sales.reasons)}</div><div><h3>تسویه ${g.settlement.ok ? '<span class="tag green">آماده</span>' : '<span class="tag amber">ناقص</span>'} · ${rd.seller.settlementEnabled ? 'فعال' : 'غیرفعال'}</h3>${list(g.settlement.reasons)}</div></div>
      <h3 class="mt">مدارک</h3><div class="field"><label for="docReason">دلیل درخواست اصلاح (برای دکمهٔ «درخواست اصلاح»)</label><input id="docReason" data-doc-reason maxlength="300"></div>${rd.documents.length ? '<ul>' + rd.documents.map((d) => `<li data-doc="${esc(d.id)}">${esc(DOCFA[d.type] || d.type)} — ${esc(DST[d.status] || d.status)}${d.reason ? ' (' + esc(d.reason) + ')' : ''} <button class="btn secondary sm" data-doc-act="accept">پذیرش</button> <button class="btn secondary sm" data-doc-act="request_fix">درخواست اصلاح</button></li>`).join('') + '</ul>' : '<p class="tiny">مدرکی ثبت نشده است.</p>'}
      <h3 class="mt">تأییدهای هویت و بانک</h3>${rd.verifications.length ? '<ul>' + rd.verifications.map((v) => `<li>${v.kind === 'identity' ? 'هویت' : 'بانک'} — ${esc(v.label)} — ${v.status === 'approved' ? 'تأیید' : 'رد'}${v.reference ? ' · مرجع ' + esc(v.reference) : ''}${v.reason ? ' · ' + esc(v.reason) : ''}${v.current ? '' : ' <span class="tag amber">باطل‌شده</span>'}</li>`).join('') + '</ul>' : '<p class="tiny">هنوز تأییدی ثبت نشده است.</p>'}
      <form data-verify-form class="mt"><div class="field-grid"><div class="field"><label for="vKind">مورد</label><select id="vKind" name="kind"><option value="identity">هویت</option><option value="bank">حساب بانکی</option></select></div><div class="field"><label for="vMethod">روش</label><select id="vMethod" name="method"><option value="manual">بررسی دستی مدیر</option><option value="official_inquiry">استعلام رسمی (ثبت نتیجه توسط مدیر)</option></select></div><div class="field"><label for="vStatus">نتیجه</label><select id="vStatus" name="status"><option value="approved">تأیید</option><option value="rejected">رد</option></select></div><div class="field"><label for="vRef">مرجع/شمارهٔ پیگیری استعلام</label><input id="vRef" name="reference" maxlength="100"></div><div class="field"><label for="vReason">دلیل (برای رد)</label><input id="vReason" name="reason" maxlength="300"></div></div><p class="tiny">سیستم خودش استعلام رسمی انجام نمی‌دهد؛ فقط نتیجه‌ای را که مدیر با مرجع واقعی وارد می‌کند ثبت می‌کند.</p><div class="form-summary" role="alert"></div><button class="btn" type="submit">ثبت تأیید</button></form>
      <h3 class="mt">تسویه</h3><p class="small">اجازهٔ تسویه جدا از اجازهٔ فروش است و به بانک تأییدشده نیاز دارد.</p><button class="btn secondary" type="button" data-settle="${rd.seller.settlementEnabled ? '0' : '1'}" ${rd.seller.kind === 'platform' ? 'disabled' : ''}>${rd.seller.settlementEnabled ? 'غیرفعال‌کردن تسویه' : 'فعال‌کردن تسویه'}</button>`;
      if (act) act.innerHTML = '<div class="panel"><h3>سابقهٔ تغییرها</h3>' + (rd.history.length ? '<ol class="stack" data-history>' + rd.history.map((h) => `<li><strong>${esc(h.action)}</strong> · <bdi>${esc(new Date(h.at).toLocaleString('fa-IR'))}</bdi>${h.reason ? ' · ' + esc(h.reason) : ''}</li>`).join('') + '</ol>' : '<p class="tiny">هنوز تغییری ثبت نشده است.</p>') + '</div>';
    }
    sec.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-doc-act]'); if (b) { const li = b.closest('[data-doc]'); let reason; if (b.dataset.docAct === 'request_fix') { reason = ($('[data-doc-reason]', sec)?.value || '').trim(); if (!reason) { toast('ابتدا دلیل اصلاح مدرک را در کادر بنویس.'); return; } } const x = await api('POST', `/api/admin/seller-applications/${rd.application.id}/documents/${li.dataset.doc}/review`, { decision: b.dataset.docAct, ...(reason ? { reason } : {}) }); toast(x.ok ? 'بازبینی مدرک ثبت شد.' : errText(x)); loadReadiness(); return; }
      const st = e.target.closest('[data-settle]'); if (st) { const x = await api('PATCH', `/api/admin/sellers/${encodeURIComponent(s.id)}/profile`, { settlementEnabled: st.dataset.settle === '1', expectedVersion: ver, reason: 'تغییر اجازهٔ تسویه' }); if (x.ok) ver = x.j.seller.version; toast(x.ok ? 'وضعیت تسویه به‌روز شد.' : errText(x) + (x.j?.error?.reasons ? ': ' + x.j.error.reasons.map(reasonFa).join('، ') : '')); loadReadiness(); }
    });
    sec.addEventListener('submit', async (e) => {
      const f = e.target.closest('[data-verify-form]'); if (!f) return; e.preventDefault(); const v = (n) => $(`[name=${n}]`, f).value.trim();
      const x = await api('POST', `/api/admin/sellers/${encodeURIComponent(s.id)}/verifications`, { kind: v('kind'), method: v('method'), status: v('status'), ...(v('reference') ? { reference: v('reference') } : {}), ...(v('reason') ? { reason: v('reason') } : {}) });
      if (!x.ok) { $('.form-summary', f).textContent = errText(x); return; } toast('تأیید ثبت شد.'); await loadReadiness(); const r2 = await api('GET', '/api/admin/sellers/' + encodeURIComponent(s.id)); if (r2.ok) ver = r2.j.seller.version;
    });
    loadReadiness();
    const form = strip($('[data-term-form]', main)); if (!form) return; $('[data-preview-single]', form)?.remove();
    const cm = $('[name=termCommissionMode]', form), cv = $('[name=termCommission]', form), dp = $('[name=termDepositPermission]', form), dm = $('[name=termDepositMode]', form), dv = $('[name=termDeposit]', form), sub = $('[name=termSubscription]', form);
    cm.innerHTML = '<option value="inherit">استفاده از پیش‌فرض</option><option value="custom">مقدار اختصاصی</option>'; // صفر اختصاصی = مقدار اختصاصی ۰
    const raw = s.terms || {}; const c = raw.commission || {}; cm.value = c.source === 'default' || c.source === 'default_missing' ? 'inherit' : 'custom'; cv.value = c.bp != null ? c.bp / 100 : '';
    const dpt = raw.deposit || {}; dp.value = dpt.enabled ? 'allow' : 'deny'; dm.value = dpt.source === 'custom' ? 'custom' : 'inherit'; dv.value = dpt.bp != null ? dpt.bp / 100 : '';
    sub.disabled = true; sub.closest('.term-row').insertAdjacentHTML('beforeend', '<p class="tiny">اشتراک از «مشخصات فروشنده» (بالا) با زمان شروع و پایان ویرایش می‌شود.</p>');
    const btn = document.createElement('button'); btn.type = 'submit'; btn.className = 'btn'; btn.textContent = 'ذخیرهٔ شرایط'; $('.form-actions', form).append(btn);
    if (s.kind === 'platform') { $$('select,input,textarea,button', form).forEach((x) => { x.disabled = true; }); $('.form-actions', form).insertAdjacentHTML('afterbegin', '<span class="small">فروشگاه خودمان بدون کمیسیون، اشتراک و بیعانهٔ جدا است و قابل تغییر نیست.</span>'); }
    form.addEventListener('submit', async (e) => {
      e.preventDefault(); const reason = $('#termReason', form).value.trim(); if (reason.length < 5) { toast('دلیل تغییر را بنویس.'); return; }
      const bp = (v) => Math.round(Number(String(v).replace(/[۰-۹]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d))) * 100);
      const body = { reason, expectedVersion: ver, commission: cm.value === 'inherit' ? { mode: 'default' } : { mode: 'custom', bp: bp(cv.value) }, deposit: dp.value === 'deny' ? { enabled: false } : dm.value === 'inherit' ? { enabled: true, mode: 'default' } : { enabled: true, mode: 'custom', bp: bp(dv.value) } };
      const x = await api('PATCH', `/api/admin/sellers/${encodeURIComponent(s.id)}/terms`, body); if (x.ok) { ver = x.j.seller.version; loadReadiness(); } toast(x.ok ? 'شرایط ذخیره شد؛ فقط روی سفارش‌های بعدی اثر دارد.' : errText(x));
    });
  }

  /* ───── ویرایش گروهی ───── */
  async function bulk() {
    const ids = (new URLSearchParams(location.search).get('ids') || '').split(',').filter(Boolean);
    const main = $('main'); const host = $('[data-bulk-targets]'); host.innerHTML = ids.length ? ids.map((i) => `<span class="tag rose"><bdi>${esc(i.slice(0, 8))}</bdi></span>`).join('') : '<span class="tag amber">هیچ فروشنده‌ای انتخاب نشده؛ از فهرست انتخاب کن.</span>';
    const form = strip('[data-bulk-form]'), prevBtn = $('[data-preview-bulk]', form), preview = $('[data-bulk-preview]'), body = $('[data-bulk-preview-body]');
    const apply = strip('[data-apply-bulk]'); $('.tag.amber', preview)?.remove(); apply.textContent = 'اعمال تغییرات';
    const sub = $('[name=bulkSubscription]', form);
    sub.innerHTML = '<option value="unchanged">بدون تغییر</option><option value="none">بدون اشتراک</option><option value="active">اشتراک فعال</option><option value="expired">منقضی</option>';
    sub.closest('.term-row').insertAdjacentHTML('beforeend', '<div class="row wrap" data-sub-dates hidden><label class="small">شروع <input type="datetime-local" name="bulkSubStart" aria-label="شروع اشتراک"></label><label class="small">پایان <input type="datetime-local" name="bulkSubEnd" aria-label="پایان اشتراک"></label></div>');
    sub.addEventListener('change', () => { $('[data-sub-dates]', form).hidden = sub.value !== 'active'; });
    $('[name=bulkCommissionMode]', form).querySelector('[value=zero]')?.remove();
    const eff = $('#bulkEffective', form); eff.disabled = true; eff.closest('.field').hidden = true;
    const bp = (v) => Math.round(Number(String(v).replace(/[۰-۹]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d))) * 100);
    const iso = (v) => v ? new Date(v).toISOString() : null;
    const changes = () => {
      const o = {}; const cm = $('[name=bulkCommissionMode]', form).value, dp = $('[name=bulkDepositPermission]', form).value, dm = $('[name=bulkDepositMode]', form).value;
      if (cm === 'inherit') o.commission = { mode: 'default' }; if (cm === 'custom') o.commission = { mode: 'custom', bp: bp($('[name=bulkCommission]', form).value) };
      if (dp === 'deny') o.deposit = { enabled: false }; else if (dp === 'allow') o.deposit = { enabled: true, ...(dm === 'inherit' ? { mode: 'default' } : dm === 'custom' ? { mode: 'custom', bp: bp($('[name=bulkDeposit]', form).value) } : {}) };
      else if (dm !== 'unchanged') o.deposit = { enabled: true, mode: dm === 'inherit' ? 'default' : 'custom', ...(dm === 'custom' ? { bp: bp($('[name=bulkDeposit]', form).value) } : {}) };
      if (sub.value !== 'unchanged') o.subscription = { state: sub.value, ...(sub.value === 'active' ? { startsAt: iso($('[name=bulkSubStart]', form).value), endsAt: iso($('[name=bulkSubEnd]', form).value) } : {}) };
      return o;
    };
    const SK = { platform_terms_fixed: 'فروشگاه خودمان؛ تغییرناپذیر', not_found: 'پیدا نشد', application_not_approved: 'درخواست همکاری پذیرفته نشده', identity_not_verified: 'هویت تأیید نشده', identity_rejected: 'هویت رد شده', bank_not_verified: 'حساب بانکی تأیید نشده', bank_rejected: 'حساب بانکی رد شده', terms_not_published: 'قرارداد منتشر نشده', terms_not_accepted: 'قرارداد پذیرفته نشده', seller_not_active: 'فروشنده فعال نیست', stale_version: 'تغییر کرده' };
    const reasonFa = (x) => (x.reasons || []).map((c) => c.startsWith('document_not_accepted:') ? 'مدرک تأییدنشده' : SK[c] || c).join('، ');
    const OUT = { change: 'قابل اعمال', unchanged: 'بدون تغییر', excluded: 'مستثنا', blocked: 'مسدود', changed: 'اعمال شد', failed: 'ناموفق' };
    const fmt = (v) => v ? `${v.commissionBp == null ? 'پیش‌فرض' : pct(v.commissionBp)} · بیعانه ${v.depositEnabled ? (v.depositBp == null ? 'پیش‌فرض' : pct(v.depositBp)) : 'غیرفعال'} · اشتراک ${({ none: 'ندارد', active: 'فعال', expired: 'منقضی', exempt: 'معاف' })[v.subscription?.state] || '—'}` : '—';
    const summary = $('.form-summary', form);
    let pv = null, busy = false;
    const invalidate = () => { pv = null; apply.disabled = true; preview.hidden = true; };
    form.addEventListener('input', invalidate); form.addEventListener('change', (e) => { if (e.target.id !== 'confirmBulk' && e.target.id !== 'bulkReason') invalidate(); });
    prevBtn.addEventListener('click', async () => {
      const c = changes();
      if (!ids.length) { summary.textContent = 'ابتدا فروشندگان را از فهرست انتخاب کن.'; return; } if (!Object.keys(c).length) { summary.textContent = 'هیچ تغییری انتخاب نشده است.'; return; } summary.textContent = '';
      const r = await api('POST', '/api/admin/sellers/bulk-edit', { ids, changes: c, mode: 'preview' }); if (!r.ok) { summary.textContent = errText(r); return; }
      pv = r.j; const n = pv.counts;
      body.innerHTML = pv.items.map((x) => `<tr><td>${esc(x.name || x.id)}</td><td>${fmt(x.before)}</td><td>${fmt(x.after)}</td><td>${esc(OUT[x.outcome])}${x.reasons ? ' — ' + esc(reasonFa(x)) : ''}</td></tr>`).join('') + `<tr><td colspan="4" data-counts>درخواست‌شده ${fa(n.requested)} · قابل اعمال ${fa(n.willChange)} · بدون تغییر ${fa(n.unchanged)} · مستثنا ${fa(n.excluded)} · مسدود ${fa(n.blocked)} · شناسهٔ عملیات <bdi>${esc(pv.operationId.slice(0, 8))}</bdi></td></tr>`;
      preview.hidden = false; apply.disabled = !n.willChange;
    });
    apply.addEventListener('click', async () => {
      if (!pv || busy) return; const reason = $('#bulkReason', form).value.trim();
      if (reason.length < 5) { summary.textContent = 'دلیل تغییر گروهی الزامی است (حداقل ۵ نویسه).'; return; } if (!$('#confirmBulk').checked) { toast('ابتدا تأیید هدف‌ها را بزن.'); return; }
      busy = true; apply.disabled = true; const r = await api('POST', '/api/admin/sellers/bulk-edit', { mode: 'apply', previewId: pv.previewId, reason }); busy = false;
      if (!r.ok) { summary.textContent = errText(r) + (r.j?.error?.conflicts ? ' (' + fa(r.j.error.conflicts.length) + ' فروشنده تغییر کرده‌اند؛ دوباره پیش‌نمایش بگیر.)' : ''); if (['stale_version', 'defaults_changed', 'preview_expired', 'preview_not_found'].includes(r.j?.error?.code)) invalidate(); else apply.disabled = false; return; }
      const n = r.j.counts; pv = null; apply.disabled = true;
      body.innerHTML = r.j.items.map((x) => `<tr><td>${esc(x.name || x.id)}</td><td colspan="2"></td><td>${esc(OUT[x.outcome])}${x.reasons ? ' — ' + esc(reasonFa(x)) : ''}</td></tr>`).join('') + `<tr><td colspan="4" data-counts>درخواست‌شده ${fa(n.requested)} · تغییر کرد ${fa(n.changed)} · بدون تغییر ${fa(n.unchanged)} · مستثنا ${fa(n.excluded)} · ناموفق ${fa(n.failed)}${r.j.replayed ? ' · (تکرار همان عملیات؛ اثر جدیدی ثبت نشد)' : ''}</td></tr>`;
      toast(fa(n.changed) + ' فروشنده به‌روز شد؛ فقط سفارش‌های بعدی اثر می‌گیرند.');
    });
  }

  async function termsAdmin() {
    const main = $('main'); const panel = document.createElement('section'); panel.className = 'panel mt'; panel.setAttribute('data-terms-admin', '');
    panel.innerHTML = '<h2 style="font-size:22px">نسخه‌های قرارداد همکاری</h2><p class="small">پیشنهاد ← تأیید مالک (شخصی غیر از سازنده) ← انتشار. نسخهٔ منتشرشده تغییرناپذیر است؛ برای تغییر، نسخهٔ جدید بساز. متن‌ها فقط نمونهٔ آزمایشی‌اند تا متن حقوقی نهایی را مالک تأیید کند.</p><div data-tv-msg role="status" class="small"></div><div class="table-wrap"><table class="table"><thead><tr><th>نسخه</th><th>عنوان</th><th>وضعیت</th><th>شناسهٔ متن</th><th>اقدام</th></tr></thead><tbody data-tv-rows></tbody></table></div><form data-tv-form class="mt"><div class="field"><label for="tvTitle">عنوان</label><input id="tvTitle" name="title" type="text" maxlength="150"></div><div class="field"><label for="tvBody">متن کامل</label><textarea id="tvBody" name="body" rows="8"></textarea></div><div class="field"><label for="tvReason">دلیل انتشار (فقط برای انتشار)</label><input id="tvReason" name="reason" type="text" maxlength="300"></div><div class="row"><button class="btn" type="submit" data-tv-save>ذخیرهٔ پیش‌نویس جدید</button><button class="btn secondary" type="button" data-tv-reset hidden>انصراف از ویرایش</button></div></form>';
    main.append(panel); const rows = $('[data-tv-rows]', panel), msg = $('[data-tv-msg]', panel), form = $('[data-tv-form]', panel); let editing = null;
    const ST2 = { proposed: 'پیشنهادی', approved: 'تأیید مالک شد', published: 'منتشرشده', superseded: 'جایگزین‌شده' };
    const say = (t) => { msg.textContent = t; };
    async function refresh() {
      const r = await api('GET', '/api/admin/seller-terms'); if (!r.ok) { say(errText(r)); return; }
      rows.innerHTML = r.j.items.map((v) => `<tr data-v="${esc(v.id)}"><td>${fa(v.version)}</td><td>${esc(v.title)}</td><td>${esc(ST2[v.status] || v.status)}</td><td><bdi>${esc(v.bodyHash.slice(0, 12))}</bdi></td><td>${['proposed', 'approved'].includes(v.status) ? '<button class="btn secondary sm" data-act="edit">ویرایش</button> ' : ''}${v.status === 'proposed' ? '<button class="btn secondary sm" data-act="approve">تأیید مالک</button>' : ''}${v.status === 'approved' ? '<button class="btn sm" data-act="publish">انتشار</button>' : ''}<button class="btn secondary sm" data-act="view">نمایش متن</button></td></tr>`).join('') || '<tr><td colspan="5">هنوز نسخه‌ای ثبت نشده است.</td></tr>';
    }
    rows.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-act]'); if (!b) return; const id = b.closest('tr').dataset.v; const act = b.dataset.act;
      const g = await api('GET', '/api/admin/seller-terms/' + id); if (!g.ok) { say(errText(g)); return; } const v = g.j.version;
      if (act === 'view' || act === 'edit') { $('#tvTitle', form).value = v.title; $('#tvBody', form).value = v.body; if (act === 'edit') { editing = id; $('[data-tv-save]', form).textContent = 'ذخیرهٔ ویرایش (تأیید قبلی باطل می‌شود)'; $('[data-tv-reset]', form).hidden = false; } else { editing = null; $('[data-tv-save]', form).textContent = 'ذخیرهٔ پیش‌نویس جدید'; } say('متن نسخهٔ ' + fa(v.version) + ' در فرم بارگذاری شد.'); return; }
      if (act === 'approve') { const r = await api('POST', `/api/admin/seller-terms/${id}/owner-approve`, { bodyHash: v.bodyHash }); say(r.ok ? 'تأیید مالک ثبت شد.' : errText(r)); }
      if (act === 'publish') { const reason = $('#tvReason', form).value.trim(); if (reason.length < 5) { say('دلیل انتشار را (حداقل ۵ نویسه) در فرم بنویس.'); return; } const r = await api('POST', `/api/admin/seller-terms/${id}/publish`, { bodyHash: v.bodyHash, reason }); say(r.ok ? 'نسخه منتشر شد.' : errText(r)); }
      await refresh();
    });
    $('[data-tv-reset]', form).addEventListener('click', () => { editing = null; form.reset(); $('[data-tv-save]', form).textContent = 'ذخیرهٔ پیش‌نویس جدید'; $('[data-tv-reset]', form).hidden = true; });
    form.addEventListener('submit', async (e) => {
      e.preventDefault(); const body = { title: $('#tvTitle', form).value.trim(), body: $('#tvBody', form).value.trim() };
      const r = editing ? await api('PATCH', '/api/admin/seller-terms/' + editing, body) : await api('POST', '/api/admin/seller-terms', body);
      say(r.ok ? 'ذخیره شد.' : errText(r)); if (r.ok) { editing = null; form.reset(); $('[data-tv-save]', form).textContent = 'ذخیرهٔ پیش‌نویس جدید'; $('[data-tv-reset]', form).hidden = true; await refresh(); }
    });
    await refresh();
  }

  /* ───── پیش‌فرض‌های سکو (کمیسیون/بیعانه/مبنا/رزرو) ───── */
  async function defaultsPage() {
    const main = $('main'); const form = strip($('[data-preview-form]', main)); if (!form) return;
    const r = await api('GET', '/api/admin/platform-defaults'); if (!r.ok) { main.insertAdjacentHTML('afterbegin', `<div class="notice amber" role="alert">${esc(errText(r))}</div>`); return; }
    const df = r.j.defaults; const setSel = (id, opts) => { const el = $('#' + id, form); const sel = document.createElement('select'); sel.id = id; sel.name = el.name; sel.required = true; sel.setAttribute('aria-describedby', el.getAttribute('aria-describedby') || ''); sel.innerHTML = opts.map(([v, t]) => `<option value="${v}">${esc(t)}</option>`).join(''); el.replaceWith(sel); return sel; };
    const cb = setSel('commissionBase', [['items', 'کالا پس از تخفیف؛ بدون حمل و نصب'], ['items_shipping', 'کالا به‌علاوهٔ حمل']]); const db = setSel('depositBase', [['total', 'مبلغ نهایی همان مرسوله'], ['items', 'مبلغ کالا']]);
    cb.value = df.commissionBase; db.value = df.depositBase;
    const fnum = (bp) => bp == null ? '' : String(bp / 100); $('#defaultCommission', form).value = fnum(df.commissionBp); $('#defaultDeposit', form).value = fnum(df.depositBp); $('#reserveMinutes', form).value = df.holdMinutes;
    for (const id of ['subscriptionDefault', 'payoutPolicy']) { const el = $('#' + id, form); el.disabled = true; el.required = false; el.closest('.field').insertAdjacentHTML('beforeend', '<span class="hint">هنوز به سرور وصل نیست؛ ذخیره نمی‌شود.</span>'); }
    const pillBox = document.createElement('div'); pillBox.className = 'notice amber'; pillBox.setAttribute('data-defaults-state', '');
    const stFa = (st) => st === 'confirmed' ? 'تأییدشده' : st === 'sample' ? 'نمونه/پیشنهادی' : 'تعیین‌نشده';
    const render = (d) => { pillBox.innerHTML = `<div>کمیسیون: <strong>${esc(stFa(d.commissionState))}</strong> · بیعانه: <strong>${esc(stFa(d.depositState))}</strong> · مبنا: <strong>${esc(d.basisState === 'confirmed' ? 'تأییدشده' : d.basisState === 'invalid' ? 'نامعتبر' : 'نمونه')}</strong>. درصدها تا تأیید صریح مالک «نمونه»اند و عدد نهایی تلقی نمی‌شوند.</div>`; };
    render(df); form.prepend(pillBox);
    const cf = document.createElement('label'); cf.className = 'check mt'; cf.innerHTML = '<input type="checkbox" name="confirmed"><span>این مقادیر را به‌عنوان نهایی (تأییدشده توسط مالک) ثبت کن</span>'; $('.form-actions', form).before(cf);
    const sm = document.createElement('div'); sm.className = 'form-summary'; sm.setAttribute('role', 'alert'); form.prepend(sm);
    $$('button[type=submit]', form).forEach((b) => { b.disabled = false; b.textContent = 'ذخیرهٔ پیش‌فرض‌ها'; });
    form.addEventListener('submit', async (e) => {
      e.preventDefault(); sm.textContent = ''; const toBp = (v) => v === '' ? undefined : Math.round(Number(String(v).replace(/[۰-۹]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d))) * 100);
      const body = { commissionBp: toBp($('#defaultCommission', form).value), depositBp: toBp($('#defaultDeposit', form).value), commissionBase: cb.value, depositBase: db.value, holdMinutes: Number($('#reserveMinutes', form).value), confirmed: $('[name=confirmed]', form).checked, reason: $('#defaultReason', form).value.trim() };
      if (body.reason.length < 5) { sm.textContent = 'دلیل تغییر الزامی است (حداقل ۵ نویسه).'; return; }
      const x = await api('PUT', '/api/admin/platform-defaults', body); if (!x.ok) { sm.textContent = errText(x); return; } render(x.j.defaults); toast('پیش‌فرض‌ها ذخیره شد؛ فقط روی سفارش‌های بعدی اثر دارد.');
    });
  }

  /* ───── مشخصات کسب‌وکار ───── */
  async function businessPage() {
    const main = $('main'); const form = strip($('[data-preview-form]', main)); if (!form) return;
    const r = await api('GET', '/api/admin/business-profile'); if (!r.ok) { main.insertAdjacentHTML('afterbegin', `<div class="notice amber" role="alert">${esc(errText(r))}</div>`); return; }
    let p = r.j.profile; const map = { brandName: 'brandName', legalOwner: 'legalName', supportPhone: 'contactPhone', supportEmail: 'contactEmail', publicAddress: 'address' };
    const fill = () => { for (const [id, k] of Object.entries(map)) $('#' + id, form).value = p[k] ?? ''; };
    fill(); $('#legalOwner', form).required = false; $('#publicAddress', form).required = false;
    for (const id of ['ownerType', 'supportHours', 'licenseUrl', 'showSupportPhone', 'showPublicAddress', 'showLicense']) { const el = $('#' + id, form); if (!el) continue; el.disabled = true; el.required = false; }
    const hint = document.createElement('p'); hint.className = 'tiny'; hint.textContent = 'نوع مالک، ساعت پاسخ‌گویی، مجوز و کلیدهای نمایش در فوتر هنوز ذخیره نمی‌شوند؛ تا تأیید مالک چیزی از طرف او ساخته نمی‌شود.'; $('.divider', form)?.before(hint);
    const rf = document.createElement('div'); rf.className = 'field'; rf.innerHTML = '<label for="bpReason">دلیل تغییر <span class="req" aria-hidden="true">*</span></label><input id="bpReason" name="bpReason" maxlength="300">'; $('.form-actions', form).before(rf);
    const sm = document.createElement('div'); sm.className = 'form-summary'; sm.setAttribute('role', 'alert'); form.prepend(sm);
    $$('button[type=submit]', form).forEach((b) => { b.disabled = false; b.textContent = 'ذخیرهٔ مشخصات'; }); $('.form-actions .muted', form)?.remove();
    form.addEventListener('submit', async (e) => {
      e.preventDefault(); sm.textContent = ''; const v = (id) => $('#' + id, form).value.trim(); const reason = v('bpReason'); if (reason.length < 5) { sm.textContent = 'دلیل تغییر الزامی است.'; return; }
      const x = await api('PUT', '/api/admin/business-profile', { brandName: v('brandName') || null, legalName: v('legalOwner') || null, contactPhone: v('supportPhone') || null, contactEmail: v('supportEmail') || null, address: v('publicAddress') || null, expectedVersion: p.version, reason });
      if (!x.ok) { sm.textContent = errText(x); if (x.j?.error?.code === 'stale_version') { const r2 = await api('GET', '/api/admin/business-profile'); if (r2.ok) { p = r2.j.profile; fill(); sm.textContent += ' مقادیر تازه بارگذاری شد.'; } } return; }
      p = x.j.profile; toast('مشخصات ذخیره شد.');
    });
  }

  function notice(msg) { const m = $('main'); m?.insertAdjacentHTML('afterbegin', `<div class="notice amber" role="note"><div><strong>وضعیت: نمایشی</strong><p>${esc(msg)}</p></div></div>`); $$('[data-preview-form] button[type=submit]').forEach((b) => { b.disabled = true; }); }

  demoNotes();
  ({ 'admin-sellers': sellers, 'admin-seller-applications': applications, 'admin-application-review': review, 'admin-seller-detail': detail, 'admin-seller-bulk-edit': bulk,
     'admin-seller-defaults': () => { termsAdmin(); defaultsPage(); },
     'admin-business-settings': () => { businessPage(); } }[page] || (() => {}))();
})();
