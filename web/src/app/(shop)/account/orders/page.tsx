import type { Metadata } from "next";
import { AccountOrders } from "@/components/OrderViews";
export const metadata: Metadata = { title: "سفارش‌های من", robots: { index: false, follow: false } };
export default function Page() { return (<><h1>سفارش‌های من</h1><AccountOrders /></>); }
