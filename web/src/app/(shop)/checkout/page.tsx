import type { Metadata } from "next";
import { Suspense } from "react";
import { CheckoutView } from "@/components/CheckoutView";
export const metadata: Metadata = { title: "تسویه‌حساب", robots: { index: false, follow: false } };
export default function Checkout() { return (<><h1>تسویه‌حساب</h1><Suspense fallback={<div className="state" aria-busy="true">در حال بارگذاری…</div>}><CheckoutView /></Suspense></>); }
