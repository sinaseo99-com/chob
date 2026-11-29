/**
 * زیرساخت مشترک e2e: شناسایی اجرا، لاگ فرایندها، و تشخیص ریشهٔ خطا به‌جای افزایش مهلت.
 *  - هر اجرا شناسهٔ یکتا، پایگاه‌دادهٔ مستقل، و لاگ جداگانهٔ API/Next دارد؛ پورتِ اشغال‌شده فوراً با نام فرایند مالک گزارش و اجرا متوقف می‌شود.
 *  - Diag: گام جاری، درخواست‌های شبکه (وضعیت/مدت/خطا)، خطاهای کنسول و pageerror را ثبت می‌کند و هنگام شکست همه را چاپ می‌کند.
 *  - waitOp: صبر بر پایهٔ «پایان همان عملیات» (پاسخ API مشخص) نه خواب ثابت؛ سپس UI با سقف کوتاه بررسی می‌شود.
 */
import { createWriteStream, mkdirSync } from "node:fs";
import { join } from "node:path";
import { connect } from "node:net";
import { execSync, spawn, type ChildProcess } from "node:child_process";
import { randomUUID } from "node:crypto";
import type { Page } from "puppeteer-core";

export const runId = (name: string) => `${name}-${randomUUID().slice(0, 8)}`;

/** پورت باید آزاد باشد؛ وگرنه اجرای قبلی/فرایند دیگری به‌جای این اجرا پاسخ می‌دهد و نتیجه بی‌معناست. */
export async function assertPortFree(port: number, what: string) {
  const used = await new Promise<boolean>((res) => { const s = connect({ port, host: "127.0.0.1" }); s.once("connect", () => { s.destroy(); res(true); }); s.once("error", () => res(false)); });
  if (!used) return;
  let owner = ""; try { owner = execSync(`ss -ltnp 2>/dev/null | grep ":${port} " | head -1`, { encoding: "utf8" }).trim(); } catch { /* ignore */ }
  throw new Error(`پورت ${port} (${what}) از قبل اشغال است؛ اجرای دیگری فعال است و نتیجه مستقل نمی‌شود. مالک: ${owner || "نامشخص"}`);
}

export function spawnLogged(id: string, label: string, cmd: string, args: string[], opts: { cwd?: string; env: NodeJS.ProcessEnv }): ChildProcess {
  const dir = join(process.cwd(), "e2e", "out", id); mkdirSync(dir, { recursive: true });
  const log = createWriteStream(join(dir, `${label}.log`));
  const p = spawn(cmd, args, { ...opts, stdio: ["ignore", "pipe", "pipe"] }); p.stdout!.pipe(log); p.stderr!.pipe(log);
  console.log(`[run ${id}] ${label} pid=${p.pid} log=e2e/out/${id}/${label}.log`);
  return p;
}

export type NetEvent = { t: number; method: string; url: string; status?: number; ms?: number; failed?: string };
export class Diag {
  step = "(شروع)"; net: NetEvent[] = []; consoleErrors: string[] = []; pageErrors: string[] = [];
  private t0 = Date.now(); private pending = new Map<string, NetEvent>();
  constructor(private page: Page, public id: string) {
    page.on("request", (r) => { if (!/\/(api|embedded-api)\//.test(r.url())) return; const e: NetEvent = { t: Date.now() - this.t0, method: r.method(), url: r.url().replace(/^https?:\/\/[^/]+/, "") }; this.pending.set(r.url() + r.method() + e.t, e); this.net.push(e); (r as any).__d = e; });
    page.on("response", (r) => { const e = (r.request() as any).__d as NetEvent | undefined; if (e) { e.status = r.status(); e.ms = Date.now() - this.t0 - e.t; } });
    page.on("requestfailed", (r) => { const e = (r as any).__d as NetEvent | undefined; if (e) e.failed = r.failure()?.errorText ?? "failed"; });
    page.on("console", (m) => { if (m.type() === "error") this.consoleErrors.push(`[${this.step}] ${m.text().slice(0, 240)}`); });
    page.on("pageerror", (e) => this.pageErrors.push(`[${this.step}] ${String(e).slice(0, 240)}`));
  }
  setStep(s: string) { this.step = s; }
  /** خلاصهٔ تشخیصی هنگام شکست: گام، آدرس، متن دیدنی، آخرین درخواست‌ها و خطاها */
  async dump(why: string) {
    const url = this.page.url(); const text = await this.page.evaluate(() => document.body?.innerText.replace(/\s+/g, " ").slice(0, 400) ?? "").catch(() => "(ناخوانا)");
    const dialog = await this.page.evaluate(() => (document.querySelector("#app-dialog[open]") as HTMLElement | null)?.innerText.replace(/\s+/g, " ").slice(0, 300) ?? "").catch(() => "");
    const last = this.net.slice(-12).map((e) => `${e.t}ms ${e.method} ${e.url} → ${e.failed ? "FAILED " + e.failed : (e.status ?? "در انتظار")}${e.ms != null ? ` (${e.ms}ms)` : ""}`).join("\n    ");
    console.log(`\n── تشخیص شکست [run ${this.id}] ──\n  علت: ${why}\n  گام: ${this.step}\n  آدرس: ${url}\n  متن صفحه: ${text}\n${dialog ? `  دیالوگ باز: ${dialog}\n` : ""}  آخرین درخواست‌های API:\n    ${last || "(هیچ)"}\n  خطاهای کنسول: ${this.consoleErrors.slice(-5).join(" | ") || "(ندارد)"}\n  خطاهای صفحه: ${this.pageErrors.slice(-5).join(" | ") || "(ندارد)"}\n`);
  }
  /** تا پایان همان عملیات: عمل را اجرا می‌کند و منتظر پاسخ API مشخص می‌ماند (نه خواب ثابت). */
  async op<T>(match: RegExp, method: string, action: () => Promise<T>, label = ""): Promise<{ status: number; result: T }> {
    const resp = this.page.waitForResponse((r) => r.request().method() === method && match.test(r.url()), { timeout: 15000 });
    const result = await action(); let r; try { r = await resp; } catch (e) { await this.dump(`پاسخ ${method} ${match} ${label} نیامد`); throw e; }
    await this.page.evaluate(() => new Promise<void>((res) => requestAnimationFrame(() => requestAnimationFrame(() => res())))); // یک فریم برای رندر نتیجه
    return { status: r.status(), result };
  }
  /** شرط UI با سقف کوتاه؛ در شکست، تشخیص چاپ می‌شود. فقط پس از پایان عملیات (op) استفاده شود. */
  async until(fn: () => Promise<boolean>, label: string, ms = 4000) {
    const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await new Promise((r) => setTimeout(r, 100)); }
    await this.dump(`شرط برقرار نشد: ${label}`); return false;
  }
}
