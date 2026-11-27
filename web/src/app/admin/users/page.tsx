import Link from "next/link";
import { DataTable, type Col } from "@/components/admin/DataTable";
import { users, roles, userStatus } from "@/lib/admin-data2";
export const metadata = { title: "کاربران" };
const rl = Object.fromEntries(roles.map((r) => [r.key, r.label]));
const columns: Col[] = [{ key: "name", title: "نام", primary: true, sortable: true }, { key: "email", title: "ایمیل", type: "id", low: true }, { key: "role", title: "نقش", sortable: true }, { key: "last", title: "آخرین ورود", type: "date", low: true, sortable: true }, { key: "status", title: "وضعیت", type: "status", statuses: userStatus }];
export default function U() { return (<><h1>کاربران <span className="badge badge-sample">نمونه</span></h1><p className="adm-lead">دسترسی‌ها در <Link href="/admin/users/roles">نقش‌ها</Link>. فروشنده فقط به پنل و دادهٔ خودش می‌رسد (جداسازی در سرور).</p><DataTable id="users" caption="کاربران" itemNoun="کاربر" columns={columns} rows={users.map((u) => ({ ...u, role: rl[u.role] ?? u.role }))} searchKeys={["name", "email", "role"]} searchLabel="جستجوی کاربر:" emptyTitle="کاربری نیست." bulk={[{ value: "disable", label: "غیرفعال‌سازی" }]} rowActions={[{ label: "ویرایش", note: "بستهٔ ۲." }]} /></>); }
