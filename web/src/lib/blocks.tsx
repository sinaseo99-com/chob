import { fetchCatalog } from "@/lib/catalog-server";
import type { Block } from "@/lib/content-server";

/** متن مقاله: بند با خط خالی، «## » عنوان، «- » فهرست. فقط عناصر React ساخته می‌شود (بدون HTML خام) تا XSS ممکن نباشد. */
export function ArticleBody({ body }: { body: string }) {
  const out: React.ReactNode[] = [];
  body.split(/\n{2,}/).map((s) => s.trim()).filter(Boolean).forEach((blk, i) => {
    if (blk.startsWith("## ")) out.push(<h2 key={i} id={`s${i}`}>{blk.slice(3)}</h2>);
    else if (blk.split("\n").every((l) => l.startsWith("- "))) out.push(<ul key={i}>{blk.split("\n").map((l, k) => <li key={k}>{l.slice(2)}</li>)}</ul>);
    else out.push(<p key={i}>{blk}</p>);
  });
  return <>{out}</>;
}
const safeHref = (h: unknown) => (typeof h === "string" && /^(\/(?!\/)|https?:\/\/)/.test(h) ? h : "#");
const s = (v: unknown) => (typeof v === "string" ? v : "");
export async function PageBlocks({ blocks }: { blocks: Block[] }) {
  const needCat = blocks.some((b) => b.type === "products");
  const cat = needCat ? await fetchCatalog() : null;
  return (
    <>
      {blocks.map((b, i) => {
        switch (b.type) {
          case "hero": return <section key={i} className="empty-state" data-block="hero"><h1 style={{ fontSize: 38 }}>{s(b.title)}</h1>{s(b.subtitle) && <p>{s(b.subtitle)}</p>}{s(b.ctaLabel) && <a className="btn" href={safeHref(b.ctaHref)}>{s(b.ctaLabel)}</a>}</section>;
          case "text": return <section key={i} className="prose" data-block="text" style={{ maxWidth: 820 }}>{s(b.heading) && <h2>{s(b.heading)}</h2>}<ArticleBody body={s(b.body)} /></section>;
          case "image": return <figure key={i} data-block="image"><img src={`/api/files/media/${s(b.mediaId)}`} alt={s(b.alt)} style={{ maxWidth: "100%", height: "auto" }} loading="lazy" /></figure>;
          case "products": return <section key={i} data-block="products">{s(b.title) && <h2>{s(b.title)}</h2>}<ul>{(b.productSlugs as string[]).map((slug) => { const p = cat?.products.find((x) => x.id === slug); return p ? <li key={slug}><a href={`/p/${p.id}`}>{p.title}</a></li> : null; })}</ul></section>;
          case "cta": return <section key={i} data-block="cta">{s(b.text) && <p>{s(b.text)}</p>}<a className="btn" href={safeHref(b.href)}>{s(b.label)}</a></section>;
          case "faq": return <section key={i} data-block="faq"><h2>پرسش‌های متداول</h2>{(b.items as { q: string; a: string }[]).map((f, k) => <details key={k}><summary>{f.q}</summary><p>{f.a}</p></details>)}</section>;
          default: return null;
        }
      })}
    </>
  );
}
