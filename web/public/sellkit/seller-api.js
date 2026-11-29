/* اتصال مسیر «فروشنده شوید» به API واقعی. بعد از kit-app.js بارگذاری می‌شود و رفتار نمونهٔ کیت (sessionStorage، کد ثابت ۱۳۷۸) را کنار می‌گذارد.
   اعتبار نهایی همیشه با سرور است؛ اینجا فقط تجربهٔ کاربر و نمایش وضعیت سروری. هیچ داده یا مدرکی در مرورگر نگهداری نمی‌شود. */
(() => {
  'use strict';
  if (window.__khSellApi) return; window.__khSellApi = true;
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const path = location.pathname.replace(/\/$/, '');
  const step = (path.match(/\/seller\/register\/([a-z]+)$/) || [])[1] || (path === '/panel/onboarding' ? 'hub' : '');
  const SECTION_OF = { identity: 'identity', store: 'store', locations: 'locations', bank: 'bank', operations: 'operations' };
  const ALLOWED = {
    identity: ['entityType', 'firstName', 'lastName', 'nationalId', 'birthDate', 'companyName', 'companyType', 'companyNationalId', 'registrationNo', 'registrationDate', 'economicCode', 'representativeName', 'representativeNationalId', 'representativeRole', 'representativeMobile'],
    store: ['storeName', 'storeSlug', 'storeDescription', 'activityType', 'productCategory', 'website', 'socialPage'],
    locations: ['locationType', 'province', 'city', 'landline', 'landlineReason', 'contactMobile', 'postalCode', 'unit', 'businessAddress', 'workingHours', 'sameDispatch', 'sameReturns'],
    bank: ['bankOwner', 'bankName', 'iban', 'accountNo', 'cardNo', 'branch', 'noCard'],
    operations: ['preparationDays', 'customDays', 'coverage', 'shippingType', 'shippingPolicy', 'installation', 'warranty', 'returnsContact', 'returnsMobile'],
  };
  const NUMERIC = ['preparationDays', 'customDays'], BOOL = ['noCard', 'sameDispatch', 'sameReturns'];
  const SENSITIVE_FIELDS = ['nationalId', 'representativeNationalId', 'iban', 'accountNo', 'cardNo'];
  const DOCS = { personalIdentity: 'identity_document', activityLicense: 'activity_license', companyRegistration: 'company_registration', latestChanges: 'latest_changes', representativeIdentity: 'representative_identity', authorization: 'authority_letter', workplacePhoto: 'workplace_photo', productCatalog: 'catalog' };
  const STATUS = { draft: 'پیش‌نویس', submitted: 'ارسال‌شده؛ در صف بررسی', under_review: 'در حال بررسی', changes_requested: 'نیازمند اصلاح', resubmitted: 'ارسال دوباره؛ در صف بررسی', approved: 'پذیرفته‌شده', rejected: 'پذیرفته نشد', withdrawn: 'انصراف داده شد' };
  const FIELD_FA = { identity: 'هویت', store: 'فروشگاه', locations: 'نشانی‌ها', bank: 'اطلاعات تسویه', operations: 'ارسال و خدمات', account: 'حساب' };
  const ERR = { slug_taken: 'این نامک قبلاً استفاده شده است.', stale_version: 'پرونده در جای دیگری تغییر کرده؛ صفحه را تازه کن.', application_locked: 'درخواست در حال بررسی است و فعلاً قابل ویرایش نیست.', file_type_invalid: 'فقط PDF، JPG یا PNG پذیرفته می‌شود.', file_too_large: 'حجم فایل باید حداکثر ۱۰ مگابایت باشد.', terms_not_final: 'متن نهایی شرایط هنوز منتشر نشده است.', terms_changed: 'متن شرایط تغییر کرده است؛ متن تازه را بخوان و دوباره بپذیر.', application_incomplete: 'پرونده هنوز کامل نیست.', unauthorized: 'ابتدا وارد شو.', pii_key_missing: 'سرویس نگهداری امن اطلاعات هنوز تنظیم نشده است.', storage_unavailable: 'فضای امن ذخیرهٔ مدارک هنوز تنظیم نشده است.' };

  const toast = (t) => { $('.toast')?.remove(); const n = document.createElement('div'); n.className = 'toast'; n.setAttribute('role', 'status'); n.textContent = t; document.body.append(n); setTimeout(() => n.remove(), 6000); };
  async function api(method, url, body) {
    try {
      const r = await fetch(url, { method, credentials: 'same-origin', headers: { ...(body ? { 'content-type': 'application/json' } : {}), 'x-requested-with': 'khanehara' }, body: body ? JSON.stringify(body) : undefined });
      let j = null; try { j = await r.json(); } catch { /* غیر JSON */ }
      return { ok: r.ok, status: r.status, j };
    } catch { return { ok: false, status: 0, j: null }; }
  }
  const errText = (r) => r.status === 0 ? 'خطای ارتباط با سرور؛ دوباره تلاش کن.' : r.status >= 500 ? 'سرویس فعلاً در دسترس نیست؛ کمی بعد دوباره تلاش کن.' : (ERR[r.j?.error?.code] || r.j?.error?.message || 'درخواست انجام نشد.');
  const setErr = (el, msg) => { el.setAttribute('aria-invalid', String(!!msg)); const n = el.id && document.getElementById(el.id + '-error'); if (n) n.textContent = msg; };
  const summary = (form, msg) => { const s = $('.form-summary', form); if (s) { s.textContent = msg; if (msg) s.focus?.(); } };

  let me = null, app = null;
  async function load() {
    const m = await api('GET', '/api/auth/me'); me = m.j;
    if (me?.authenticated && step !== 'account' && step !== 'hub') {
      const a = await api('GET', '/api/seller/application'); if (a.ok) app = a.j.application;
    } else if (me?.authenticated && (step === 'account' || step === 'hub')) { const a = await api('GET', '/api/seller/application'); if (a.ok) app = a.j.application; }
    return !!me;
  }

  /* ───── پیش‌پر کردن فیلدها از پروندهٔ سروری (مقدار حساس فقط نقاب‌دار نمایش داده می‌شود و دوباره ارسال نمی‌شود) ───── */
  function prefill() {
    const data = app?.sections?.[SECTION_OF[step]]; if (!data) return;
    const stored = new Set();
    for (const [k, v] of Object.entries(data)) {
      const el = $(`[name="${k}"]`); if (!el || v === '' || v == null) continue;
      if (el.type === 'checkbox') { el.checked = !!v; continue; }
      if (el.type === 'radio') { const r = $(`[name="${k}"][value="${v}"]`); if (r) { r.checked = true; r.dispatchEvent(new Event('change', { bubbles: true })); } continue; }
      if (SENSITIVE_FIELDS.includes(k)) { el.value = ''; el.placeholder = 'ثبت‌شده: ' + v + ' — برای تغییر، مقدار جدید را بنویس'; el.dataset.stored = '1'; el.required = false; stored.add(k); continue; }
      el.value = v;
    }
    $('[name=entityType]:checked')?.dispatchEvent(new Event('change', { bubbles: true }));
  }

  function collect(form) {
    const out = {}; const allow = ALLOWED[SECTION_OF[step]] || [];
    $$('input,select,textarea', form).forEach((el) => {
      const k = el.name; if (!k || !allow.includes(k) || el.type === 'file') return;
      if (el.type === 'radio' && !el.checked) return;
      if (el.type === 'checkbox') { if (BOOL.includes(k)) out[k] = el.checked; return; }
      const hidden = !!el.closest('[hidden]'); const v = String(el.value ?? '').trim();
      if (hidden && !(k === 'entityType')) return;
      if (v === '') { if (el.dataset.stored) return; if (NUMERIC.includes(k)) return; out[k] = ''; return; }
      out[k] = NUMERIC.includes(k) ? Number(v.replace(/[۰-۹]/g, (c) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(c))) : v;
    });
    return out;
  }
  function requiredOk(form) {
    let first = null, n = 0;
    $$('input,select,textarea', form).forEach((el) => {
      if (el.type === 'file' || el.disabled || el.closest('[hidden]')) return;
      const miss = el.required && ((el.type === 'checkbox' && !el.checked) || (!['checkbox', 'radio'].includes(el.type) && !String(el.value).trim()));
      setErr(el, miss ? (el.type === 'checkbox' ? 'این تأیید لازم است.' : 'این بخش را کامل کن.') : ''); if (miss) { n++; first ??= el; }
    });
    summary(form, n ? n.toLocaleString('fa-IR') + ' بخش نیاز به تکمیل دارد.' : ''); first?.focus(); return !n;
  }
  function showServerErrors(form, r) {
    const f = r.j?.error?.fields; let any = false;
    if (Array.isArray(f)) for (const name of f) { const el = $(`[name="${name}"]`, form); if (el) { setErr(el, 'مقدار واردشده معتبر نیست.'); any = true; if (!any) el.focus(); } }
    summary(form, errText(r));
  }

  /* ───── مدارک ───── */
  const b64 = (file) => new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result).split(',')[1] || ''); fr.onerror = rej; fr.readAsDataURL(file); });
  function renderDocs() {
    if (!app) return;
    for (const [inputId, type] of Object.entries(DOCS)) {
      const input = document.getElementById(inputId); if (!input) continue;
      const host = $(`[data-file-preview="${inputId}"]`) || input.parentElement;
      const have = (app.documents || []).filter((d) => d.type === type);
      host.innerHTML = have.map((d) => `<span class="tiny">✓ بارگذاری‌شده (${esc(d.mime.split('/')[1])}، ${Math.ceil(d.size / 1024).toLocaleString('fa-IR')} کیلوبایت)${d.status === 'needs_fix' ? ' — نیازمند اصلاح: ' + esc(d.reason || '') : ''} <button type="button" class="btn secondary" data-doc-del="${esc(d.id)}">حذف</button></span>`).join('<br>');
    }
  }
  document.addEventListener('click', async (e) => {
    const b = e.target.closest?.('[data-doc-del]'); if (!b) return;
    e.preventDefault(); const r = await api('DELETE', '/api/seller/application/documents/' + b.dataset.docDel);
    if (r.ok) { app = r.j.application; renderDocs(); } else toast(errText(r));
  });

  /* ───── ذخیرهٔ هر مرحله ───── */
  async function saveStep(form) {
    if (step === 'documents') {
      for (const [inputId, type] of Object.entries(DOCS)) {
        const f = document.getElementById(inputId)?.files?.[0]; if (!f || document.getElementById(inputId).closest('[hidden]')) continue;
        if (f.size > 10 * 1024 * 1024) return { ok: false, status: 413, j: { error: { code: 'file_too_large' } } };
        const r = await api('POST', '/api/seller/application/documents', { docType: type, contentBase64: await b64(f), ...(type === 'workplace_photo' ? { publicConsent: !!$('#publishWorkplacePhoto')?.checked } : {}) });
        if (!r.ok) return r; app = r.j.application; document.getElementById(inputId).value = '';
      }
      return { ok: true };
    }
    if (step === 'terms') {
      const t = app?.terms; if (!t) return { ok: true };
      if (t.status !== 'published') return { ok: true, note: 'متن نهایی هنوز منتشر نشده؛ پذیرش پس از انتشار ثبت می‌شود.' };
      const r = await api('POST', '/api/seller/application/terms', { versionId: t.id, bodyHash: t.bodyHash, acceptTerms: true, acceptPrivacy: true, marketingConsent: !!$('#marketingConsent')?.checked });
      if (!r.ok && r.j?.error?.code === 'terms_changed') { await load(); renderTerms(); }
      return r;
    }
    if (step === 'review') return api('POST', '/api/seller/application/submit', { confirmAccuracy: true, confirmReview: true });
    const section = SECTION_OF[step]; if (!section) return { ok: true };
    const r = await api('PUT', '/api/seller/application/sections/' + section, { data: collect(form), ...(app?.version ? { expectedVersion: app.version } : {}) });
    if (r.ok && r.j?.application) app = r.j.application; else if (r.j?.error?.code === 'stale_version') { await load(); }
    return r;
  }
  async function journeySubmit(e) {
    const form = e.target.closest?.('[data-journey-form]'); if (!form) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (!(await requiredOkAsync(form))) return;
    const btn = $('button[type=submit]', form); btn.disabled = true;
    try {
      if (step === 'account') return await accountSubmit(form);
      const r = await saveStep(form);
      if (!r.ok) { if (r.status === 422 && r.j?.error?.missing) showMissing(form, r.j.error); else showServerErrors(form, r); return; }
      if (r.note) toast(r.note);
      location.href = form.dataset.next;
    } finally { btn.disabled = false; }
  }
  const requiredOkAsync = async (form) => requiredOk(form);
  document.addEventListener('submit', journeySubmit, true);

  function showMissing(form, err) {
    const m = err.missing || {}; const lines = Object.entries(m).map(([s, f]) => `${FIELD_FA[s] || s}: ${f.length.toLocaleString('fa-IR')} مورد`);
    if ((err.missingDocuments || []).length) lines.push('مدارک الزامی: ' + err.missingDocuments.length.toLocaleString('fa-IR') + ' مورد');
    if (err.termsAccepted === false) lines.push('شرایط همکاری هنوز پذیرفته نشده');
    summary(form, 'پرونده هنوز کامل نیست — ' + lines.join('، ') + '.');
  }
  document.addEventListener('click', async (e) => {
    const b = e.target.closest?.('[data-save-draft]'); if (!b || !step || step === 'account') return;
    e.preventDefault(); e.stopImmediatePropagation(); const form = b.closest('form'); if (!form || step === 'review') return;
    b.disabled = true; const r = await saveStep(form); b.disabled = false;
    if (r.ok) toast('پیش‌نویس ذخیره شد.'); else showServerErrors(form, r);
  }, true);

  /* ───── مرحلهٔ حساب: OTP واقعی (همان API ورود) ───── */
  async function accountSubmit(form) {
    const mobile = $('#mobile').value.trim();
    if (!me?.authenticated) {
      const code = $('#otp')?.value.trim(); if (!code) { setErr($('#otp'), 'کد ورود را بنویس.'); return; }
      const r = await api('POST', '/api/auth/otp/verify', { mobile, code });
      if (!r.ok) { setErr($('#otp'), r.status === 0 || r.status >= 500 ? errText(r) : 'کد یا شماره درست نیست یا منقضی شده است.'); return; }
    }
    const s = await api('POST', '/api/seller/application'); if (!s.ok) { summary(form, errText(s)); return; }
    const email = $('#email')?.value.trim();
    if (email) { const r = await api('PUT', '/api/seller/application/sections/account', { data: { email } }); if (!r.ok) { setErr($('#email'), 'ایمیل معتبر نیست.'); return; } }
    location.href = form.dataset.next;
  }
  function setupAccount() {
    const otp = $('#otp'); if (otp) { otp.removeAttribute('data-validate'); otp.setAttribute('maxlength', '10'); otp.placeholder = 'کد ورود'; }
    $$('[data-validate=demo-otp]').forEach((x) => x.removeAttribute('data-validate'));
    if (me?.authenticated) { // قبلاً وارد شده؛ کد لازم نیست
      const m = $('#mobile'); if (m) { m.value = me.user?.mobile || ''; m.readOnly = true; }
      if (otp) { otp.required = false; const f = otp.closest('.field'); if (f) f.hidden = true; }
      $('[data-send-otp]')?.setAttribute('hidden', '');
    }
    document.addEventListener('click', async (e) => {
      const b = e.target.closest?.('[data-send-otp]'); if (!b) return;
      e.preventDefault(); e.stopImmediatePropagation();
      const mobile = $('#mobile').value.trim(); if (!/^09[0-9۰-۹]{9}$/.test(mobile)) { setErr($('#mobile'), 'شمارهٔ همراه باید ۱۱ رقم و با ۰۹ شروع شود.'); return; }
      const r = await api('POST', '/api/auth/otp/request', { mobile });
      toast(r.ok ? 'درخواست کد ثبت شد. در این نسخهٔ آزمایشی پیامک واقعی ارسال نمی‌شود؛ کد ورود آزمایشی را از مدیر محیط بگیر.' : errText(r)); $('#otp')?.focus();
    }, true);
    // متن‌های نمونهٔ کیت که کد ثابت را ادعا می‌کنند حذف می‌شوند
    $$('p,span,li,.hint').forEach((n) => { if (n.children.length === 0 && /۱۳۷۸|1378/.test(n.textContent)) n.textContent = 'کد ورود از طریق پیامک ارسال می‌شود؛ در محیط آزمایشی پیامک واقعی فعال نیست.'; });
  }

  /* ───── بازبینی/وضعیت/هاب از وضعیت سروری ───── */
  const card = (html) => { const d = document.createElement('section'); d.className = 'form-section summary-card'; d.innerHTML = html; return d; };
  function renderReview() {
    const form = $('[data-journey-form]'); if (!form || !app) return;
    const m = app.missing || {}; const rows = ['identity', 'store', 'locations', 'bank', 'operations'].map((s) => `<li>${FIELD_FA[s]}: ${m[s]?.length ? `<strong>ناقص (${m[s].length.toLocaleString('fa-IR')} مورد)</strong> — <a href="/seller/register/${s}">تکمیل</a>` : '✓ کامل'}</li>`);
    rows.push(`<li>مدارک: ${app.missingDocuments.length ? `<strong>ناقص</strong> — <a href="/seller/register/documents">تکمیل</a>` : '✓ کامل'}</li>`);
    rows.push(`<li>شرایط همکاری: ${app.terms?.accepted ? '✓ پذیرفته‌شده' : app.terms?.status === 'published' ? '<strong>پذیرفته نشده</strong> — <a href="/seller/register/terms">مشاهده</a>' : 'متن نهایی هنوز منتشر نشده؛ پس از انتشار باید پذیرفته شود'}</li>`);
    const s = app.sections || {}; const mk = (k, v) => v ? `<li>${k}: <bdi>${esc(v)}</bdi></li>` : '';
    rows.push(mk('نام فروشگاه', s.store?.storeName), mk('نامک', s.store?.storeSlug), mk('کد ملی', s.identity?.nationalId), mk('شبا', s.bank?.iban), mk('شمارهٔ کارت', s.bank?.cardNo));
    form.prepend(card('<h2>خلاصهٔ پروندهٔ تو (اطلاعات حساس نقاب‌دار است)</h2><ul>' + rows.join('') + '</ul>'));
    if (!app.editable) { $('button[type=submit]', form).disabled = true; summary(form, 'این درخواست در وضعیت «' + (STATUS[app.status] || app.status) + '» است و ارسال دوباره ندارد.'); }
  }
  function renderStatus() {
    $$('[data-status-panel]').forEach((p) => { p.hidden = true; }); const tabs = $('[data-status-view]')?.parentElement; if (tabs) tabs.hidden = true;
    const host = $('.journey-main') || $('main'); if (!host) return;
    if (!app) { host.append(card('<h2>هنوز درخواستی ثبت نشده</h2><p>برای شروع، <a href="/seller/register/account">درخواست همکاری</a> را آغاز کن.</p>')); return; }
    const hist = (app.history || []).map((h) => `<li>${esc(STATUS[h.to] || h.action)}${h.message ? ' — ' + esc(h.message) : ''}</li>`).join('');
    const bad = (app.documents || []).filter((d) => d.status === 'needs_fix').map((d) => `<li>مدرک «${esc(d.type)}»: ${esc(d.reason || '')}</li>`).join('');
    const withdraw = ['submitted', 'under_review', 'changes_requested', 'resubmitted', 'draft'].includes(app.status) ? '<button class="btn secondary mt" type="button" data-withdraw>انصراف از درخواست</button>' : '';
    const edit = app.editable ? '<a class="btn mt" href="/seller/register/review">ادامه / اصلاح و ارسال</a>' : '';
    const ok = app.status === 'approved' ? '<p>درخواستت پذیرفته شد. فروشگاهت با وضعیت «معلق» ساخته شد؛ فعال‌سازی فروش، شرایط مالی و تسویه جداگانه و با تأیید مدیر انجام می‌شود. <a href="/panel/onboarding">چک‌لیست شروع</a></p>' : '';
    host.append(card(`<h2>وضعیت: ${esc(STATUS[app.status] || app.status)}</h2>${app.publicMessage ? `<p>${esc(app.publicMessage)}</p>` : ''}${app.awaitingFinalTerms ? '<p>متن نهایی شرایط همکاری هنوز منتشر نشده؛ پس از انتشار باید آن را بپذیری.</p>' : ''}${bad ? '<ul>' + bad + '</ul>' : ''}${ok}<h3>تاریخچه</h3><ul>${hist}</ul>${edit}${withdraw}`));
  }
  document.addEventListener('click', async (e) => {
    if (!e.target.closest?.('[data-withdraw]')) return; if (!confirm('انصراف از درخواست؟ این کار قابل بازگشت نیست.')) return;
    const r = await api('POST', '/api/seller/application/withdraw'); if (r.ok) { location.reload(); } else toast(errText(r));
  });
  function renderTerms() {
    const t = app?.terms; const form = $('[data-journey-form]'); if (!form) return;
    $('[data-terms-card]')?.remove();
    const msg = !t ? 'متن شرایط همکاری هنوز در سیستم ثبت نشده است.' : t.final ? (t.accepted ? 'نسخهٔ ' + t.version.toLocaleString('fa-IR') + ' را پذیرفته‌ای.' : 'نسخهٔ ' + t.version.toLocaleString('fa-IR') + ' منتشر شده است؛ متن را بخوان و بپذیر.') : 'این متن هنوز «پیش‌نویس پیشنهادی» است و نسخهٔ نهایی نیست؛ پذیرش پس از انتشار نسخهٔ نهایی ثبت می‌شود. می‌توانی درخواست را ارسال کنی و بعد از انتشار پذیرش را کامل کنی.';
    const c = card('<h2 data-terms-title></h2><p data-terms-msg></p><div data-terms-body class="terms-body" tabindex="0" role="region" aria-label="متن کامل شرایط همکاری" style="white-space:pre-wrap;max-height:22rem;overflow:auto;border:1px solid currentColor;border-radius:8px;padding:1rem;margin:.75rem 0"></div><p class="tiny" data-terms-meta></p>');
    c.setAttribute('data-terms-card', ''); form.prepend(c);
    $('[data-terms-title]', c).textContent = t ? t.title + (t.final ? '' : ' (پیش‌نویس)') : 'متن شرایط همکاری';
    $('[data-terms-msg]', c).textContent = msg;
    if (t) { $('[data-terms-body]', c).textContent = t.body; $('[data-terms-meta]', c).textContent = 'نسخهٔ ' + t.version.toLocaleString('fa-IR') + ' · شناسهٔ متن: ' + t.bodyHash.slice(0, 12); } else $('[data-terms-body]', c).remove();
    if (t && !t.final) $$('#acceptTerms,#acceptPrivacy', form).forEach((x) => { x.required = false; });
    if (t && t.accepted) $$('#acceptTerms,#acceptPrivacy', form).forEach((x) => { x.checked = true; });
  }
  function renderHub() {
    const host = $('.journey-main') || $('main'); if (!host) return;
    host.prepend(card(app ? `<h2>درخواست همکاری: ${esc(STATUS[app.status] || app.status)}</h2><p><a class="btn" href="/seller/register/status">دیدن وضعیت</a></p>` : '<h2>درخواستی ثبت نشده</h2><p><a class="btn" href="/seller/register/account">شروع همکاری</a></p>'));
    if (app?.status === 'approved' && app.sellerId) renderStoreProfile(host, app.sellerId);
  }
  async function renderStoreProfile(host, sid) {
    const c = card('<h2>مشخصات فروشگاه</h2><p class="small">لوگو، نشانی مبدأ/انبار/مرجوعی و شخص تماس. تغییر هویت یا حساب بانکی از اینجا انجام نمی‌شود و تأیید مدیر را دوباره لازم دارد.</p><div class="form-summary" role="status" data-sp-msg></div><div data-sp-logo></div><div data-sp-forms></div>'); c.setAttribute('data-store-profile', ''); host.append(c);
    const msg = (t) => { $('[data-sp-msg]', c).textContent = t; };
    const base = '/api/seller/' + sid;
    const logo = $('[data-sp-logo]', c);
    const img = document.createElement('img'); img.alt = 'لوگوی فروشگاه'; img.width = 96; img.height = 96; img.hidden = true; img.style.objectFit = 'contain'; logo.append(img);
    img.onload = () => { img.hidden = false; }; img.src = '/api/files/seller-logo/' + sid + '?t=' + Date.now();
    const lbl = document.createElement('label'); lbl.textContent = 'لوگوی فروشگاه (JPG یا PNG، حداکثر ۱ مگابایت) '; const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/png,image/jpeg'; inp.id = 'storeLogo'; lbl.append(inp); logo.append(lbl);
    inp.addEventListener('change', async () => {
      const f = inp.files?.[0]; if (!f) return; if (f.size > 1024 * 1024) { msg('حجم لوگو باید حداکثر ۱ مگابایت باشد.'); return; }
      const r = await api('POST', base + '/logo', { contentBase64: await b64(f) }); if (!r.ok) { msg(errText(r)); return; } img.hidden = true; img.src = r.j.logoUrl + '?t=' + Date.now(); msg('لوگو ذخیره شد.');
    });
    const g = await api('GET', base + '/addresses'); const have = {}; (g.ok ? g.j.addresses : []).forEach((a) => { have[a.kind] = a; });
    const KIND = { origin: 'نشانی مبدأ ارسال', warehouse: 'نشانی انبار', returns: 'نشانی مرجوعی' }; const forms = $('[data-sp-forms]', c);
    for (const [k, title] of Object.entries(KIND)) {
      const f = document.createElement('form'); f.setAttribute('data-addr', k); f.noValidate = true; const v = have[k] || {};
      f.innerHTML = '<h3></h3><div class="field-grid"><div class="field"><label>استان<input name="province" maxlength="60"></label></div><div class="field"><label>شهر<input name="city" maxlength="60"></label></div><div class="field"><label>نشانی<textarea name="address" maxlength="400"></textarea></label></div><div class="field"><label>کد پستی<input name="postalCode" inputmode="numeric" dir="ltr" maxlength="10"></label></div><div class="field"><label>نام تحویل‌گیرنده/مسئول<input name="contactName" maxlength="100"></label></div><div class="field"><label>همراه مسئول<input name="contactMobile" inputmode="numeric" dir="ltr" maxlength="11"></label></div></div><button class="btn secondary" type="submit">ذخیرهٔ ' + k + '</button>';
      $('h3', f).textContent = title; $('button', f).textContent = 'ذخیرهٔ ' + title;
      for (const [n, val] of [['province', v.province], ['city', v.city], ['address', v.address], ['postalCode', v.postalCode], ['contactName', v.contactName], ['contactMobile', v.contactMobile]]) $(`[name=${n}]`, f).value = val ?? '';
      f.addEventListener('submit', async (e) => { e.preventDefault(); const body = {}; for (const n of ['province', 'city', 'address', 'postalCode', 'contactName', 'contactMobile']) { const x = $(`[name=${n}]`, f).value.trim(); if (x) body[n] = x.replace(/[۰-۹]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)); } const r = await api('PUT', base + '/addresses/' + k, body); msg(r.ok ? title + ' ذخیره شد.' : errText(r)); });
      forms.append(f);
    }
    const cf = document.createElement('form'); cf.setAttribute('data-contact', ''); cf.noValidate = true; const ct = g.ok ? g.j.contact : null;
    cf.innerHTML = '<h3>شخص تماس</h3><div class="field-grid"><div class="field"><label>نام<input name="name" maxlength="100"></label></div><div class="field"><label>سمت<input name="roleTitle" maxlength="60"></label></div><div class="field"><label>همراه<input name="mobile" inputmode="numeric" dir="ltr" maxlength="11"></label></div><div class="field"><label>ایمیل<input name="email" type="email" dir="ltr" maxlength="120"></label></div></div><button class="btn secondary" type="submit">ذخیرهٔ شخص تماس</button>';
    for (const n of ['name', 'roleTitle', 'mobile', 'email']) $(`[name=${n}]`, cf).value = ct?.[n] ?? '';
    cf.addEventListener('submit', async (e) => { e.preventDefault(); const body = {}; for (const n of ['name', 'roleTitle', 'mobile', 'email']) { const x = $(`[name=${n}]`, cf).value.trim(); if (x) body[n] = x.replace(/[۰-۹]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)); } const r = await api('PUT', base + '/contact', body); msg(r.ok ? 'شخص تماس ذخیره شد.' : errText(r)); });
    forms.append(cf);
  }

  (async function init() {
    if (step === 'account') await load(); else await load();
    if (step === 'account') setupAccount();
    if (me && !me.authenticated && step && step !== 'account' && step !== 'hub') { location.href = '/seller/register/account'; return; }
    if (step === 'account' || !step) return;
    if (['identity', 'store', 'locations', 'bank', 'operations'].includes(step)) prefill();
    if (step === 'documents') renderDocs();
    if (step === 'terms') renderTerms();
    if (step === 'review') renderReview();
    if (step === 'status') renderStatus();
    if (step === 'hub') renderHub();
    if (!app && ['identity', 'store', 'locations', 'bank', 'documents', 'operations', 'terms', 'review'].includes(step) && me?.authenticated) { await api('POST', '/api/seller/application'); }
  })();
})();
