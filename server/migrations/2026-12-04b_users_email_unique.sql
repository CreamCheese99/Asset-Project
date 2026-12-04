-- อีเมลผู้ใช้: เก็บเป็นตัวพิมพ์เล็กไม่มีช่องว่าง และห้ามซ้ำ
-- (การล็อกอิน LDAP เทียบอีเมลกับตาราง users ถ้ามีซ้ำระบบจะเลือกแถวใดแถวหนึ่งแบบสุ่ม)
-- รันซ้ำได้ ถ้ามีอีเมลซ้ำอยู่แล้ว CREATE UNIQUE INDEX จะล้มเหลว ให้ลบแถวที่ซ้ำก่อน:
--   SELECT LOWER(TRIM(user_email)), array_agg(user_id) FROM users GROUP BY 1 HAVING COUNT(*) > 1;

BEGIN;

UPDATE public.users
SET user_email = LOWER(TRIM(user_email))
WHERE user_email IS NOT NULL AND user_email <> LOWER(TRIM(user_email));

CREATE UNIQUE INDEX IF NOT EXISTS users_email_unique
  ON public.users (LOWER(TRIM(user_email)));

COMMIT;
