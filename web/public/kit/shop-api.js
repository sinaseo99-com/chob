/* اتصال سبد، تسویه، جزئیات سفارش و حساب فروشگاه به API سرور (مرحلهٔ ۳: ثبت سفارش بدون پرداخت).
   مارک‌آپ و کلاس‌ها همان کیت طراحی‌اند؛ فقط منبع داده localStorage نیست و قیمت/موجودی/کمیسیون از سرور می‌آید.
   پس از app.js بارگذاری می‌شود. هیچ مبلغی در کلاینت محاسبه نمی‌شود (فقط نمایش رشتهٔ ریال سرور با BigInt). پرداخت آزمایشی این مرحله فعال نیست. */
(() => {
  'use strict';
  if (window.__khShop) return; window.__khShop = true;
  const PAGE = document.body.dataset.page || 'home';
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const nf = new Intl.NumberFormat('fa-IR'), fa = (x) => nf.format(x);
  const money = (x) => { const v = BigInt(x), a = v < 0n ? -v : v; return (v < 0n ? '−' : '') + fa(a / 10n) + (a % 10n ? '٫' + fa(a % 10n) : '') + ' <small class="unit">تومان</small>'; };
  const icon = (n) => `<svg class="icon" aria-hidden="true"><use href="#i-${n}"></use></svg>`;
  const normal = (s) => String(s ?? '').replace(/[يى]/g, 'ی').replace(/ك/g, 'ک').replace(/[۰-۹]/g, (c) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(c)).replace(/[٠-٩]/g, (c) => '٠١٢٣٤٥٦٧٨٩'.indexOf(c)).replace(/‌/g, ' ').trim();
  const img = (n) => `/kit/images/${encodeURIComponent(n || 'cream-sofa')}.jpg`;
  let toastTimer;
  const toast = (text) => { $('.toast')?.remove(); const d = document.createElement('div'); d.className = 'toast'; d.setAttribute('role', 'status'); d.innerHTML = icon('check') + `<span>${esc(text)}</span>`; document.body.append(d); clearTimeout(toastTimer); toastTimer = setTimeout(() => d.remove(), 4200); };
  const K = window.KH || { products: [], sellers: [] };
  const productBySlug = (s) => K.products.find((p) => p.id === s);

  const PAY = { unpaid: 'پرداخت‌نشده', deposit_paid: 'بیعانه پرداخت‌شده', paid: 'پرداخت‌شده', refunded: 'بازگشت وجه' };
  const FUL = { new: 'جدید', processing: 'در حال آماده‌سازی', ready: 'آماده ارسال', cancelled: 'لغوشده' };
  const SHIP = { not_shipped: 'ارسال‌نشده', shipped: 'ارسال‌شده', delivered: 'تحویل‌شده' };
  const ORD = { placed: 'ثبت‌شده؛ در انتظار پرداخت', cancelled: 'لغوشده', expired: 'منقضی‌شده' };
  const dtf = new Intl.DateTimeFormat('fa-IR', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Tehran' });
  const when = (v) => { const d = new Date(String(v).includes('T') ? v : String(v).replace(' ', 'T') + 'Z'); return isNaN(d) ? '' : dtf.format(d); };
  const ERR = { insufficient_stock: 'موجودی کافی نیست.', variant_not_found: 'این محصول یا تنوع در دسترس نیست.', unavailable: 'برخی کالاها دیگر در دسترس نیستند؛ سبد را بازبینی کن.', cart_empty: 'سبد خرید خالی است.', address_not_found: 'نشانی انتخاب‌شده معتبر نیست.', commission_not_set: 'کمیسیون این فروشنده هنوز تعیین نشده؛ ثبت سفارش ممکن نیست.', deposit_not_set: 'درصد بیعانهٔ این فروشنده هنوز تعیین نشده؛ ثبت سفارش ممکن نیست.', not_cancellable: 'این سفارش از این مسیر قابل لغو نیست.', address_limit: 'حداکثر ۱۰ نشانی می‌توانی ذخیره کنی.' };

  async function api(method, url, body) {
    try {
      const r = await fetch(url, { method, credentials: 'same-origin', headers: { ...(body ? { 'content-type': 'application/json' } : {}), 'x-requested-with': 'khanehara' }, body: body ? JSON.stringify(body) : undefined });
      let d = null; try { d = await r.json(); } catch { /* بدنهٔ غیر JSON */ }
      return { ok: r.ok, status: r.status, data: d, code: d?.error?.code, message: ERR[d?.error?.code] || d?.error?.message || (r.status >= 500 ? 'خطای سرور؛ کمی بعد دوباره تلاش کن.' : 'درخواست انجام نشد.') };
    } catch { return { ok: false, status: 0, data: null, message: 'ارتباط با سرور برقرار نشد.' }; }
  }
  const state = { me: null, cart: null };
  /** خطای موقت (شبکه/۵۰۳/۵xx) با ۴۰۱ و ۴۰۴ و «فهرست خالی» فرق دارد؛ دکمهٔ تلاش دوباره می‌گیرد. */
  const isTransient = (r) => !r.ok && (r.status === 0 || r.status >= 500);
  const retryBox = (r, again) => `<div class="empty-state" role="alert"><h2>الان نمی‌توانیم اطلاعات را بگیریم</h2><p>${esc(r.message)} این به معنی خالی‌بودن یا نبودن سفارش نیست.</p><button class="btn" type="button" data-retry="${again}">تلاش دوباره</button></div>`;
  const loginUrl = () => '/login?return=' + encodeURIComponent(location.pathname);
  const toLogin = () => { location.href = loginUrl(); };
  async function loadMe() { const r = await api('GET', '/api/auth/me'); state.meError = isTransient(r) ? r : null; state.me = r.ok && r.data?.authenticated ? r.data.user : null; return state.me; }
  function setCount(n) { window.__khCartCount = n || 0; $$('[data-cart-count]').forEach((x) => { x.textContent = fa(n || 0); x.hidden = !n; }); }
  async function loadCart() { const r = await api('GET', '/api/cart'); state.cartError = isTransient(r) ? r : null; if (r.ok) { state.cart = r.data.cart; setCount(state.cart.itemCount); } else if (r.status === 401) { state.cart = null; setCount(0); } return r; }

  /* ───── افزودن به سبد (کارت محصول و صفحهٔ محصول) ───── */
  const variantsOf = (p) => (p.variants && p.variants.length ? p.variants : [{ name: 'پیش‌فرض', sku: p.sku, price: null, stock: p.stock }]);
  const selectedSku = (p) => { const s = $('#variant-select'); return s && s.value ? s.value : variantsOf(p)[0].sku; };
  async function addToCart(btn) {
    const slug = btn.dataset.add, p = productBySlug(slug); if (!p) { toast('این محصول پیدا نشد.'); return; }
    const current = btn.hasAttribute('data-add-current');
    const vs = variantsOf(p);
    if (!current && vs.length > 1) { toast('این محصول چند تنوع دارد؛ تنوع را در صفحهٔ محصول انتخاب کن.'); setTimeout(() => { location.href = '/p/' + encodeURIComponent(slug); }, 900); return; }
    if (!state.me && !(await loadMe())) { toLogin(); return; }
    const sku = current ? selectedSku(p) : vs[0].sku;
    const q = current ? Math.max(1, Number(normal($('#product-qty')?.textContent || '1')) || 1) : 1;
    if (!state.cart) await loadCart();
    const have = state.cart?.groups.flatMap((g) => g.items).find((i) => i.product === slug && i.sku === sku)?.qty || 0;
    btn.disabled = true;
    const r = await api('PUT', '/api/cart/items', { product: slug, sku, qty: Math.min(99, have + q) });
    btn.disabled = false;
    if (r.status === 401) { toLogin(); return; }
    if (!r.ok) { toast(r.code === 'insufficient_stock' && r.data?.error?.available !== undefined ? `موجودی کافی نیست؛ ${fa(r.data.error.available)} عدد موجود است.` : r.message); return; }
    state.cart = r.data.cart; setCount(state.cart.itemCount); toast('به سبد خرید اضافه شد');
  }

  /* تصاویر تنوع انتخاب‌شده (اولین = اصلی)؛ تنوع بدون تصویر اختصاصی ⇒ گالری عمومی محصول. */
  function showVariantGallery(p, v) {
    const main = $('#gallery-main-image'), th = $('#gallery-thumbnails'); if (!main || !th) return;
    const vg = p.variantGallery && p.variantGallery[v.sku]; const g = vg ? vg.gallery : p.gallery, alts = vg ? vg.galleryAlts : p.galleryAlts; if (!g || !g.length) return;
    const src = (n) => (/^\//.test(n) ? n : img(n));
    main.src = src(g[0]); main.alt = (alts && alts[0]) || p.title;
    th.innerHTML = g.map((n, i) => `<button class="gallery-thumb ${i ? '' : 'active'}" data-gallery="${esc(n)}" aria-label="نمای ${fa(i + 1)} ${esc(p.title)}" aria-pressed="${!i}"><img src="${esc(src(n))}" alt="${esc((alts && alts[i]) || 'نمای ' + fa(i + 1))}" width="1536" height="1024"></button>`).join('');
    document.body.dataset.variantGallery = v.sku;
  }
  /* ───── صفحهٔ محصول: انتخاب تنوع واقعی ───── */
  function initProductVariants() {
    const root = $('[data-product-detail]'); if (!root) return;
    const p = productBySlug(root.dataset.productId); if (!p) return;
    const vs = variantsOf(p); if (vs.length < 2) return;
    const host = $('.color-options')?.parentElement || $('.product-info'); if (!host) return;
    const wrap = document.createElement('div'); wrap.className = 'field mt';
    wrap.innerHTML = `<label for="variant-select">انتخاب تنوع</label><select id="variant-select">${vs.map((v) => `<option value="${esc(v.sku)}"${v.stock ? '' : ' disabled'}>${esc(v.name)}${v.stock ? '' : ' (ناموجود)'}</option>`).join('')}</select><span class="small muted" id="variant-note" aria-live="polite"></span>`;
    host.prepend(wrap);
    const sel = $('#variant-select', wrap), price = (v) => v.price || p.basePrice || p.price;
    const apply = () => { const v = vs.find((x) => x.sku === sel.value) || vs[0]; showVariantGallery(p, v); $$('[data-current-price]').forEach((x) => { x.innerHTML = money(price(v)); }); $$('[data-current-sku]').forEach((x) => { x.textContent = v.sku; }); $('#variant-note', wrap).textContent = v.stock ? '' : 'این تنوع فعلاً ناموجود است.'; };
    const firstOk = vs.find((v) => v.stock); if (firstOk) sel.value = firstOk.sku;
    sel.addEventListener('change', apply); apply();
  }

  /* ───── سبد خرید ───── */
  const itemIssues = (i) => i.issues.map((x) => x === 'unavailable' ? 'این کالا دیگر در دسترس نیست؛ آن را از سبد حذف کن.' : `موجودی کافی نیست (${fa(i.available)} عدد موجود)`);
  function cartLine(i) {
    const p = productBySlug(i.product); const href = '/p/' + encodeURIComponent(i.product);
    const key = `data-slug="${esc(i.product)}" data-sku="${esc(i.sku)}"`;
    return `<div class="cart-line"><a href="${href}"><img src="${img(i.image)}" alt="${esc(i.title)}" width="1536" height="1024"></a><div><h3><a href="${href}">${esc(i.title)}</a></h3><p>${i.variant && i.variant !== 'پیش‌فرض' ? 'تنوع: ' + esc(i.variant) + ' · ' : ''}${p?.ready ? 'آماده ارسال' : 'سفارش ساخت'}</p>${i.issues.length ? `<p class="field-error" role="alert">${esc(itemIssues(i).join(' · '))}</p>` : ''}<div class="cart-line-actions"><div class="qty"><button type="button" data-cq="-1" ${key} aria-label="کم کردن تعداد ${esc(i.title)}">−</button><span aria-live="polite">${fa(i.qty)}</span><button type="button" data-cq="1" ${key} aria-label="زیاد کردن تعداد ${esc(i.title)}">+</button></div><button type="button" class="icon-btn" data-cr ${key} aria-label="حذف ${esc(i.title)}">${icon('trash')}</button></div></div><span class="line-price">${money(i.lineTotal)}</span></div>`;
  }
  const depositNote = (g) => g.deposit.enabled ? `<span class="pill">بیعانهٔ این فروشنده: ${g.deposit.bp === null ? 'تعیین‌نشده' : fa(g.deposit.bp / 100) + '٪'}</span>` : '<span class="pill outline">پرداخت کامل</span>';
  function summaryHtml(c, checkout) {
    return `<h2>خلاصه سفارش</h2><dl><dt>جمع کالاها</dt><dd>${money(c.subtotal)}</dd><dt>ارسال</dt><dd>${money(c.shipping)}</dd></dl><div class="total-row"><strong>مبلغ کل</strong><span class="price">${money(c.total)}</span></div>${c.groups.some((g) => g.deposit.enabled) ? `<div class="divider"></div><dl><dt>مجموع بیعانهٔ فروشندگانِ دارای بیعانه (در مرحلهٔ پرداخت)</dt><dd>${money(c.deposit)}</dd></dl>` : ''}<p class="small muted mt">هر فروشنده یک مرسولهٔ جدا با ارسال جدا دارد. قیمت‌ها را سرور محاسبه می‌کند.</p>${checkout ? `<button class="btn block" type="submit" form="checkout-form" id="place-order" ${c.payable ? '' : 'disabled'}>ثبت سفارش (بدون پرداخت)</button><p class="small">پرداخت در مرحلهٔ بعد فعال می‌شود؛ تا آن زمان کالا فقط برای مدتی محدود برایت رزرو می‌ماند.</p>` : `<a class="btn block" ${c.payable ? 'href="/checkout"' : 'aria-disabled="true" href="#" data-blocked'}>ادامه و تکمیل سفارش</a>${c.payable ? '' : '<p class="small field-error" role="alert">ابتدا مشکل کالاهای مشخص‌شده را برطرف کن.</p>'}`}<div class="divider"></div><div class="row small muted">${icon('shield')}<span>پرداخت واقعی در این نسخه وجود ندارد.</span></div>`;
  }
  function renderCart() {
    const root = $('#cart-content'); if (!root) return; const c = state.cart;
    if (state.meError || state.cartError) { root.innerHTML = retryBox(state.meError || state.cartError, 'cart'); return; }
    if (!state.me) { root.innerHTML = `<div class="empty-state">${icon('user')}<h2>برای دیدن سبد وارد شو</h2><p>سبد خرید به حساب تو وصل است و روی هر دستگاه همان را می‌بینی.</p><a class="btn" href="${loginUrl()}">ورود با شماره همراه</a></div>`; return; }
    if (!c || !c.groups.length) { root.innerHTML = `<div class="empty-state">${icon('cart')}<h2>سبدت منتظر انتخاب توست</h2><p>محصولاتی را که دوست داری ببین و انتخابت را به سبد اضافه کن.</p><a class="btn" href="/category">دیدن محصولات</a></div>`; return; }
    root.innerHTML = `<div class="commerce-layout"><div>${c.groups.map((g) => `<section class="cart-group"><header class="cart-group-head"><h2><a href="/s/${encodeURIComponent(g.seller.id)}">${esc(g.seller.name)}</a></h2>${depositNote(g)}</header>${g.items.map(cartLine).join('')}<div class="row between small muted" style="padding:15px 20px"><span>${icon('truck')} ارسال از ${esc(g.seller.city)}</span><span>${money(g.shipping)}</span></div></section>`).join('')}<div class="alert">${icon('info')}<span>مرسوله و شرایط تحویل هر فروشنده مستقل است.</span></div></div><aside class="summary">${summaryHtml(c, false)}</aside></div>`;
  }
  /* تغییر تعداد پشت‌سرهم و به‌ترتیب اجرا می‌شود: هر عملیات تعداد را از آخرین پاسخ سرور حساب می‌کند (نه عکس قدیمی سبد)،
     پس کلیک‌های سریع و پاسخ‌های نامرتب نتیجهٔ اشتباه نمی‌دهند. body[data-cart-busy] تا پایان همهٔ عملیات‌های در صف «۱» است. */
  let qtyChain = Promise.resolve(), qtyPending = 0;
  function changeQty(slug, sku, delta) {
    qtyPending++; document.body.dataset.cartBusy = '1';
    const run = () => changeQtyNow(slug, sku, delta).catch(() => {}).finally(() => { qtyPending--; if (!qtyPending) document.body.dataset.cartBusy = '0'; });
    qtyChain = qtyChain.then(run, run); return qtyChain;
  }
  /* رفتن به صفحهٔ دیگر (مثلاً تسویه) تا پایان تغییرهای تعدادِ در صف معطل می‌شود؛ وگرنه صفحهٔ بعد سبدِ نیمه‌به‌روز را می‌خواند. */
  document.addEventListener('click', (e) => {
    if (!qtyPending || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey) return;
    const a = e.target instanceof Element ? e.target.closest('a[href]') : null; if (!a || a.target === '_blank' || a.hasAttribute('download')) return;
    const h = a.getAttribute('href') || ''; if (!h || h[0] === '#' || /^(mailto|tel|javascript):/i.test(h)) return;
    e.preventDefault(); e.stopImmediatePropagation(); qtyChain.then(() => { location.href = a.href; });
  }, true);
  async function changeQtyNow(slug, sku, delta) {
    const cur = state.cart?.groups.flatMap((g) => g.items).find((i) => i.product === slug && i.sku === sku); if (!cur) return;
    const n = cur.qty + delta; if (n > 99) { toast('حداکثر ۹۹ عدد'); return; }
    const r = await api('PUT', '/api/cart/items', { product: slug, sku, qty: Math.max(0, n) });
    if (r.status === 401) { toLogin(); return; }
    if (!r.ok) { toast(r.code === 'insufficient_stock' && r.data?.error?.available !== undefined ? `موجودی کافی نیست؛ ${fa(r.data.error.available)} عدد موجود است.` : r.message); return; }
    state.cart = r.data.cart; setCount(state.cart.itemCount); renderCart(); renderCheckout(); if (n <= 0) toast('محصول از سبد حذف شد');
  }

  /* ───── تسویه ───── */
  let addresses = [], addrChoice = null;
  const idemKey = () => { try { let k = sessionStorage.getItem('kh-idem'); if (!k) { k = ('o' + crypto.randomUUID()).replace(/-/g, '').slice(0, 40); sessionStorage.setItem('kh-idem', k); } return k; } catch { return window.__khIdem ||= ('o' + Math.random().toString(36).slice(2) + Date.now().toString(36)).padEnd(16, 'x'); } };
  const clearIdem = () => { try { sessionStorage.removeItem('kh-idem'); } catch { /* ندارد */ } window.__khIdem = null; };
  const CITIES = ['تهران', 'اصفهان', 'شیراز', 'رشت', 'مشهد', 'تبریز', 'کرج'];
  function addressBlock() {
    const list = addresses.map((a) => `<label class="choice-card"><input type="radio" name="address" value="${esc(a.id)}" ${addrChoice === a.id ? 'checked' : ''}><div><strong>${esc(a.recipient)} · <bdi dir="ltr">${esc(a.mobile)}</bdi></strong><p>${esc(a.city)}، ${esc(a.address)} · کد پستی <bdi dir="ltr">${esc(a.postalCode)}</bdi></p></div></label>`).join('');
    const field = (id, label, extra = '', tag = 'input') => `<div class="field${tag === 'textarea' ? ' full' : ''}"><label for="${id}">${label}</label>${tag === 'textarea' ? `<textarea id="${id}" ${extra}></textarea>` : `<input id="${id}" ${extra}>`}<span class="field-error" id="${id}-error" aria-live="polite"></span></div>`;
    return `<section class="checkout-block"><h2>نشانی و دریافت‌کننده</h2><div class="stack" role="radiogroup" aria-label="نشانی تحویل">${list}<label class="choice-card"><input type="radio" name="address" value="new" ${addrChoice === 'new' ? 'checked' : ''}><div><strong>افزودن نشانی جدید</strong><p>نشانی در حساب تو ذخیره می‌شود و برای سفارش‌های بعدی هم هست.</p></div></label></div><div id="new-address" class="form-grid mt" ${addrChoice === 'new' ? '' : 'hidden'}>${field('full-name', 'نام و نام خانوادگی گیرنده', 'type="text" autocomplete="name"')}${field('mobile', 'شماره همراه', 'type="tel" inputmode="tel" autocomplete="tel" placeholder="۰۹..."')}<div class="field"><label for="city">شهر دریافت</label><select id="city"><option value="">انتخاب شهر</option>${CITIES.map((c) => `<option>${c}</option>`).join('')}</select><span class="field-error" id="city-error" aria-live="polite"></span></div>${field('postal', 'کد پستی', 'type="text" inputmode="numeric" autocomplete="postal-code" placeholder="۱۰ رقم"')}${field('address', 'نشانی کامل', 'autocomplete="street-address" placeholder="خیابان، کوچه، پلاک، طبقه و واحد"', 'textarea')}</div><span class="field-error" id="address-choice-error" role="alert" aria-live="polite"></span></section>`;
  }
  /* نصب فقط طبق سیاست تأییدشده نمایش داده می‌شود؛ شرایط و قیمت پیش از ثبت سفارش دیده می‌شود. */
  /* کوپن: ارزیابی فقط در سرور (پیش‌نمایش) و هنگام ثبت سفارش دوباره سرور تصمیم می‌گیرد؛ این‌جا فقط نتیجه نمایش داده می‌شود. */
  function couponBlock() {
    const c = state.coupon;
    return `<div class="checkout-block mt" data-coupon-box><h2 style="font-size:19px">کد تخفیف</h2><div class="row"><input id="coupon-code" aria-label="کد تخفیف" dir="ltr" maxlength="40" value="${esc(c ? c.code : '')}" ${c ? 'readonly' : ''}><button class="btn secondary" type="button" ${c ? 'data-coupon-clear>حذف کد' : 'data-coupon-apply>اعمال کد'}</button></div><p class="small" id="coupon-status" role="status" aria-live="polite">${c ? `کد ${esc(c.code)} اعمال شد: ${money(c.discount)} تخفیف${c.fundedBy === 'platform' ? ' (از سهم پلتفرم)' : ' (از سهم فروشنده)'}.` : ''}</p></div>`;
  }
  function installBlock() {
    const i = state.install; if (!i || i.policy === 'not_offered') return '';
    const price = i.policy === 'fixed_price' && i.priceRial ? `مبلغ ثابت نصب: ${money(i.priceRial)}` : 'هزینهٔ نصب با استعلام و هماهنگی اعلام می‌شود';
    return `<div class="alert mt" data-install-terms>${icon('info')}<span><strong>شرایط نصب/مونتاژ:</strong> ${esc(i.terms)} <br>${price}. این هزینه در مبلغ سفارش و پرداخت درگاه نیست و جداگانه هماهنگ می‌شود.</span></div><label class="check mt"><input type="checkbox" id="install-order">درخواست نصب/مونتاژ دارم و شرایط بالا را خوانده‌ام</label>`;
  }
  document.addEventListener('click', async (e) => {
    const t = e.target instanceof Element ? e.target : null; if (!t) return;
    if (t.closest('[data-coupon-clear]')) { state.coupon = null; renderCheckout(); return; }
    const ap = t.closest('[data-coupon-apply]'); if (!ap) return; e.preventDefault();
    const code = ($('#coupon-code')?.value || '').trim(), st = $('#coupon-status'); if (code.length < 3) { if (st) st.textContent = 'کد تخفیف را وارد کن.'; return; }
    ap.disabled = true; const r = await api('POST', '/api/cart/coupon-preview', { code }); ap.disabled = false;
    if (!r.ok) { state.coupon = null; const m = $('#coupon-status'); if (m) m.textContent = r.message; return; }
    state.coupon = { code: r.data.preview.code, discount: r.data.preview.discount, total: r.data.preview.total, fundedBy: r.data.preview.fundedBy }; renderCheckout();
  });
  function renderCheckout() {
    const form = $('#checkout-form'), sum = $('#checkout-summary'); if (!form || !sum) return; const c = state.cart;
    if (state.install === undefined) { state.install = null; api('GET', '/api/installation-policy').then((r) => { state.install = r.ok ? r.data.installation : { policy: 'not_offered' }; renderCheckout(); }); }
    if (state.meError || state.cartError) { form.innerHTML = retryBox(state.meError || state.cartError, 'checkout'); sum.hidden = true; return; }
    if (!state.me) { form.innerHTML = `<div class="empty-state"><h2>برای ثبت سفارش وارد شو</h2><p>سفارش و نشانی‌ها به حساب تو وصل‌اند.</p><a class="btn" href="/login?return=/checkout">ورود با شماره همراه</a></div>`; sum.hidden = true; return; }
    if (!c || !c.groups.length) { form.innerHTML = `<div class="empty-state"><h2>سبد خرید خالی است</h2><p>پیش از تکمیل سفارش، یک محصول انتخاب کن.</p><a class="btn" href="/category">انتخاب محصول</a></div>`; sum.hidden = true; return; }
    sum.hidden = false;
    const keep = { name: $('#full-name')?.value, mobile: $('#mobile')?.value, city: $('#city')?.value, postal: $('#postal')?.value, address: $('#address')?.value };
    const items = c.groups.map((g) => `<section class="checkout-block"><div class="row between mb"><h2 style="font-size:19px">مرسوله از ${esc(g.seller.name)}</h2><span class="pill outline">${esc(g.seller.city)}</span></div>${g.items.map((i) => `<div class="checkout-item"><img src="${img(i.image)}" alt="${esc(i.title)}" width="1536" height="1024"><div><h3>${esc(i.title)}</h3><p>${i.variant && i.variant !== 'پیش‌فرض' ? esc(i.variant) + ' · ' : ''}${fa(i.qty)} عدد</p>${i.issues.length ? `<p class="field-error" role="alert">${esc(itemIssues(i).join(' · '))}</p>` : ''}</div><span class="price">${money(i.lineTotal)}</span></div>`).join('')}<div class="divider"></div><div class="row between small"><span>ارسال از ${esc(g.seller.city)}</span><strong>${money(g.shipping)}</strong></div><div class="row between small mt"><span>مجموع این مرسوله</span><strong>${money(g.total)}</strong></div>${g.deposit.enabled ? `<p class="small muted mt">این فروشنده بیعانه دارد (${g.deposit.bp === null ? 'درصد تعیین‌نشده' : fa(g.deposit.bp / 100) + '٪'}؛ ${money(g.deposit.rial || '0')}). انتخاب پرداخت کامل یا بیعانه در مرحلهٔ پرداخت است.</p>` : ''}</section>`).join('');
    form.innerHTML = addressBlock() + `<div id="checkout-items">${items}</div><section class="checkout-block"><h2>بررسی و تأیید</h2><div class="alert">${icon('info')}<span>با ثبت سفارش، موجودی برایت رزرو می‌شود و در صفحهٔ سفارش می‌توانی با درگاه آزمایشی (بیعانه یا کامل) پرداخت کنی. سفارشِ پرداخت‌نشده پس از مهلت رزرو خودکار منقضی می‌شود.</span></div>${installBlock()}${couponBlock()}<label class="check mt"><input type="checkbox" id="accept-order">مشخصات سفارش را بررسی کرده‌ام و می‌دانم پرداخت در مرحلهٔ بعد، روی درگاه آزمایشی انجام می‌شود.</label><span class="field-error" id="accept-error" role="alert" aria-live="polite"></span><p class="field-error" id="place-error" role="alert" aria-live="assertive"></p></section>`;
    sum.innerHTML = summaryHtml(c, true) + (state.coupon ? `<dl data-coupon-summary><dt>کوپن ${esc(state.coupon.code)}</dt><dd>− ${money(state.coupon.discount)}</dd></dl><div class="total-row"><strong>مبلغ پس از تخفیف</strong><span class="price">${money(state.coupon.total)}</span></div>` : '');
    if (keep.name) $('#full-name').value = keep.name; if (keep.mobile) $('#mobile').value = keep.mobile; if (keep.city) $('#city').value = keep.city; if (keep.postal) $('#postal').value = keep.postal; if (keep.address) $('#address').value = keep.address;
    if (state.me.name && !$('#full-name').value) $('#full-name').value = state.me.name; if (state.me.mobile && !$('#mobile').value) $('#mobile').value = state.me.mobile;
  }
  function validateNewAddress() {
    const v = { name: normal($('#full-name').value), mobile: normal($('#mobile').value), city: $('#city').value, postal: normal($('#postal').value), address: normal($('#address').value) };
    const errs = { 'full-name': v.name.length < 2 ? 'نام گیرنده را بنویس.' : '', mobile: /^09\d{9}$/.test(v.mobile) ? '' : 'شماره همراه باید ۱۱ رقم و با ۰۹ شروع شود.', city: v.city ? '' : 'شهر را انتخاب کن.', postal: /^\d{10}$/.test(v.postal) ? '' : 'کد پستی باید ۱۰ رقم باشد.', address: v.address.length < 10 ? 'نشانی را با جزئیات بیشتری بنویس.' : '' };
    let first = null; for (const [id, m] of Object.entries(errs)) { const el = $('#' + id); el.setAttribute('aria-invalid', String(!!m)); $('#' + id + '-error').textContent = m; if (m && !first) first = el; }
    if (first) { first.focus(); return null; }
    return { label: 'نشانی سفارش', recipient: $('#full-name').value.trim(), mobile: v.mobile, city: v.city, address: $('#address').value.trim(), postalCode: v.postal };
  }
  let placing = false;
  async function submitCheckout(form) {
    if (placing) return; const btn = $('#place-order'), perr = $('#place-error'); perr.textContent = ''; $('#accept-error').textContent = ''; $('#address-choice-error').textContent = '';
    const c = state.cart; if (!c || !c.groups.length) return;
    if (!c.payable) { perr.textContent = 'ابتدا مشکل کالاهای مشخص‌شده را برطرف کن.'; return; }
    const chosen = $('[name=address]:checked', form)?.value;
    if (!chosen) { $('#address-choice-error').textContent = 'یک نشانی انتخاب کن یا نشانی جدید بنویس.'; $('[name=address]', form)?.focus(); return; }
    if (!$('#accept-order').checked) { $('#accept-error').textContent = 'تأیید مشخصات سفارش لازم است.'; $('#accept-order').focus(); return; }
    placing = true; if (btn) btn.disabled = true;
    try {
      let addressId = chosen;
      if (chosen === 'new') {
        const body = validateNewAddress(); if (!body) return;
        const ar = await api('POST', '/api/me/addresses', body);
        if (ar.status === 401) { toLogin(); return; }
        if (!ar.ok) { perr.textContent = ar.message; return; }
        addressId = ar.data.item.id; addresses.push(ar.data.item); addrChoice = addressId;
      }
      const r = await api('POST', '/api/orders', { idempotencyKey: idemKey(), addressId, installation: !!$('#install-order')?.checked, ...(state.coupon ? { couponCode: state.coupon.code } : {}) });
      if (r.status === 401) { toLogin(); return; }
      if (!r.ok) { perr.textContent = r.message; await loadCart(); renderCheckout(); if ($('#place-error')) $('#place-error').textContent = r.message; return; }
      clearIdem(); setCount(0); location.href = '/order?order=' + encodeURIComponent(r.data.order.id);
    } finally { placing = false; const b2 = $('#place-order'); if (b2 && !location.pathname.startsWith('/order')) b2.disabled = !(state.cart && state.cart.payable); }
  }

  /* ───── جزئیات و فهرست سفارش ───── */
  const orderQuery = () => new URLSearchParams(location.search).get('order');
  function orderBadge(o) { const cls = o.status === 'cancelled' || o.status === 'expired' ? 'failed' : o.paymentStatus === 'paid' ? 'success' : 'pending'; return cls; }
  const PKIND = { deposit: 'پرداخت بیعانه', full: 'پرداخت کامل', remaining: 'پرداخت مانده' };
  const PST = { pending: 'در انتظار نتیجه', succeeded: 'موفق', failed: 'ناموفق', unknown: 'نتیجهٔ نامعلوم', expired: 'منقضی', cancelled: 'لغو' };
  function payBox(o) {
    const opts = (o.paymentOptions || []).map((x) => `<button class="btn block mt" type="button" data-pay-kind="${esc(x.kind)}">${PKIND[x.kind]} · ${money(x.amount)}</button>`).join('');
    const open = (o.payments || []).find((x) => x.status === 'pending' || x.status === 'unknown');
    const hist = (o.payments || []).length ? `<ul class="small mt" data-payment-history>${o.payments.map((x) => `<li>${PKIND[x.kind] || x.kind} · ${money(x.amount)} · ${PST[x.status] || x.status}${x.late ? ' (دیرهنگام؛ اعمال نشد)' : ''}</li>`).join('')}</ul>` : '';
    const sum = BigInt(o.paid) > 0n ? `<dl><dt>پرداخت‌شده</dt><dd>${money(o.paid)}</dd><dt>مانده</dt><dd data-order-due>${money(o.due)}</dd>${BigInt(o.refunded) > 0n ? `<dt>بازگشت وجه</dt><dd>${money(o.refunded)}</dd><dt>خالص دریافتی</dt><dd data-net-paid>${money(o.netPaid)}</dd>` : ''}</dl>` : '';
    const cont = open ? `<a class="btn block mt" href="/pay/sandbox?authority=${encodeURIComponent(open.authority)}" data-continue-pay>ادامهٔ پرداخت در درگاه آزمایشی</a>` : '';
    const rm = o.remaining ? (() => { const RS = { pending: 'در مهلت پرداخت', grace: 'مهلت پرداخت گذشته؛ در مهلت تأخیر مجاز', overdue: 'مهلت و تأخیر مجاز گذشته؛ بیعانه محفوظ است و پرداخت مانده همچنان ممکن است (سفارش در بازبینی)' }; return `<div class="alert mt" data-remaining-deadline>${icon('info')}<span><strong>پرداخت مانده:</strong> تا ${esc(when(o.remaining.dueAt))} · مهلت تأخیر مجاز تا ${esc(when(o.remaining.graceUntil))} · ${RS[o.remaining.state] || o.remaining.state}${o.remaining.extendedDays ? ` · تمدیدشده ${fa(o.remaining.extendedDays)} روز` : ''}. بیعانه به‌دلیل تأخیر ضبط نمی‌شود.</span></div>`; })() : '';
    const ins = o.installation ? `<div class="alert mt" data-installation>${icon('info')}<span><strong>نصب/مونتاژ:</strong> ${o.installation.policy === 'fixed_price' ? 'مبلغ ثابت ' + money(o.installation.priceRial) : 'نیازمند استعلام'} · ${esc(o.installation.terms || '')} (${esc(o.installation.note)})</span></div>` : '';
    return `${sum}${rm}${ins}${opts}${cont}${hist}<p class="tiny mt">درگاه آزمایشی است؛ هیچ وجه واقعی جابه‌جا نمی‌شود.</p>`;
  }
  const RET = { requested: 'در انتظار بررسی فروشنده', approved: 'تأیید شد؛ کالا را برای فروشنده ارسال کن', rejected: 'رد شد', received: 'کالا به دست فروشنده رسید؛ در حال بررسی', closed: 'بسته شد' };
  function trackBox(g) {
    const sh = g.shipment; if (!sh) return '';
    const ev = (sh.events || []).map((e) => `<li><span class="small muted">${esc(when(e.at))}</span> · ${esc(e.note)}</li>`).join('');
    return `<div class="mt" data-tracking="${esc(g.id)}"><h3 style="font-size:17px">پیگیری مرسوله</h3><p class="small">${esc(SHIP[g.shippingStatus] || sh.status)}${sh.carrier ? ' · ' + esc(sh.carrier) : ''}${sh.trackingCode ? ' · کد رهگیری <bdi dir="ltr" data-tracking-code>' + esc(sh.trackingCode) + '</bdi>' : ''}</p>${ev ? `<ul class="small" data-tracking-events>${ev}</ul>` : ''}</div>`;
  }
  async function loadReturnBoxes(order) {
    const boxes = $$('[data-return-box]'); if (!boxes.length) return;
    const r = await api('GET', '/api/returns'); const all = r.ok ? r.data.returns : [];
    for (const box of boxes) {
      const g = order.groups.find((x) => x.id === box.dataset.returnBox); if (!g) continue;
      const mine = all.filter((x) => x.groupId === g.id);
      const used = new Map(); for (const x of mine.filter((y) => y.status !== 'rejected')) for (const i of x.items) used.set(i.sku, (used.get(i.sku) || 0) + i.qty);
      const left = g.items.map((i) => ({ sku: i.sku, title: i.title, max: i.qty - (used.get(i.sku) || 0) })).filter((i) => i.max > 0);
      const list = mine.length ? `<ul class="small" data-return-list>${mine.map((x) => `<li data-return-status="${esc(x.status)}">مرجوعی ${esc(when(x.createdAt))} · ${esc(RET[x.status] || x.status)}${x.reviewNote ? ' · ' + esc(x.reviewNote) : ''} · ${x.items.map((i) => esc(i.title) + ' × ' + fa(i.qty)).join('، ')}</li>`).join('')}</ul>` : '';
      const form = left.length ? `<form data-return-form="${esc(g.id)}" novalidate><h3 style="font-size:17px">درخواست مرجوعی</h3>${left.map((i) => `<div class="field"><label for="rq-${esc(g.id)}-${esc(i.sku)}">${esc(i.title)} (حداکثر ${fa(i.max)})</label><input id="rq-${esc(g.id)}-${esc(i.sku)}" type="number" min="0" max="${i.max}" value="0" inputmode="numeric" data-return-sku="${esc(i.sku)}"></div>`).join('')}<div class="field"><label for="rr-${esc(g.id)}">دلیل مرجوعی</label><textarea id="rr-${esc(g.id)}" name="reason" rows="3" required></textarea></div><p class="field-error" role="alert" aria-live="assertive" data-return-error></p><button class="btn soft" type="submit">ثبت درخواست مرجوعی</button></form>` : '<p class="small muted">همهٔ اقلام این مرسوله در مرجوعی‌ها لحاظ شده‌اند.</p>';
      box.innerHTML = `<div class="divider"></div>${list}${form}`;
    }
  }
  async function submitReturn(f) {
    const err = f.querySelector('[data-return-error]'); err.textContent = '';
    const items = [...f.querySelectorAll('[data-return-sku]')].map((x) => ({ sku: x.dataset.returnSku, qty: Number(normal(x.value)) })).filter((x) => x.qty > 0);
    const reason = f.querySelector('[name=reason]').value.trim();
    if (!items.length) { err.textContent = 'تعداد حداقل یک کالا را وارد کن.'; return; }
    if (reason.length < 5) { err.textContent = 'دلیل مرجوعی را کامل‌تر بنویس (حداقل ۵ نویسه).'; return; }
    const btn = f.querySelector('button[type=submit]'); btn.disabled = true;
    const r = await api('POST', `/api/orders/${encodeURIComponent(orderQuery())}/returns`, { groupId: f.dataset.returnForm, idempotencyKey: ('r' + crypto.randomUUID()).replace(/-/g, '').slice(0, 40), reason, items });
    btn.disabled = false; if (!r.ok) { err.textContent = r.message || 'ثبت نشد.'; return; }
    toast('درخواست مرجوعی ثبت شد'); await renderOrder();
  }
  function orderHtml(o) {
    const dead = o.status !== 'placed', cls = orderBadge(o);
    const hero = `<section class="status-hero ${cls}"><div class="status-circle">${icon(dead ? 'close' : 'clock')}</div><div><h2>${o.status === 'placed' ? (o.paymentStatus === 'paid' ? 'پرداخت کامل شد' : o.paymentStatus === 'deposit_paid' ? 'بیعانه پرداخت شد' : 'سفارش ثبت شد؛ در انتظار پرداخت') : o.status === 'expired' ? 'مهلت رزرو سفارش تمام شد' : 'سفارش لغو شد'}</h2><p>${o.status === 'placed' ? (o.paymentStatus === 'unpaid' ? `موجودی تا ${o.expiresAt ? esc(when(o.expiresAt)) : 'پایان مهلت رزرو'} برایت رزرو است و پس از آن خودکار آزاد می‌شود. برای ادامه یکی از روش‌های پرداخت (آزمایشی) را انتخاب کن.` : 'بخشی از مبلغ پرداخت شده است؛ برای تکمیل سفارش مانده را پرداخت کن.') : 'موجودی رزروشده آزاد شده است؛ در صورت نیاز دوباره از سبد سفارش بده.'}</p></div></section>`;
    const meta = `<div class="order-meta"><div><span>شماره سفارش</span><strong class="ltr">${esc(o.number)}</strong></div><div><span>تاریخ ثبت</span><strong>${esc(when(o.createdAt))}</strong></div><div><span>وضعیت پرداخت</span><strong>${esc(PAY[o.paymentStatus] || o.paymentStatus)}</strong></div><div><span>وضعیت سفارش</span><strong>${esc(ORD[o.status] || o.status)}</strong></div></div>`;
    const groups = o.groups.map((g) => `<section class="checkout-block"><div class="row between mb"><h2 style="font-size:21px">${esc(g.seller.name)}</h2><span class="pill outline ltr">${esc(g.number)}</span></div><div class="order-lines">${g.items.map((i) => { const p = productBySlug(i.product); return `<div><img src="${img(p?.image)}" alt="${esc(i.title)}" width="1536" height="1024"><div><h3><a href="/p/${encodeURIComponent(i.product)}">${esc(i.title)}</a></h3><p class="tiny">${i.variant && i.variant !== 'پیش‌فرض' ? esc(i.variant) + ' · ' : ''}${fa(i.qty)} عدد · قیمت واحد ${money(i.unitPrice)}</p></div><span class="price">${money(i.lineTotal)}</span></div>`; }).join('')}</div><div class="divider"></div><div class="row wrap"><span class="pill outline">پرداخت: ${esc(PAY[g.paymentStatus] || g.paymentStatus)}</span><span class="pill outline">آماده‌سازی: ${esc(FUL[g.fulfillmentStatus] || g.fulfillmentStatus)}</span><span class="pill outline">ارسال: ${esc(SHIP[g.shippingStatus] || g.shippingStatus)}</span></div><div class="row between small mt"><span>ارسال این مرسوله</span><strong>${money(g.shipping)}</strong></div><div class="row between small mt"><span>مجموع این مرسوله</span><strong>${money(g.total)}</strong></div>${g.deposit.enabled ? `<p class="small muted mt">بیعانهٔ این فروشنده: ${money(g.deposit.rial)} (${fa(g.deposit.bp / 100)}٪)</p>` : ''}${trackBox(g)}${g.shippingStatus === 'delivered' ? `<div class="mt" data-return-box="${esc(g.id)}"></div>` : ''}</section>`).join('');
    const a = o.address;
    const addr = `<section class="checkout-block"><h2>نشانی و دریافت‌کننده</h2><p>${esc(a.recipient)} · <bdi dir="ltr">${esc(a.mobile)}</bdi></p><p class="mt">${esc(a.city)}، ${esc(a.address)}</p><p class="small mt">کد پستی: <bdi dir="ltr">${esc(a.postalCode)}</bdi></p></section>`;
    const aside = `<aside class="summary"><h2>صورتحساب سفارش</h2><dl><dt>جمع کالاها</dt><dd>${money(o.subtotal)}</dd><dt>ارسال</dt><dd>${money(o.shipping)}</dd>${BigInt(o.discount || 0) > 0n ? `<dt>تخفیف${o.couponCode ? ' (کد ' + esc(o.couponCode) + ')' : ''}</dt><dd>− ${money(o.discount)}</dd>` : ''}</dl><div class="total-row"><strong>جمع نهایی</strong><span class="price">${money(o.total)}</span></div>${o.groups.some((g) => g.deposit.enabled) ? `<dl><dt>مجموع بیعانه (فروشندگان دارای بیعانه)</dt><dd>${money(o.deposit)}</dd></dl>` : ''}${o.status === 'placed' && o.paymentStatus === 'unpaid' ? '<button class="btn secondary block" type="button" data-cancel-order>لغو سفارش</button>' : ''}<button class="btn secondary block" data-print type="button">چاپ جزئیات سفارش</button>${payBox(o)}<p class="field-error" id="order-error" role="alert" aria-live="assertive"></p></aside>`;
    return hero + meta + `<div class="commerce-layout"><div>${groups}${addr}</div>${aside}</div>`;
  }
  async function renderOrder() {
    const root = $('#order-content'); if (!root) return;
    if (!(await loadMe())) { root.innerHTML = `<div class="empty-state"><h2>برای دیدن سفارش وارد شو</h2><p>سفارش‌ها به حساب تو وصل‌اند.</p><a class="btn" href="${loginUrl()}">ورود با شماره همراه</a></div>`; return; }
    const id = orderQuery();
    if (!id) {
      const r = await api('GET', '/api/orders');
      if (isTransient(r)) { root.innerHTML = retryBox(r, 'order'); return; }
      if (r.status === 401) { root.innerHTML = `<div class="empty-state"><h2>برای دیدن سفارش وارد شو</h2><a class="btn" href="${loginUrl()}">ورود با شماره همراه</a></div>`; return; }
      const list = r.ok ? r.data.orders : [];
      root.innerHTML = list.length ? `<div class="stack">${list.map((o) => `<div class="checkout-block row between wrap"><div><a href="/order?order=${encodeURIComponent(o.id)}"><strong class="ltr">${esc(o.number)}</strong></a><p class="small muted">${esc(when(o.createdAt))}</p></div><span class="pill outline">${esc(ORD[o.status] || o.status)}</span><span class="price">${money(o.total)}</span></div>`).join('')}</div>` : `<div class="empty-state"><h2>هنوز سفارشی نداری</h2><p>پس از ثبت سفارش، اینجا دیده می‌شود.</p><a class="btn" href="/category">دیدن محصولات</a></div>`;
      return;
    }
    const r = await api('GET', '/api/orders/' + encodeURIComponent(id));
    if (isTransient(r)) { root.innerHTML = retryBox(r, 'order'); return; }
    if (r.status === 401) { root.innerHTML = `<div class="empty-state"><h2>برای دیدن سفارش وارد شو</h2><a class="btn" href="${loginUrl()}">ورود با شماره همراه</a></div>`; return; }
    if (!r.ok) { root.innerHTML = `<div class="empty-state"><h2>سفارشی با این شناسه پیدا نشد</h2><p>شناسه را بررسی کن.</p><a class="btn" href="/order">فهرست سفارش‌های من</a></div>`; return; }
    const pr = new URLSearchParams(location.search).get('pay');
    root.innerHTML = (pr ? `<div class="alert" role="status" data-pay-result="${esc(pr)}">${pr === 'succeeded' ? 'پرداخت آزمایشی با موفقیت ثبت شد.' : pr === 'failed' ? 'پرداخت ناموفق بود؛ می‌توانی دوباره تلاش کنی.' : pr === 'unknown' ? 'نتیجهٔ پرداخت هنوز نامعلوم است؛ پس از بررسی، وضعیت خودکار به‌روز می‌شود.' : 'پرداخت در انتظار نتیجه است.'}</div>` : '') + orderHtml(r.data.order);
    await loadReturnBoxes(r.data.order);
    document.title = 'سفارش ' + r.data.order.number + ' | خانه‌آرا';
  }
  async function startPay(btn) {
    const id = orderQuery(); if (!id) return; btn.disabled = true;
    const key = ('p' + crypto.randomUUID()).replace(/-/g, '').slice(0, 40);
    const r = await api('POST', `/api/orders/${encodeURIComponent(id)}/payments`, { kind: btn.dataset.payKind, idempotencyKey: key });
    if (!r.ok) { btn.disabled = false; const e = $('#order-error'); if (e) e.textContent = r.message; return; }
    location.href = r.data.payment.redirectUrl;
  }
  async function cancelOrder(btn) {
    const id = orderQuery(); if (!id) return;
    // تأیید دومرحله‌ای درون صفحه (بدون پنجرهٔ مرورگر): کلیک اول دکمه را «تأیید لغو» می‌کند
    if (!btn.dataset.armed) { btn.dataset.armed = '1'; btn.textContent = 'تأیید لغو سفارش (موجودی رزروشده آزاد می‌شود)'; setTimeout(() => { if (btn.isConnected) { btn.dataset.armed = ''; btn.textContent = 'لغو سفارش'; } }, 8000); return; }
    btn.disabled = true;
    const r = await api('POST', `/api/orders/${encodeURIComponent(id)}/cancel`);
    if (!r.ok) { btn.disabled = false; const e = $('#order-error'); if (e) e.textContent = r.message; return; }
    toast('سفارش لغو شد'); await renderOrder();
  }
  async function findByNumber(code) {
    const c = normal(code).toUpperCase(); const r = await api('GET', '/api/orders'); const o = r.ok ? r.data.orders.find((x) => x.number.toUpperCase() === c || x.id === code.trim()) : null;
    if (o) location.href = '/order?order=' + encodeURIComponent(o.id); else toast('سفارشی با این شناسه در حساب تو پیدا نشد.');
  }

  /* ───── صفحهٔ درگاه آزمایشی: تصمیم کاربر را به سرور می‌دهد؛ نتیجه را همیشه سرور از درگاه verify می‌کند ───── */
  async function renderPaySandbox() {
    const side = $('#sandbox-data'); if (!side) return;
    const authority = new URLSearchParams(location.search).get('authority');
    const lock = (msg) => { side.innerHTML = `<div class="alert" role="alert">${msg}</div><a class="btn block mt" href="/order">دیدن سفارش‌های من</a>`; $$('[data-payment-result]').forEach((b) => { b.disabled = true; b.setAttribute('aria-disabled', 'true'); }); };
    if (!authority) return lock('پرداختی برای نمایش نیست. از صفحهٔ سفارش پرداخت را شروع کن.');
    if (!(await loadMe())) return lock('برای ادامه وارد حسابت شو.');
    const r = await api('GET', '/api/sandbox-gateway/' + encodeURIComponent(authority));
    if (!r.ok) return lock(esc(r.message || 'پرداخت پیدا نشد.'));
    const p = r.data.payment, num = r.data.orderNumber, oid = r.data.orderId;
    side.innerHTML = `<h3>خلاصهٔ پرداخت</h3><dl><dt>سفارش</dt><dd class="ltr">${esc(num)}</dd><dt>نوع</dt><dd>${PKIND[p.kind] || p.kind}</dd><dt>مبلغ</dt><dd data-pay-amount>${money(p.amount)}</dd></dl><p class="tiny">مبلغ را سرور تعیین کرده است و قابل تغییر نیست.</p><p class="field-error" id="sandbox-error" role="alert" aria-live="assertive"></p>`;
    if (p.status !== 'pending' && p.status !== 'unknown') return lock('این پرداخت دیگر باز نیست (' + (PST[p.status] || p.status) + ').');
    const box = $('.sandbox-options'); if (box && !$('[data-payment-result=timeout]')) { const t = document.createElement('button'); t.className = 'btn soft block'; t.type = 'button'; t.dataset.paymentResult = 'timeout'; t.textContent = 'شبیه‌سازی نتیجهٔ نامعلوم (تایم‌اوت)'; box.insertBefore(t, box.lastElementChild); }
    window.__khSandbox = { authority, oid };
  }
  async function sandboxDecide(btn) {
    const ctx = window.__khSandbox; if (!ctx) return; const out = btn.dataset.paymentResult;
    if (out === 'cancelled') { location.href = '/order?order=' + encodeURIComponent(ctx.oid); return; }
    $$('[data-payment-result]').forEach((b) => { b.disabled = true; });
    const d = await api('POST', `/api/sandbox-gateway/${encodeURIComponent(ctx.authority)}/decide`, { outcome: out });
    if (!d.ok) { const e = $('#sandbox-error'); if (e) e.textContent = d.message; $$('[data-payment-result]').forEach((b) => { b.disabled = false; }); return; }
    const c = await api('POST', '/api/payments/callback', { authority: ctx.authority });
    location.href = '/order?order=' + encodeURIComponent(ctx.oid) + '&pay=' + encodeURIComponent(c.ok ? c.data.payment.status : 'pending');
  }

  /* ───── رویدادها: قبل از app.js (capture) تا حالت محلی/نمونهٔ کیت اجرا نشود ───── */
  window.addEventListener('click', (e) => {
    const t = e.target; if (!t || !t.closest) return;
    if (t.closest('[data-retry]')) { e.preventDefault(); location.reload(); return; }
    const add = t.closest('button[data-add]');
    if (add) { e.preventDefault(); e.stopImmediatePropagation(); addToCart(add); return; }
    const q = t.closest('button[data-cq]'); if (q) { e.preventDefault(); e.stopImmediatePropagation(); changeQty(q.dataset.slug, q.dataset.sku, Number(q.dataset.cq)); return; }
    const r = t.closest('button[data-cr]'); if (r) { e.preventDefault(); e.stopImmediatePropagation(); changeQty(r.dataset.slug, r.dataset.sku, -99999); return; }
    const pk = t.closest('button[data-pay-kind]'); if (pk) { e.preventDefault(); e.stopImmediatePropagation(); startPay(pk); return; }
    const cancel = t.closest('[data-cancel-order]'); if (cancel) { e.preventDefault(); e.stopImmediatePropagation(); cancelOrder(cancel); return; }
    const blocked = t.closest('a[data-blocked]'); if (blocked) { e.preventDefault(); return; }
    const pay = t.closest('button[data-payment-result]'); if (pay) { e.preventDefault(); e.stopImmediatePropagation(); sandboxDecide(pay); }
  }, true);
  window.addEventListener('change', (e) => {
    const t = e.target; if (t && t.name === 'address' && t.closest('#checkout-form')) { addrChoice = t.value; const n = $('#new-address'); if (n) n.hidden = t.value !== 'new'; }
  }, true);
  window.addEventListener('submit', (e) => {
    const f = e.target; if (f && f.matches && f.matches('[data-return-form]')) { e.preventDefault(); e.stopImmediatePropagation(); submitReturn(f); return; }
    if (!f || !f.id) return;
    if (f.id === 'checkout-form') { e.preventDefault(); e.stopImmediatePropagation(); submitCheckout(f); }
    else if (f.id === 'tracking-form') { e.preventDefault(); e.stopImmediatePropagation(); findByNumber($('#tracking-code').value); }
  }, true);

  (async function init() {
    initProductVariants();
    await loadMe();
    if (state.me) await loadCart(); else setCount(0);
    if (PAGE === 'cart') renderCart();
    if (PAGE === 'checkout') {
      if (state.me) { const r = await api('GET', '/api/me/addresses'); addresses = r.ok ? r.data.items : []; addrChoice = addresses[0]?.id || 'new'; }
      renderCheckout();
    }
    if (PAGE === 'order') await renderOrder();
    if (PAGE === 'payment-sandbox') await renderPaySandbox();
  })();
})();
