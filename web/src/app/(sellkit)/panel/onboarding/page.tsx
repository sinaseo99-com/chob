import { SellPageView, sellMeta } from "@/sellkit/SellPageView";
export const generateMetadata = () => sellMeta("seller-onboarding-hub");
export default function Page() { return <SellPageView slug="seller-onboarding-hub" />; }
