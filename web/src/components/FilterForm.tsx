import { Drawer } from "./Dialogs";

export type FilterValues = { cities: string[]; inStock: boolean; sort: string };
function Fields({ idp, v, cities }: { idp: string; v: FilterValues; cities: string[] }) {
  return (
    <form method="get" action="">
      <fieldset className="filter-group">
        <legend>شهر فروشنده</legend>
        {cities.map((c) => (
          <label key={c} className="check" htmlFor={`${idp}-${c}`}>
            <input id={`${idp}-${c}`} type="checkbox" name="city" value={c} defaultChecked={v.cities.includes(c)} /> {c}
          </label>
        ))}
      </fieldset>
      <label className="check" htmlFor={`${idp}-stock`}><input id={`${idp}-stock`} type="checkbox" name="stock" value="1" defaultChecked={v.inStock} /> فقط موجود</label>
      <div className="field">
        <label htmlFor={`${idp}-sort`}>مرتب‌سازی</label>
        <select id={`${idp}-sort`} name="sort" defaultValue={v.sort}>
          <option value="">پیش‌فرض</option><option value="price_asc">ارزان‌ترین</option><option value="price_desc">گران‌ترین</option>
        </select>
      </div>
      <button className="btn btn-primary" type="submit">اعمال فیلتر</button>{" "}
      <a className="btn btn-ghost" href="?">پاک‌کردن</a>
    </form>
  );
}
/** فرم GET ساده: بدون جاوااسکریپت هم کار می‌کند. موبایل: کشو؛ دسکتاپ: ستون کناری. */
export function FilterForm({ values, cities }: { values: FilterValues; cities: string[] }) {
  return (
    <>
      <div className="filter-toggle">
        <Drawer label="فیلترها" buttonLabel="فیلتر و مرتب‌سازی" buttonClassName="btn btn-secondary"><Fields idp="m" v={values} cities={cities} /></Drawer>
      </div>
      <aside className="filters-inline" aria-label="فیلترها"><Fields idp="d" v={values} cities={cities} /></aside>
    </>
  );
}
