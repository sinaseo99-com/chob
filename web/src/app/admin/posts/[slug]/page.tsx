import { notFound } from "next/navigation";
import { ContentEditor } from "@/components/admin/ContentEditor";
import { postInit, allPostSlugs } from "@/lib/editor-init";
export const metadata = { title: "ویرایش نوشته" };
export function generateStaticParams() { return [...allPostSlugs(), "new"].map((slug) => ({ slug })); }
export default async function Edit({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params; const init = postInit(slug); if (!init) notFound();
  return (<><h1>{slug === "new" ? "افزودن نوشته" : "ویرایش نوشته"} <span className="badge badge-sample">نمونه</span></h1><ContentEditor key={slug} init={init} /></>);
}
