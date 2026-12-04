-- ห้ามลบภาควิชา/หน่วยงานที่ยังมีข้อมูลผูกอยู่ (เดิม users และ curriculum เป็น ON DELETE CASCADE
-- ทำให้ลบภาควิชาแล้วผู้ใช้และหลักสูตรถูกลบตามไปโดยไม่แจ้งเตือน)
-- ON UPDATE CASCADE คงไว้ตามเดิม, คง NOT VALID ไว้เพื่อไม่ให้ล้มเหลวกับข้อมูลเก่าที่อาจไม่สมบูรณ์
-- (ข้อจำกัด RESTRICT ยังทำงานทุกครั้งที่ลบภาควิชา) รันซ้ำได้

BEGIN;

ALTER TABLE public.users DROP CONSTRAINT IF EXISTS department_id;
ALTER TABLE public.users
  ADD CONSTRAINT department_id FOREIGN KEY (department_id)
  REFERENCES public.department (department_id)
  ON UPDATE CASCADE ON DELETE RESTRICT NOT VALID;

ALTER TABLE public.curriculum DROP CONSTRAINT IF EXISTS department_id;
ALTER TABLE public.curriculum
  ADD CONSTRAINT department_id FOREIGN KEY (department_id)
  REFERENCES public.department (department_id)
  ON UPDATE CASCADE ON DELETE RESTRICT NOT VALID;

ALTER TABLE public.mainasset DROP CONSTRAINT IF EXISTS department_id;
ALTER TABLE public.mainasset
  ADD CONSTRAINT department_id FOREIGN KEY (department_id)
  REFERENCES public.department (department_id)
  ON UPDATE CASCADE ON DELETE RESTRICT NOT VALID;

COMMIT;
