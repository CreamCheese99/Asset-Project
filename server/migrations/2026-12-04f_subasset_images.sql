-- รูปภาพของพัสดุย่อย 2 รูป (เก็บชื่อไฟล์ในโฟลเดอร์ uploads เหมือนรูปพัสดุหลัก)
-- รันซ้ำได้

ALTER TABLE public.subasset ADD COLUMN IF NOT EXISTS image1 character varying;
ALTER TABLE public.subasset ADD COLUMN IF NOT EXISTS image2 character varying;
