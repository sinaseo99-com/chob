import { KitPage, kitPublicMeta } from "@/kit/KitPage";
export const dynamic = "force-dynamic";
export const metadata = kitPublicMeta("blog_home", "/blog");
export default function Page() { return <KitPage name="blog_home" ssr="/blog" />; }
