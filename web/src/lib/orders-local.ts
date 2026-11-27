/* سفارش‌های نمونه در مرورگر (localStorage). سفارش واقعی با ایدمپوتنسی و تراکنش در سرور ساخته می‌شود — بسته ۴. */
export type OrderGroup = { sellerId: number; sellerName: string; lines: { title: string; variant: string; qty: number; unit: string }[]; items: string; shipping: string; discount: string; total: string; mode: "full" | "deposit"; payNow: string; balance: string; payment: "awaiting" | "paid" | "deposit_paid" | "failed"; fulfillment: "new"; shippingStatus: "not_shipped" };
export type LocalOrder = { id: string; createdAt: string; customer: { name: string; mobile: string; city: string; address: string; postal: string }; coupon: string; groups: OrderGroup[]; total: string; payNow: string };
const KEY = "orders-v1";
export const readOrders = (): LocalOrder[] => { try { return JSON.parse(localStorage.getItem(KEY) ?? "[]"); } catch { return []; } };
export const writeOrders = (o: LocalOrder[]) => { try { localStorage.setItem(KEY, JSON.stringify(o)); } catch { /* نادیده */ } };
export const nextOrderId = () => `T-${2000 + readOrders().length + 1}`;
export const readUser = (): { name: string; mobile: string } | null => { try { return JSON.parse(localStorage.getItem("user-v1") ?? "null"); } catch { return null; } };
export const writeUser = (u: { name: string; mobile: string } | null) => { try { u ? localStorage.setItem("user-v1", JSON.stringify(u)) : localStorage.removeItem("user-v1"); } catch { /* نادیده */ } };
