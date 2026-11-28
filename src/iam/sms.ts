/** درگاه پیامک قابل‌تعویض. در بسته ۲ فقط sandbox (هیچ پیامک واقعی نمی‌رود)؛ آداپتر واقعی «آزمون‌نشده» و هنوز نوشته نشده است. */
export interface SmsSender { readonly kind: string; send(mobile: string, text: string): Promise<void> }

export class SandboxSms implements SmsSender {
  readonly kind = "sandbox";
  private last = new Map<string, { text: string; at: Date }>();
  async send(mobile: string, text: string) { this.last.set(mobile, { text, at: new Date() }); if (this.last.size > 200) this.last.delete(this.last.keys().next().value as string); }
  lastFor(mobile: string) { return this.last.get(mobile) ?? null; }
}

/** انتخاب صریح آداپتر از تنظیم. «real» هنوز پیاده نشده و ناشناخته‌ها رد می‌شوند: هرگز بی‌صدا به sandbox برنمی‌گردد. */
export function createSmsSender(adapter: string): SmsSender {
  if (adapter === "sandbox") return new SandboxSms();
  if (adapter === "real") throw new Error("SMS_ADAPTER=real هنوز پیاده‌سازی/آزمون نشده است؛ راه‌اندازی متوقف شد (جایگزینی پنهانی با sandbox انجام نمی‌شود).");
  throw new Error(`SMS_ADAPTER ناشناخته است: «${adapter}». مقدار مجاز: sandbox`);
}
