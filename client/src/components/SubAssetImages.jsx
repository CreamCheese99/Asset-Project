import { useEffect, useRef } from "react";
import API from "../API";
import { uploadsUrl } from "../utils/format";
import { useImageLightbox } from "./ImageLightbox";

// รูปภาพของพัสดุย่อย 2 รูป (คอลัมน์ subasset.image1, image2)
export const SUB_IMAGE_SLOTS = [1, 2];
const MAX_SIZE = 5 * 1024 * 1024;
const ACCEPT = "image/jpeg,image/png,image/gif,image/webp";

// สถานะเริ่มต้นของฟอร์มรูป: existing = ชื่อไฟล์ที่บันทึกแล้ว, file = ไฟล์ใหม่ที่เลือก, remove = ขอลบรูปเดิม
export const initialSubImages = (item = null) =>
  Object.fromEntries(
    SUB_IMAGE_SLOTS.map((slot) => [
      slot,
      { existing: item?.[`image${slot}`] || null, file: null, preview: null, remove: false },
    ])
  );

// บันทึกรูปหลังจากบันทึกพัสดุย่อยแล้ว (ต้องมี sub_asset_id ก่อน)
// คืนรายการข้อความผิดพลาด (ถ้ามี) เพื่อแจ้งผู้ใช้
export async function saveSubAssetImages(subAssetId, images) {
  const errors = [];
  for (const slot of SUB_IMAGE_SLOTS) {
    const s = images[slot];
    try {
      if (s.file) {
        const fd = new FormData();
        fd.append("slot", slot);
        fd.append("image", s.file);
        await API.post(`/subasset/${subAssetId}/image`, fd, {
          headers: { "Content-Type": "multipart/form-data" },
        });
      } else if (s.remove && s.existing) {
        await API.delete(`/subasset/${subAssetId}/image/${slot}`);
      }
    } catch (err) {
      errors.push(`รูปที่ ${slot}: ${err.response?.data?.error || "บันทึกไม่สำเร็จ"}`);
    }
  }
  return errors;
}

export const hasImageChanges = (images) =>
  SUB_IMAGE_SLOTS.some((slot) => images[slot].file || (images[slot].remove && images[slot].existing));

// ช่องเลือกรูป 2 ช่อง พร้อมตัวอย่าง (ใช้ในฟอร์มพัสดุย่อย)
export function SubAssetImageFields({ images, onChange, labelClassName = "block text-gray-700 text-sm mb-2" }) {
  // คืนหน่วยความจำของ preview เมื่อปิดฟอร์ม (อ่านค่าล่าสุดผ่าน ref)
  const latest = useRef(images);
  latest.current = images;
  useEffect(
    () => () =>
      SUB_IMAGE_SLOTS.forEach((slot) => latest.current[slot].preview && URL.revokeObjectURL(latest.current[slot].preview)),
    []
  );

  const setSlot = (slot, patch) => {
    const old = images[slot].preview;
    if (old && patch.preview !== old) URL.revokeObjectURL(old); // preview เดิมถูกแทนที่
    onChange({ ...images, [slot]: { ...images[slot], ...patch } });
  };

  const [openLightbox, lightbox] = useImageLightbox();
  const shownOf = (s) => s.preview || (!s.remove && s.existing ? uploadsUrl(s.existing) : null);
  const allShown = SUB_IMAGE_SLOTS.map((slot) => shownOf(images[slot])).filter(Boolean);

  const pick = (slot, file) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      alert("กรุณาเลือกไฟล์รูปภาพเท่านั้น");
      return;
    }
    if (file.size > MAX_SIZE) {
      alert("ไฟล์รูปภาพต้องไม่เกิน 5MB");
      return;
    }
    setSlot(slot, { file, preview: URL.createObjectURL(file), remove: false });
  };

  return (
    <>
      {SUB_IMAGE_SLOTS.map((slot) => {
        const s = images[slot];
        const shown = shownOf(s);
        return (
          <div key={slot}>
            <label className={labelClassName}>รูปภาพ {slot}</label>
            <div className="flex items-start gap-3">
              <div className="w-24 h-24 border rounded-lg bg-gray-50 flex items-center justify-center overflow-hidden shrink-0">
                {shown ? (
                  <img
                    src={shown}
                    alt={`รูปภาพ ${slot}`}
                    title="คลิกเพื่อดูรูปขนาดใหญ่"
                    className="w-full h-full object-cover cursor-zoom-in"
                    onClick={() => openLightbox(allShown, allShown.indexOf(shown))}
                  />
                ) : (
                  <span className="text-xs text-gray-400">ไม่มีรูป</span>
                )}
              </div>
              <div className="flex flex-col gap-2 text-sm">
                <input
                  type="file"
                  accept={ACCEPT}
                  onChange={(e) => {
                    pick(slot, e.target.files[0]);
                    e.target.value = ""; // เลือกไฟล์เดิมซ้ำได้
                  }}
                />
                {shown && (
                  <button
                    type="button"
                    className="self-start text-blue-600 hover:underline"
                    onClick={() => openLightbox(allShown, allShown.indexOf(shown))}
                  >
                    ดูรูปใหญ่
                  </button>
                )}
                {(s.file || (s.existing && !s.remove)) && (
                  <button
                    type="button"
                    className="self-start text-red-600 hover:underline"
                    onClick={() => setSlot(slot, { file: null, preview: null, remove: !!s.existing })}
                  >
                    ลบรูป
                  </button>
                )}
                {s.remove && s.existing && !s.file && (
                  <span className="text-xs text-orange-600">จะลบรูปเดิมเมื่อกดบันทึก</span>
                )}
              </div>
            </div>
          </div>
        );
      })}
      {lightbox}
    </>
  );
}

// รูปย่อในตาราง (คลิกเพื่อดูรูปใหญ่) — onOpen(urls, index)
export function SubAssetThumbs({ item, onOpen }) {
  const files = SUB_IMAGE_SLOTS.map((slot) => item[`image${slot}`]).filter(Boolean);
  const urls = files.map(uploadsUrl);
  if (files.length === 0) return <span className="text-gray-400">-</span>;
  return (
    <div className="flex gap-1 justify-center">
      {files.map((f, i) => (
        <img
          key={f}
          src={urls[i]}
          alt="รูปพัสดุย่อย"
          title="คลิกเพื่อดูรูปขนาดใหญ่"
          className="w-10 h-10 object-cover rounded cursor-zoom-in border"
          onClick={() => onOpen && onOpen(urls, i)}
        />
      ))}
    </div>
  );
}
