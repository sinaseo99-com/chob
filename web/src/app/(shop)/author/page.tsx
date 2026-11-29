import { KitPage, kitPublicMeta } from "@/kit/KitPage";
export const dynamic = "force-dynamic";
export const metadata = kitPublicMeta("author", "/author");
export default function Page() { return <KitPage name="author" ssr="/author" />; }
