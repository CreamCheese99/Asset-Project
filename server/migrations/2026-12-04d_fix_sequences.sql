-- ตั้งค่า sequence ของคีย์อัตโนมัติให้มากกว่ารหัสสูงสุดที่มีอยู่
-- (ใน production พบว่า sequence ของ curriculum, department, asset_type ต่ำกว่ารหัสที่มีอยู่
--  ทำให้การเพิ่มภาควิชา/หลักสูตร/ประเภทสินทรัพย์ล้มเหลวเป็นครั้งคราวด้วย duplicate key)
-- ไม่ลดค่า sequence ที่มากอยู่แล้ว รันซ้ำได้

SELECT setval('public.curriculum_curriculum_id_seq',
  GREATEST((SELECT COALESCE(MAX(curriculum_id), 0) FROM public.curriculum),
           (SELECT last_value FROM public.curriculum_curriculum_id_seq)));

SELECT setval('public.department_department_id_seq',
  GREATEST((SELECT COALESCE(MAX(department_id), 0) FROM public.department),
           (SELECT last_value FROM public.department_department_id_seq)));

SELECT setval('public.typeasset_id_seq',
  GREATEST((SELECT COALESCE(MAX(asset_type_id), 0) FROM public.asset_type),
           (SELECT last_value FROM public.typeasset_id_seq)));

SELECT setval('public.users_user_id_seq',
  GREATEST((SELECT COALESCE(MAX(user_id), 0) FROM public.users),
           (SELECT last_value FROM public.users_user_id_seq)));

SELECT setval('public.userrole_user_role_id_seq',
  GREATEST((SELECT COALESCE(MAX(user_role_id), 0) FROM public.userrole),
           (SELECT last_value FROM public.userrole_user_role_id_seq)));

SELECT setval('public.subasset_sub_asset_id_seq',
  GREATEST((SELECT COALESCE(MAX(sub_asset_id), 0) FROM public.subasset),
           (SELECT last_value FROM public.subasset_sub_asset_id_seq)));

SELECT setval('public.assetcurriculum_asset_curriculum_id_seq',
  GREATEST((SELECT COALESCE(MAX(asset_curriculum_id), 0) FROM public.assetcurriculum),
           (SELECT last_value FROM public.assetcurriculum_asset_curriculum_id_seq)));
