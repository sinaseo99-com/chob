import { SellPageView, sellMeta } from "@/sellkit/SellPageView";
export const generateMetadata = () => sellMeta("seller-onboarding-03-store");
export default function Page() { return <SellPageView slug="seller-onboarding-03-store" />; }
