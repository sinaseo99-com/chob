import { SellPageView, sellMeta } from "@/sellkit/SellPageView";
export const generateMetadata = () => sellMeta("admin-seller-bulk-edit");
export default function Page() { return <SellPageView slug="admin-seller-bulk-edit" />; }
