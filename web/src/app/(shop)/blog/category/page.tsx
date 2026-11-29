import { KitPage, kitPublicMeta } from "@/kit/KitPage";
export const dynamic = "force-dynamic";
export const metadata = kitPublicMeta("article_category", "/blog/category");
export default function Page() { return <KitPage name="article_category" ssr="/blog/category" />; }
