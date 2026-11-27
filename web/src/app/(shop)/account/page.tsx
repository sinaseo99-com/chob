import type { Metadata } from "next";
import { AccountHome } from "@/components/OrderViews";
export const metadata: Metadata = { title: "حساب من", robots: { index: false, follow: false } };
export default function Page() { return (<><h1>حساب من</h1><AccountHome /></>); }
