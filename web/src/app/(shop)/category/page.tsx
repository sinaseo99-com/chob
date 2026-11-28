import { KitPage, kitMeta } from "@/kit/KitPage";
export const metadata = kitMeta("category");
export default function Page() { return <KitPage name="category" ssr="/category" />; }
