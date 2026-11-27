import type { Metadata } from "next";
import { Suspense } from "react";
import { OrderView } from "@/components/OrderViews";
export const metadata: Metadata = { title: "پیگیری سفارش", robots: { index: false, follow: false } };
export default async function Page({ params }: { params: Promise<{ id: string }> }) { const { id } = await params; return (<><h1>سفارش <bdi className="ltr">{id}</bdi></h1><Suspense fallback={<div className="state" aria-busy="true">در حال بارگذاری…</div>}><OrderView id={id} /></Suspense></>); }
