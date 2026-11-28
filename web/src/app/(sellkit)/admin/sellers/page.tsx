import { SellPageView, sellMeta } from "@/sellkit/SellPageView";
export const generateMetadata = () => sellMeta("admin-sellers");
export default function Page() { return <SellPageView slug="admin-sellers" />; }
