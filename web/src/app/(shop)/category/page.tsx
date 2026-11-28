import { KitPage, kitPublicMeta } from "@/kit/KitPage";
export const metadata = kitPublicMeta("category", "/category");
export default function Page() { return <KitPage name="category" ssr="/category" />; }
