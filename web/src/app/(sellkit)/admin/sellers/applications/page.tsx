import { SellPageView, sellMeta } from "@/sellkit/SellPageView";
export const generateMetadata = () => sellMeta("admin-seller-applications");
export default function Page() { return <SellPageView slug="admin-seller-applications" />; }
