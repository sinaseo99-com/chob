import { SellPageView, sellMeta } from "@/sellkit/SellPageView";
export const generateMetadata = () => sellMeta("seller-onboarding-01-account");
export default function Page() { return <SellPageView slug="seller-onboarding-01-account" />; }
