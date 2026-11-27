import { settings, settingState, groupLabel } from "@/lib/admin-data";
import { formatNumber } from "@/lib/format";
import Link from "next/link";
export const metadata = { title: "آمادگی انتشار" };
export default function Readiness() {
  const rows = settings.filter((s) => s.state !== "confirmed");
  const blockers = rows.filter((s) => s.state === "undetermined").length;
  return (
    <>
      <h1>آمادگی انتشار</h1>
      <div className={`notice ${blockers ? "notice-warning" : "notice-success"}`} role="status"><p><strong className="num">{formatNumber(blockers)}</strong> مورد تعیین‌نشده مانع انتشار عمومی است. این پروژه فقط محلی و آزمایشی است و هیچ پرداخت یا پیام واقعی ندارد.</p></div>
      <div className="adm-table-wrap" role="region" aria-label="تنظیم‌های تأییدنشده" tabIndex={0}>
        <table className="wp-list-table widefat striped">
          <caption className="sr-only">تنظیم‌های تأییدنشده</caption>
          <thead><tr><th scope="col">تنظیم</th><th scope="col">گروه</th><th scope="col">وضعیت</th><th scope="col">توضیح</th></tr></thead>
          <tbody>{rows.map((s) => <tr key={s.key}><th scope="row"><Link href="/admin/settings">{s.label}</Link><div className="adm-key"><bdi className="ltr">{s.key}</bdi></div></th><td>{groupLabel[s.group]}</td><td><span className={`badge badge-${settingState[s.state]!.tone}`}>{settingState[s.state]!.label}</span></td><td>{s.hint}</td></tr>)}</tbody>
        </table>
      </div>
    </>
  );
}
