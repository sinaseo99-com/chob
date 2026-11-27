import { notFound } from "next/navigation";
import { ContentEditor } from "@/components/admin/ContentEditor";
import { pageInit, allPageSlugs } from "@/lib/editor-init";
export const metadata = { title: "ویرایش برگه" };
export function generateStaticParams() { return [...allPageSlugs(), "new"].map((slug) => ({ slug })); }
export default async function Edit({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params; const init = pageInit(slug); if (!init) notFound();
  return (<><h1>{slug === "new" ? "افزودن برگه" : "ویرایش برگه"} <span className="badge badge-sample">نمونه</span></h1><ContentEditor key={slug} init={init} /></>);
}
