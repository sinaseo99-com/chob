import { SellPageView, sellMeta } from "@/sellkit/SellPageView";
export const generateMetadata = () => sellMeta("seller-landing");
export default function Page() { return <SellPageView slug="seller-landing" />; }
