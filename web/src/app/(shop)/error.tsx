"use client";
/** خطای بارگذاری (مثلاً API کاتالوگ در دسترس نیست): وضعیت صریح «در دسترس نیست»؛ هرگز دادهٔ نمونه جایگزین نمی‌شود. */
export default function ShopError({ reset }: { error: Error; reset: () => void }) {
  return (
    <main id="main" style={{ maxWidth: 560, margin: "15vh auto", padding: 24, textAlign: "center" }} data-unavailable>
      <meta name="robots" content="noindex,nofollow" />
      <h1>فروشگاه موقتاً در دسترس نیست</h1>
      <p>ارتباط با سرور برقرار نشد. چند دقیقهٔ دیگر دوباره تلاش کن.</p>
      <button type="button" className="btn" onClick={() => reset()}>تلاش دوباره</button>
    </main>
  );
}
