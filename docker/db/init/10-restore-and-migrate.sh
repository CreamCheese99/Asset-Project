#!/bin/sh
# รันอัตโนมัติครั้งแรกที่สร้าง volume ฐานข้อมูล (ฐานข้อมูลว่าง) เท่านั้น
# 1) restore ไฟล์ .dump ตัวล่าสุดใน /backup (จาก pg_dump -Fc)
# 2) รันไฟล์ migration ทั้งหมดใน /migrations ตามลำดับชื่อไฟล์
set -e

DUMP=$(ls -1 /backup/*.dump 2>/dev/null | sort | tail -n 1 || true)

if [ -n "$DUMP" ]; then
  echo ">> restore $DUMP -> $POSTGRES_DB"
  pg_restore --no-owner --role="$POSTGRES_USER" --exit-on-error \
    -U "$POSTGRES_USER" -d "$POSTGRES_DB" "$DUMP"
else
  echo ">> ไม่พบไฟล์ .dump ใน /backup — ข้ามการ restore"
fi

HAS_SCHEMA=$(psql -tA -U "$POSTGRES_USER" -d "$POSTGRES_DB" \
  -c "SELECT to_regclass('public.mainasset') IS NOT NULL")

if [ "$HAS_SCHEMA" = "t" ]; then
  for f in $(ls -1 /migrations/*.sql 2>/dev/null | sort); do
    echo ">> migration $f"
    psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" -f "$f"
  done
else
  echo ">> ยังไม่มีตาราง mainasset — ข้าม migration (ต้อง restore ข้อมูลก่อน)"
fi
