import type { Metadata } from "next";
import { CartView } from "@/components/CartView";
export const metadata: Metadata = { title: "سبد خرید", robots: { index: false, follow: false } };
export default function Cart() { return (<><h1>سبد خرید</h1><CartView /></>); }
