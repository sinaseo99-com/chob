import type { Metadata } from "next";
import { AuthForm } from "@/components/OrderViews";
export const metadata: Metadata = { title: "ورود", robots: { index: false, follow: false } };
export default function Page() { return (<><h1>ورود</h1><AuthForm mode="login" /></>); }
