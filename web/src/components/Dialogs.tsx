"use client";
import { useId, useRef, type ReactNode } from "react";

/* هر دو با <dialog> بومی: تله فوکوس، Esc و بازگشت فوکوس به دکمهٔ بازکننده را مرورگر انجام می‌دهد (DSN-08). */
function useDialog() {
  const ref = useRef<HTMLDialogElement>(null);
  return {
    ref,
    open: () => ref.current?.showModal(),
    close: () => ref.current?.close(),
    onBackdrop: (e: React.MouseEvent<HTMLDialogElement>) => { if (e.target === ref.current) ref.current?.close(); },
  };
}

export function Drawer({ label, buttonLabel, buttonClassName = "btn btn-ghost", children }: { label: string; buttonLabel: ReactNode; buttonClassName?: string; children: ReactNode }) {
  const d = useDialog(); const id = useId();
  return (
    <>
      <button type="button" className={buttonClassName} aria-haspopup="dialog" aria-controls={id} onClick={d.open}>{buttonLabel}</button>
      <dialog id={id} ref={d.ref} className="drawer" aria-label={label} onClick={d.onBackdrop}>
        <div className="drawer-inner">
          <button type="button" className="btn btn-secondary" onClick={d.close}>بستن</button>
          <div onClick={(e) => { if ((e.target as HTMLElement).closest("a")) d.close(); }}>{children}</div>
        </div>
      </dialog>
    </>
  );
}

export function Modal({ title, buttonLabel, buttonClassName = "btn btn-secondary", children }: { title: string; buttonLabel: ReactNode; buttonClassName?: string; children: ReactNode }) {
  const d = useDialog(); const id = useId(); const tid = `${id}-t`;
  return (
    <>
      <button type="button" className={buttonClassName} aria-haspopup="dialog" aria-controls={id} onClick={d.open}>{buttonLabel}</button>
      <dialog id={id} ref={d.ref} className="modal" aria-labelledby={tid} onClick={d.onBackdrop}>
        <h2 id={tid}>{title}</h2>
        {children}
        <div className="modal-actions"><button type="button" className="btn btn-primary" onClick={d.close}>بستن</button></div>
      </dialog>
    </>
  );
}
