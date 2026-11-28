const DIGITS: Record<string, string> = { "۰": "0", "۱": "1", "۲": "2", "۳": "3", "۴": "4", "۵": "5", "۶": "6", "۷": "7", "۸": "8", "۹": "9", "٠": "0", "١": "1", "٢": "2", "٣": "3", "٤": "4", "٥": "5", "٦": "6", "٧": "7", "٨": "8", "٩": "9" };
/** شمارهٔ همراه ایران → 09xxxxxxxxx (ارقام فارسی/عربی، +98، 0098 و بدون صفر). نامعتبر = null. */
export function normalizeMobile(input: string): string | null {
  let s = String(input ?? "").replace(/[۰-۹٠-٩]/g, (c) => DIGITS[c]!).replace(/[\s\-()]/g, "");
  if (s.startsWith("+")) s = s.slice(1);
  if (s.startsWith("0098")) s = s.slice(4); else if (s.startsWith("98") && s.length === 12) s = s.slice(2);
  if (/^9\d{9}$/.test(s)) s = "0" + s;
  return /^09\d{9}$/.test(s) ? s : null;
}
