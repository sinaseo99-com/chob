import { KitPage, kitMeta } from "@/kit/KitPage";
export const metadata = kitMeta("blog_home");
export default function Page() { return <KitPage name="blog_home" ssr="/blog" />; }
