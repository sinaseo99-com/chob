import { SellPageView, sellMeta } from "@/sellkit/SellPageView";
export const generateMetadata = () => sellMeta("buying-guide");
export default function Page() { return <SellPageView slug="buying-guide" />; }
