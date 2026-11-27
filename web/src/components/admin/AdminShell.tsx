"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Icon } from "./Icon";

export type MenuItem = { href: string; label: string; icon: string; badge?: number; children?: { href: string; label: string }[]; separatorBefore?: boolean };
type Props = { area: string; home: string; menu: MenuItem[]; userLabel: string; newLinks?: { href: string; label: string }[]; children: ReactNode };

/** پوستهٔ پنل (الگوی مدیریت وردپرس): نوار بالا، منوی کناری جمع‌شونده با زیرمنو، محتوای اصلی. در موبایل منو کشوی کناری است. */
export function AdminShell({ area, home, menu, userLabel, newLinks = [], children }: Props) {
  const path = usePathname();
  const [folded, setFolded] = useState(false);
  const [open, setOpen] = useState(false);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const navRef = useRef<HTMLElement>(null);

  useEffect(() => { try { setFolded(localStorage.getItem("adm-folded") === "1"); } catch { /* ذخیره‌سازی در دسترس نیست */ } }, []);
  useEffect(() => { setOpen(false); }, [path]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { setOpen(false); toggleRef.current?.focus(); } };
    document.addEventListener("keydown", onKey); return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  const setFold = (v: boolean) => { setFolded(v); try { localStorage.setItem("adm-folded", v ? "1" : "0"); } catch { /* نادیده */ } };
  const isCurrent = (href: string) => (href === home ? path === home : path === href || path.startsWith(href + "/"));

  return (
    <div className={`adm${folded ? " is-folded" : ""}${open ? " menu-open" : ""}`}>
      <a className="skip-link" href="#main">رفتن به محتوای اصلی</a>
      <header className="adm-bar">
        <button ref={toggleRef} type="button" className="adm-bar-btn adm-menu-toggle" aria-expanded={open} aria-controls="adm-menu" onClick={() => setOpen(!open)}>
          <Icon name="menu" /><span className="sr-only">{open ? "بستن منو" : "باز کردن منو"}</span>
        </button>
        <Link className="adm-bar-item adm-bar-site" href={home}><Icon name="dashboard" size={18} /><span>{area}</span></Link>
        <Link className="adm-bar-item" href="/"><Icon name="site" size={18} /><span className="adm-hide-sm">مشاهدهٔ فروشگاه</span><span className="sr-only adm-show-sm">مشاهدهٔ فروشگاه</span></Link>
        {newLinks.length > 0 && (
          <div className="adm-bar-item adm-bar-new">
            <button type="button" className="adm-bar-btn" aria-haspopup="true"><Icon name="plus" size={18} /><span className="adm-hide-sm">تازه</span><span className="sr-only adm-show-sm">افزودن تازه</span></button>
            <ul className="adm-bar-sub">{newLinks.map((l) => <li key={l.href}><Link href={l.href}>{l.label}</Link></li>)}</ul>
          </div>
        )}
        <span className="adm-bar-spacer" />
        <span className="adm-bar-item adm-bar-user"><span className="badge badge-sample">نمونه</span> <span className="adm-hide-sm">{userLabel}</span></span>
      </header>
      {open && <div className="adm-scrim" onClick={() => setOpen(false)} aria-hidden="true" />}
      <nav ref={navRef} id="adm-menu" className="adm-menu" aria-label={`منوی ${area}`}>
        <ul>
          {menu.map((m) => {
            const cur = isCurrent(m.href) || (m.href !== home && !!m.children?.some((c) => path === c.href || path.startsWith(c.href + "/"))); const hasSub = !!m.children?.length;
            return (
              <li key={m.href} className={`adm-item${cur ? " is-current" : ""}${hasSub ? " has-sub" : ""}${m.separatorBefore ? " sep" : ""}`}>
                <Link href={m.href} aria-current={path === m.href ? "page" : undefined}>
                  <Icon name={m.icon} /><span className="adm-label">{m.label}</span>
                  {m.badge ? <span className="adm-count" aria-label={`${m.badge} مورد نیازمند اقدام`}>{m.badge}</span> : null}
                </Link>
                {hasSub && (
                  <ul className="adm-sub">
                    <li className="adm-sub-title" aria-hidden="true">{m.label}</li>
                    {m.children!.map((c) => <li key={c.href}><Link href={c.href} aria-current={path === c.href ? "page" : undefined}>{c.label}</Link></li>)}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
        <button type="button" className="adm-collapse" onClick={() => setFold(!folded)} aria-pressed={folded}>
          <Icon name="fold" /><span className="adm-label">{folded ? "گسترش منو" : "جمع‌کردن منو"}</span>
        </button>
      </nav>
      <main id="main" className="adm-main" tabIndex={-1}>
        <div className="adm-wrap">{children}</div>
        <footer className="adm-foot">محیط آزمایشی محلی؛ داده‌ها و ورود نمونه‌اند. ورود و نقش‌ها در بستهٔ ۲ ساخته می‌شود.</footer>
      </main>
    </div>
  );
}
