import { SellPageView, sellMeta } from "@/sellkit/SellPageView";
export const generateMetadata = () => sellMeta("payment-methods");
export default function Page() { return <SellPageView slug="payment-methods" />; }
