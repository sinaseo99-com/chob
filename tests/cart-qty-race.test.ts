/* ناپایداری «تعداد اقلام سبد»: کلیک‌های سریع + و − با پاسخ‌های نامرتب سرور. کلاینت واقعی (shop-api.js) در jsdom با fetch کنترل‌شده؛
   بدون sleep: پایان کار با body[data-cart-busy="0"] سنجیده می‌شود. */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
const { JSDOM } = createRequire(join(import.meta.dirname, "../web/package.json"))("jsdom") as typeof import("jsdom"); // jsdom وابستگی بستهٔ وب است

const SRC = readFileSync(join(import.meta.dirname, "../web/public/kit/shop-api.js"), "utf8");
const STOCK = 3;
function boot(delays: (n: number) => number) {
  // سرور ساده: وضعیت سبد؛ PUT با تأخیر دلخواه (پاسخ‌ها ممکن است نامرتب برسند)
  let qty = 2; let seq = 0; let inflight = 0, quiet = 0; const puts: number[] = [];
  const cartBody = () => ({ cart: { itemCount: qty, groups: qty ? [{ seller: { id: "s", name: "ف", city: "تهران" }, shipping: "0", items: [{ product: "p1", sku: "S1", qty, title: "ت", image: "x", variant: "", unitPrice: "1", lineTotal: "1", issues: [] }], subtotal: "1", total: "1", deposit: { enabled: false, bp: null } }] : [], subtotal: "1", shipping: "0", total: "1", payable: true } });
  const dom = new JSDOM(`<!doctype html><body data-page="cart"><div id="cart-content"></div></body>`, { url: "http://x.test/cart", runScripts: "outside-only", pretendToBeVisual: true });
  const w = dom.window as any;
  w.fetch = async (url: string, init: any = {}) => {
    const method = init.method ?? "GET"; const json = (st: number, b: unknown) => ({ ok: st < 300, status: st, json: async () => b });
    if (url === "/api/auth/me") return json(200, { authenticated: true, user: { id: "u" } });
    if (url === "/api/cart" && method === "GET") return json(200, cartBody());
    if (url === "/api/cart/items" && method === "PUT") {
      inflight++; quiet = 0; const n = ++seq, want = JSON.parse(init.body).qty; puts.push(want);
      try {
        await new Promise((r) => setTimeout(r, delays(n))); // اعمال روی سرور با تأخیرِ متفاوت؛ پاسخ‌ها ممکن است نامرتب برسند
        if (want > STOCK) return json(409, { error: { code: "insufficient_stock", available: STOCK } });
        qty = want; return json(200, cartBody());
      } finally { inflight--; quiet = 0; }
    }
    return json(404, {});
  };
  w.KH = { products: [], sellers: [] }; w.matchMedia = () => ({ matches: false, addEventListener() {} }); w.eval(SRC);
  const click = (sel: string) => (w.document.querySelector(sel) as HTMLElement).click();
  // پایان کار: هیچ درخواست در پرواز نیست و چند نوبت پیاپی هم چیزی نیامده (بدون وابستگی به نشانگر برنامه تا رفتار قبل/بعد قابل‌مقایسه باشد)
  const idle = async () => { for (let i = 0; i < 2000; i++) { await new Promise((r) => setTimeout(r, 5)); if (inflight === 0 && ++quiet >= 12) return; } throw new Error("never idle"); };
  const ready = async () => { for (let i = 0; i < 400; i++) { await new Promise((r) => setTimeout(r, 5)); if (w.document.querySelector("[data-cq]")) return; } throw new Error("cart not rendered"); };
  return { click, idle, ready, server: () => ({ qty, puts }), w };
}
describe("تعداد سبد: سریال‌بودن عملیات و درستی نتیجه", () => {
  it("۴ بار + (سقف موجودی ۳) و سپس − با پاسخ‌های نامرتب: نتیجه همان ۲ است و هر عملیات از آخرین وضعیت سرور حساب می‌شود", async () => {
    // پاسخ/اجرای درخواست‌های اول کندتر از بعدی‌هاست ⇒ بدون صف، ترتیب اعمال به‌هم می‌ریزد
    const t = boot((n) => (n === 1 ? 40 : n === 2 ? 5 : n === 3 ? 25 : 1));
    await t.ready();
    for (let i = 0; i < 4; i++) t.click("[data-cq='1'][data-sku='S1']"); t.click("[data-cq='-1'][data-sku='S1']");
    await t.idle();
    // 2→3 (پذیرفته)، سه بار + دیگر (۴ رد می‌شود)، سپس − ⇒ ۲
    expect(t.server().qty).toBe(2);
    expect(t.server().puts).toEqual([3, 4, 4, 4, 2]); // هر درخواست از نتیجهٔ قبلی حساب شده (نه از عکس اولیهٔ ۲)
    expect(t.w.document.querySelector("[data-cq='-1']")).toBeTruthy();
  });
  it("حذف ردیف پس از چند + سریع، سبد را خالی می‌کند و دستگیرهٔ busy آزاد می‌شود", async () => {
    const t = boot((n) => (n % 2 ? 20 : 2)); await t.ready();
    t.click("[data-cq='1'][data-sku='S1']"); t.click("[data-cr][data-sku='S1']"); await t.idle();
    expect(t.server().qty).toBe(0); expect(t.w.document.body.dataset.cartBusy).toBe("0"); // نشانگر پایان عملیات
  });
  it("رفتن به تسویه تا پایان تغییرهای تعدادِ در صف معطل می‌شود (سبد نیمه‌به‌روز خوانده نشود)", async () => {
    const t = boot((n) => (n === 1 ? 30 : 1)); await t.ready();
    const doc = t.w.document; const a = doc.createElement("a"); a.href = "/checkout"; a.id = "go"; doc.body.append(a);
    let reached = 0; doc.addEventListener("click", (ev: Event) => { reached++; ev.preventDefault(); }); // آنچه به مرحلهٔ حبابی می‌رسد (و ناوبری jsdom را می‌بندد)
    t.click("[data-cq='1'][data-sku='S1']");
    a.dispatchEvent(new t.w.MouseEvent("click", { bubbles: true, cancelable: true })); // وسط عملیات: باید نگه داشته شود
    expect(reached).toBe(0);
    await t.idle();
    a.dispatchEvent(new t.w.MouseEvent("click", { bubbles: true, cancelable: true })); // بیکار: عبور آزاد
    expect(reached).toBe(1);
  });
});
