import { KitPage, kitMeta } from "@/kit/KitPage";
export const metadata = kitMeta("article_category");
export default function Page() { return <KitPage name="article_category" ssr="/blog/category" />; }
