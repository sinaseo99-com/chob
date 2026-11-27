"use client";
import { useRef, useState } from "react";

/** تصویر اصلی + بندانگشتی + بزرگ‌نمایی (DSN-03). هر تصویر ابعاد ثابت دارد و alt اختصاصی. */
export function Gallery({ images }: { images: { src: string; alt: string }[] }) {
  const [i, setI] = useState(0);
  const zoom = useRef<HTMLDialogElement>(null);
  const cur = images[i] ?? images[0];
  if (!cur) return null;
  return (
    <div className="gallery">
      <div className="gallery-main">
        <button type="button" onClick={() => zoom.current?.showModal()} aria-label={`بزرگ‌نمایی: ${cur.alt}`} style={{ all: "unset", display: "block", inlineSize: "100%", blockSize: "100%", cursor: "zoom-in" }}>
          <img src={cur.src} alt={cur.alt} width={800} height={600} fetchPriority="high" />
        </button>
      </div>
      {images.length > 1 && (
        <div className="gallery-thumbs" role="group" aria-label="تصویرهای کالا">
          {images.map((im, k) => (
            <button key={k} type="button" className="thumb" aria-current={k === i} aria-label={`تصویر ${k + 1} از ${images.length}: ${im.alt}`} onClick={() => setI(k)}>
              <img src={im.src} alt="" width={800} height={600} loading="lazy" />
            </button>
          ))}
        </div>
      )}
      <dialog ref={zoom} className="modal" aria-label={`تصویر بزرگ: ${cur.alt}`} onClick={(e) => { if (e.target === zoom.current) zoom.current?.close(); }}>
        <img className="zoom-img" src={cur.src} alt={cur.alt} width={800} height={600} />
        <div className="modal-actions"><button type="button" className="btn btn-primary" onClick={() => zoom.current?.close()}>بستن</button></div>
      </dialog>
    </div>
  );
}
