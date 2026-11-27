import type { Metadata } from "next";
import { AuthForm } from "@/components/OrderViews";
export const metadata: Metadata = { title: "ثبت‌نام", robots: { index: false, follow: false } };
export default function Page() { return (<><h1>ثبت‌نام</h1><AuthForm mode="register" /></>); }
