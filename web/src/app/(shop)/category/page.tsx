import { KitPage, kitPublicMeta } from "@/kit/KitPage";
import { withSite } from "@/kit/seo";
export const dynamic = "force-dynamic";
export async function generateMetadata() { return withSite(kitPublicMeta("category", "/category")); }
export default function Page() { return <KitPage name="category" ssr="/category" />; }
