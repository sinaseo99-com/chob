import { SellPageView, sellMeta } from "@/sellkit/SellPageView";
export const generateMetadata = () => sellMeta("seller-onboarding-10-status");
export default function Page() { return <SellPageView slug="seller-onboarding-10-status" />; }
