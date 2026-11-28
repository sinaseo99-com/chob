import { SellPageView, sellMeta } from "@/sellkit/SellPageView";
export const generateMetadata = () => sellMeta("seller-onboarding-05-bank");
export default function Page() { return <SellPageView slug="seller-onboarding-05-bank" />; }
