import type { Metadata } from "next";
import { Suspense } from "react";
import { SandboxGateway } from "@/components/OrderViews";
export const metadata: Metadata = { title: "درگاه آزمایشی", robots: { index: false, follow: false } };
export default function Page() { return <Suspense fallback={<div className="state" aria-busy="true">در حال بارگذاری…</div>}><><h1 className="sr-only">درگاه آزمایشی</h1><SandboxGateway /></></Suspense>; }
