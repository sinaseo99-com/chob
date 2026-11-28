import { SellPageView, sellMeta } from "@/sellkit/SellPageView";
export const generateMetadata = () => sellMeta("admin-application-review");
export default function Page() { return <SellPageView slug="admin-application-review" />; }
