import type { Metadata } from "next";
import { Addresses } from "@/components/OrderViews";
export const metadata: Metadata = { title: "نشانی‌ها", robots: { index: false, follow: false } };
export default function Page() { return (<><h1>نشانی‌ها</h1><Addresses /></>); }
