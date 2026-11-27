"use client";
import { createContext, useContext } from "react";
import { formatMoney, toRial, formatNumber } from "@/lib/format";
/** اگر یکی از مبلغ‌های یک خلاصه بر ۱۰ بخش‌پذیر نباشد، همهٔ آن خلاصه به ریال نشان داده می‌شود تا واحدها قاطی نشوند. */
export const RialCtx = createContext(false);
export const needsRial = (...v: (bigint | string)[]) => v.some((x) => toRial(x) % 10n !== 0n);
export function M({ r }: { r: string | bigint }) {
  const forced = useContext(RialCtx);
  const m = forced ? { text: formatNumber(toRial(r)), unit: "ریال" } : formatMoney(r);
  return <span className="price-inline"><bdi className="num">{m.text}</bdi> <small>{m.unit}</small></span>;
}
