import { notFound } from "next/navigation";
import { ContentEditor } from "@/components/admin/ContentEditor";
import { productInit, allProductSlugs } from "@/lib/editor-init";
export const metadata = { title: "ویرایش محصول" };
export function generateStaticParams() { return [...allProductSlugs(), "new"].map((slug) => ({ slug })); }
export default async function Edit({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params; const init = productInit(slug); if (!init) notFound();
  return (<><h1>{slug === "new" ? "افزودن محصول" : "ویرایش محصول"} <span className="badge badge-sample">نمونه</span></h1><ContentEditor key={slug} init={init} /></>);
}
