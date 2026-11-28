import "@/styles/kit.css";
import "@/styles/kit-a11y.css";
import { brand, DEMO_DATA_NOTICE } from "@/lib/brand";
export default function ShopLayout({ children }: { children: React.ReactNode }) {
  return <>{brand.demoCatalog && <p role="note" data-demo-notice style={{ margin: 0, padding: "6px 12px", background: "var(--warning-bg, Canvas)", color: "var(--warning, CanvasText)", textAlign: "center", fontSize: 13 }}>{DEMO_DATA_NOTICE}</p>}{children}</>;
}
