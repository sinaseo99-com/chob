import Link from "next/link";
import type { ReactNode } from "react";

export function EmptyState({ title, children, actionHref, actionLabel }: { title: string; children?: ReactNode; actionHref?: string; actionLabel?: string }) {
  return (
    <div className="state" role="status">
      <h2>{title}</h2>
      {children && <p>{children}</p>}
      {actionHref && <Link className="btn btn-secondary" href={actionHref}>{actionLabel}</Link>}
    </div>
  );
}
/** پیام خطا: علت + اقدام اصلاحی (DSN-09). */
export function ErrorState({ title, cause, action, onRetry }: { title: string; cause: string; action: string; onRetry?: () => void }) {
  return (
    <div className="state" role="alert">
      <h2>{title}</h2>
      <p>{cause}</p>
      <p>{action}</p>
      {onRetry && <button className="btn btn-primary" type="button" onClick={onRetry}>تلاش دوباره</button>}
    </div>
  );
}
export function CardSkeleton() {
  return (
    <div className="card" aria-hidden="true">
      <div className="skeleton sk-media" />
      <div className="card-body"><div className="skeleton sk-line" style={{ inlineSize: "80%" }} /><div className="skeleton sk-line" style={{ inlineSize: "50%" }} /><div className="skeleton sk-line" style={{ inlineSize: "35%" }} /></div>
    </div>
  );
}
export function GridSkeleton({ count = 8 }: { count?: number }) {
  return (
    <div className="grid-cards" role="status" aria-busy="true" aria-label="در حال بارگذاری">
      <span className="sr-only">در حال بارگذاری…</span>
      {Array.from({ length: count }, (_, i) => <CardSkeleton key={i} />)}
    </div>
  );
}
