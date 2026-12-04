-- รวมช่อง "การใช้งาน" เข้ากับ "สภาพการใช้งานครุภัณฑ์"
-- - พัสดุย่อย: ตัวเลือก "ใช้งาน" เปลี่ยนเป็น "ปกติ" (ชุดตัวเลือกเดียวกับพัสดุหลัก)
-- - พัสดุหลัก: ช่อง "การใช้งาน" (usage) ถูกเอาออกจากหน้าเว็บ ให้ค่าเท่ากับ status เสมอ
-- รันซ้ำได้

BEGIN;

UPDATE public.subasset  SET status = 'ปกติ' WHERE status = 'ใช้งาน';
UPDATE public.mainasset SET usage = status WHERE status <> '' AND usage IS DISTINCT FROM status;

COMMIT;
