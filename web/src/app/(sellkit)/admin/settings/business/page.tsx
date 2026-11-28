import { SellPageView, sellMeta } from "@/sellkit/SellPageView";
export const generateMetadata = () => sellMeta("admin-business-settings");
export default function Page() { return <SellPageView slug="admin-business-settings" />; }
