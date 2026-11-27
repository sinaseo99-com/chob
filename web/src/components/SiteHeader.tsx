import Link from "next/link";
import { brand } from "@/lib/brand";
import { categories } from "@/lib/sample-data";
import { Drawer } from "./Dialogs";

export function SiteHeader() {
  const links = (
    <>
      {categories.map((c) => <Link key={c.slug} href={`/c/${c.slug}`}>{c.title}</Link>)}
      <Link href="/compare?items=sample-sofa-1,sample-table-1">مقایسه</Link>
      <Link href="/panel">پنل فروشنده (نمونه)</Link>
      <Link href="/design">راهنمای طراحی</Link>
    </>
  );
  return (
    <header className="site-header">
      <div className="container bar">
        <Drawer label="منوی اصلی" buttonLabel="☰ منو" buttonClassName="btn btn-ghost menu-toggle">
          <nav aria-label="منوی موبایل">{links}</nav>
        </Drawer>
        <Link href="/" className="brand">{brand.name}</Link>
        <nav className="nav-desktop" aria-label="منوی اصلی">{links}</nav>
        <span className="header-spacer" />
        <form action="/search" role="search">
          <label className="sr-only" htmlFor="q">جست‌وجو</label>
          <input id="q" name="q" type="search" placeholder="جست‌وجو (نمونه)" />
        </form>
      </div>
    </header>
  );
}
