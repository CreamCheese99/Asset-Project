-- ปรับฐานข้อมูลสำหรับรอบแก้ไข 2026-12-04
-- รันครั้งเดียวกับฐานข้อมูล assets (รันซ้ำได้ ไม่เกิดผลซ้ำ):
--   psql -h localhost -U postgres -d assets -f server/migrations/2026-12-04_asset_updates.sql

BEGIN;

-- 4.3 จำนวนของพัสดุหลัก
ALTER TABLE public.mainasset ADD COLUMN IF NOT EXISTS quantity integer DEFAULT 1;

-- 4.1 เอาช่องราคากลางออกจากฟอร์ม -> ให้คอลัมน์เดิมมีค่า default เป็น 0
ALTER TABLE public.mainasset ALTER COLUMN averange_price SET DEFAULT 0;

-- 5.1 รหัสพัสดุย่อย (ตัวอักษร)
ALTER TABLE public.subasset ADD COLUMN IF NOT EXISTS sub_asset_code character varying;

-- 3.3 เปลี่ยนตัวเลือกสภาพการใช้งานครุภัณฑ์ "ใช้งาน" เป็น "ปกติ"
UPDATE public.mainasset SET status = 'ปกติ' WHERE status = 'ใช้งาน';

-- 3.4 ลบข้อมูลตัวอย่าง EXAMPLE-3 และ EXAMPLE-4 (รวมพัสดุย่อยและหลักสูตรที่ผูกไว้)
DELETE FROM public.subasset        WHERE main_asset_id IN ('EXAMPLE-3', 'EXAMPLE-4');
DELETE FROM public.assetcurriculum WHERE main_asset_id IN ('EXAMPLE-3', 'EXAMPLE-4');
DELETE FROM public.mainasset       WHERE main_asset_id IN ('EXAMPLE-3', 'EXAMPLE-4');

COMMIT;
