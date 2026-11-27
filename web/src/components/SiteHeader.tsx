"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { brand } from "@/lib/brand";
import { topCategories, childrenOf } from "@/lib/sample-data";
import { formatNumber } from "@/lib/format";
import { Drawer } from "./Dialogs";
import { useCart } from "./Cart";

export function SiteHeader() {
  const { count, ready } = useCart(); const path = usePathname();
  const links = (
    <>
      {topCategories.map((c) => <Link key={c.slug} href={`/c/${c.slug}`}>{c.title}</Link>)}
      <Link href="/blog">مجله</Link><Link href="/about">دربارهٔ ما</Link><Link href="/contact">تماس</Link>
    </>
  );
  return (
    <header className="site-header">
      <div className="topbar"><div className="container">ارسال به سراسر کشور · ضمانت اصالت و سلامت کالا · پشتیبانی <bdi className="ltr">021-00000000</bdi></div></div>
      <div className="container bar">
        <Drawer label="منوی اصلی" buttonLabel="☰ منو" buttonClassName="btn btn-ghost menu-toggle"><nav aria-label="منوی موبایل">{links}</nav></Drawer>
        <Link href="/" className="brand">{brand.name}</Link>
        <form action="/search" role="search" className="header-search">
          <label className="sr-only" htmlFor="q">جست‌وجو در فروشگاه</label>
          <input id="q" name="q" type="search" placeholder="جست‌وجوی کالا…" />
          <button className="btn btn-secondary" type="submit" aria-label="جست‌وجو">جست‌وجو</button>
        </form>
        <nav className="head-actions" aria-label="حساب و سبد">
          <Link href="/account" className="head-link">حساب من</Link>
          <Link href="/cart" className="head-link cart-link" aria-label={`سبد خرید${ready && count ? `، ${formatNumber(count)} کالا` : ""}`}>سبد خرید{ready && count > 0 && <span className="cart-count" aria-hidden="true">{formatNumber(count)}</span>}</Link>
        </nav>
      </div>
      <nav className="nav-desktop-bar" aria-label="دسته‌ها">
        <ul className="container">
          {topCategories.map((c) => (
            <li key={c.slug} className="nav-item">
              <Link href={`/c/${c.slug}`} aria-current={path === `/c/${c.slug}` ? "page" : undefined}>{c.title}</Link>
              {childrenOf(c.slug).length > 0 && <ul className="nav-sub">{childrenOf(c.slug).map((s) => <li key={s.slug}><Link href={`/c/${s.slug}`}>{s.title}</Link></li>)}</ul>}
            </li>
          ))}
          <li className="nav-item"><Link href="/blog">مجله</Link></li><li className="nav-item"><Link href="/about">دربارهٔ ما</Link></li><li className="nav-item"><Link href="/contact">تماس</Link></li>
        </ul>
      </nav>
    </header>
  );
}
