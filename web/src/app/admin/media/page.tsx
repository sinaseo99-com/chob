import { media } from "@/lib/admin-data2";
export const metadata = { title: "کتابخانهٔ رسانه" };
export default function Media() {
  return (<><h1>کتابخانهٔ رسانه <span className="badge badge-sample">نمونه</span></h1><p className="adm-lead">{media.length} پرونده. همهٔ تصاویر SVG نمونه‌اند؛ بارگذاری واقعی با بررسی نوع و حجم و متن جایگزین الزامی در بستهٔ ۲ است.</p>
    <ul className="adm-media-grid">{media.map((m) => <li key={m.id}><img src={m.src} alt={m.alt} width={160} height={120} loading="lazy" /><span className="adm-media-name"><bdi className="ltr">{m.file}</bdi></span><small>{m.attached}</small></li>)}</ul></>);
}
