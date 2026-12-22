import { KitPage, kitMeta } from "@/kit/KitPage";
import { kitSeo, withSite, KitLd, homeLd } from "@/kit/seo";
export const dynamic = "force-dynamic";
export async function generateMetadata() { return withSite({ ...kitMeta("home"), ...kitSeo({ title: "خانه‌ای به سلیقه تو", description: "مبلمان و لوازم چوبی خانه با امکان انتخاب رنگ و پارچه، پرداخت کامل یا بیعانه و ارسال هماهنگ‌شده با فروشنده.", path: "/" }) }, { home: true }); }
export default function Page() { return (<><KitPage name="home" ssr="/" /><KitLd data={homeLd()} /></>); }
