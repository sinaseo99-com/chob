import { KitPage, kitPublicMeta } from "@/kit/KitPage";
import { withSite } from "@/kit/seo";
export const dynamic = "force-dynamic";
export async function generateMetadata() { return withSite(kitPublicMeta("article_category", "/blog/category")); }
export default function Page() { return <KitPage name="article_category" ssr="/blog/category" />; }
