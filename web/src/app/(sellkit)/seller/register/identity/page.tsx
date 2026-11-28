import { SellPageView, sellMeta } from "@/sellkit/SellPageView";
export const generateMetadata = () => sellMeta("seller-onboarding-02-identity");
export default function Page() { return <SellPageView slug="seller-onboarding-02-identity" />; }
