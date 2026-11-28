import { SellPageView, sellMeta } from "@/sellkit/SellPageView";
export const generateMetadata = () => sellMeta("shipping-methods");
export default function Page() { return <SellPageView slug="shipping-methods" />; }
