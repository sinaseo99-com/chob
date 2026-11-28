import { SellPageView, sellMeta } from "@/sellkit/SellPageView";
export const generateMetadata = () => sellMeta("faq");
export default function Page() { return <SellPageView slug="faq" />; }
