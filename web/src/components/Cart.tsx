"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { CartItem } from "@/lib/cart-math";

type Ctx = { items: CartItem[]; count: number; ready: boolean; add: (slug: string, variantId: string, qty?: number) => void; setQty: (slug: string, variantId: string, qty: number) => void; remove: (slug: string, variantId: string) => void; clear: () => void };
const C = createContext<Ctx | null>(null);
const KEY = "cart-v1";
/** سبد نمونه در مرورگر (localStorage). سبد واقعی سمت سرور با قیمت/موجودی معتبر در بسته ۴ ساخته می‌شود. */
export function CartProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<CartItem[]>([]); const [ready, setReady] = useState(false);
  useEffect(() => { try { const r = localStorage.getItem(KEY); if (r) setItems(JSON.parse(r)); } catch { /* ندارد */ } setReady(true); }, []);
  const save = useCallback((n: CartItem[]) => { setItems(n); try { localStorage.setItem(KEY, JSON.stringify(n)); } catch { /* نادیده */ } }, []);
  const v = useMemo<Ctx>(() => ({
    items, ready, count: items.reduce((a, i) => a + i.qty, 0),
    add: (slug, variantId, qty = 1) => { const f = items.find((i) => i.slug === slug && i.variantId === variantId); save(f ? items.map((i) => (i === f ? { ...i, qty: Math.min(10, i.qty + qty) } : i)) : [...items, { slug, variantId, qty }]); },
    setQty: (slug, variantId, qty) => save(qty <= 0 ? items.filter((i) => !(i.slug === slug && i.variantId === variantId)) : items.map((i) => (i.slug === slug && i.variantId === variantId ? { ...i, qty: Math.min(10, qty) } : i))),
    remove: (slug, variantId) => save(items.filter((i) => !(i.slug === slug && i.variantId === variantId))),
    clear: () => save([]),
  }), [items, ready, save]);
  return <C.Provider value={v}>{children}</C.Provider>;
}
export const useCart = () => { const c = useContext(C); if (!c) throw new Error("CartProvider لازم است"); return c; };
