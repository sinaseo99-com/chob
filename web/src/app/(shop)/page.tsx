import { KitPage, kitMeta } from "@/kit/KitPage";
import { kitSeo, KitLd, homeLd } from "@/kit/seo";
export const dynamic = "force-dynamic";
export const metadata = { ...kitMeta("home"), ...kitSeo({ title: "خانه‌ای به سلیقه تو", description: "مبلمان و لوازم چوبی خانه با امکان انتخاب رنگ و پارچه، پرداخت کامل یا بیعانه و ارسال هماهنگ‌شده با فروشنده.", path: "/" }) };
export default function Page() { return (<><KitPage name="home" ssr="/" /><KitLd data={homeLd()} /></>); }
