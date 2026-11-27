"use client";
import { ErrorState } from "@/components/States";
export default function Error({ reset }: { error: Error; reset: () => void }) {
  return <ErrorState title="مشکلی پیش آمد" cause="بارگذاری این صفحه کامل نشد؛ احتمالاً اتصال یا سرور موقتاً در دسترس نیست." action="چند لحظه بعد دوباره تلاش کنید. اگر ادامه داشت، از صفحهٔ اصلی وارد شوید." onRetry={reset} />;
}
