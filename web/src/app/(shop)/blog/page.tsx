import { KitPage, kitPublicMeta } from "@/kit/KitPage";
import { withSite } from "@/kit/seo";
export const dynamic = "force-dynamic";
export async function generateMetadata() { return withSite(kitPublicMeta("blog_home", "/blog")); }
export default function Page() { return <KitPage name="blog_home" ssr="/blog" />; }
