import { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";

// หน้าต่างดูรูปขนาดใหญ่ (lightbox) ใช้ร่วมกันทุกหน้า
// images = รายการ URL ของรูป, startIndex = รูปที่เปิดก่อน
export default function ImageLightbox({ images, startIndex = 0, onClose }) {
  const total = images.length;
  const [index, setIndex] = useState(Math.min(Math.max(startIndex, 0), total - 1));

  const prev = useCallback(() => setIndex((i) => (i - 1 + total) % total), [total]);
  const next = useCallback(() => setIndex((i) => (i + 1) % total), [total]);

  // ปุ่ม Esc / ลูกศรซ้ายขวา (capture เพื่อไม่ให้ป๊อปอัปที่อยู่ด้านหลังรับปุ่มไปด้วย)
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowLeft" && total > 1) prev();
      else if (e.key === "ArrowRight" && total > 1) next();
      else return;
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose, prev, next, total]);

  // ล็อกการเลื่อนหน้าด้านหลังขณะเปิด
  useEffect(() => {
    const old = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = old;
    };
  }, []);

  if (total === 0) return null;

  const navBtn =
    "absolute top-1/2 -translate-y-1/2 flex h-12 w-12 items-center justify-center rounded-full bg-black/50 text-3xl text-white hover:bg-black/80 focus:outline-none focus:ring-2 focus:ring-white";

  return createPortal(
    <div
      className="fixed inset-0 z-[1000] flex items-center justify-center bg-black/90"
      role="dialog"
      aria-modal="true"
      aria-label="ดูรูปภาพขนาดใหญ่"
      onClick={onClose}
    >
      <img
        key={images[index]}
        src={images[index]}
        alt={`รูปภาพ ${index + 1}`}
        className="block h-auto max-h-[90vh] w-auto max-w-[90vw] object-contain shadow-2xl select-none"
        onClick={(e) => e.stopPropagation()}
        draggable={false}
      />

      <button
        type="button"
        className="absolute right-4 top-4 flex h-11 w-11 items-center justify-center rounded-full bg-black/50 text-3xl leading-none text-white hover:bg-black/80 focus:outline-none focus:ring-2 focus:ring-white"
        onClick={(e) => {
          e.stopPropagation();
          onClose();
        }}
        aria-label="ปิด"
        title="ปิด (Esc)"
        autoFocus
      >
        &times;
      </button>

      {total > 1 && (
        <>
          <button
            type="button"
            className={`${navBtn} left-4`}
            onClick={(e) => {
              e.stopPropagation();
              prev();
            }}
            aria-label="รูปก่อนหน้า"
            title="รูปก่อนหน้า (←)"
          >
            &#8249;
          </button>
          <button
            type="button"
            className={`${navBtn} right-4`}
            onClick={(e) => {
              e.stopPropagation();
              next();
            }}
            aria-label="รูปถัดไป"
            title="รูปถัดไป (→)"
          >
            &#8250;
          </button>
          <div
            className="absolute bottom-4 left-1/2 -translate-x-1/2 rounded-full bg-black/60 px-4 py-1 text-sm text-white"
            onClick={(e) => e.stopPropagation()}
          >
            {index + 1} / {total}
          </div>
        </>
      )}
    </div>,
    document.body
  );
}

// ใช้งานง่าย: const [openLightbox, lightbox] = useImageLightbox();
// openLightbox(urls, index) แล้ววาง {lightbox} ไว้ใน JSX
export function useImageLightbox() {
  const [state, setState] = useState(null);
  const open = useCallback((images, index = 0) => {
    const list = (images || []).filter(Boolean);
    if (list.length) setState({ images: list, index });
  }, []);
  const close = useCallback(() => setState(null), []);
  const element = state ? <ImageLightbox images={state.images} startIndex={state.index} onClose={close} /> : null;
  return [open, element];
}
