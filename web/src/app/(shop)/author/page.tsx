import { KitPage, kitMeta } from "@/kit/KitPage";
export const metadata = kitMeta("author");
export default function Page() { return <KitPage name="author" ssr="/author" />; }
