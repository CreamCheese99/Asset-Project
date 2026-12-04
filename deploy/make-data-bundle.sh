#!/usr/bin/env bash
# รวมฐานข้อมูลและรูปภาพเป็นไฟล์เดียว สำหรับส่งขึ้น VPS (รันบนเครื่องที่มีข้อมูล)
#
#   bash deploy/make-data-bundle.sh [ไฟล์.dump]
#
# ไม่ระบุไฟล์ = ใช้ .dump ล่าสุดใน data/deploy/ หรือ data/db-backup/
# ผลลัพธ์: data/deploy/asset-data-bundle.tar.gz
#   ├── db-backup/<ไฟล์>.dump   (restore อัตโนมัติตอนเปิดระบบครั้งแรก)
#   └── uploads/...             (รูปภาพครุภัณฑ์)
set -euo pipefail
cd "$(dirname "$0")/.."

DUMP="${1:-$(ls -1t data/deploy/*.dump data/db-backup/*.dump 2>/dev/null | head -n1 || true)}"
[ -n "$DUMP" ] && [ -f "$DUMP" ] || { echo "ไม่พบไฟล์ .dump" >&2; exit 1; }
[ -d data/uploads ] || { echo "ไม่พบ data/uploads" >&2; exit 1; }

STAGE="$(mktemp -d)"
trap 'rm -rf "$STAGE"' EXIT
mkdir -p "$STAGE/db-backup"
cp "$DUMP" "$STAGE/db-backup/"
cp -R data/uploads "$STAGE/uploads"

mkdir -p data/deploy
OUT=data/deploy/asset-data-bundle.tar.gz
COPYFILE_DISABLE=1 tar -czf "$OUT" -C "$STAGE" db-backup uploads
echo "สร้าง $OUT ($(du -h "$OUT" | cut -f1))"
echo "  ฐานข้อมูล: $(basename "$DUMP")"
echo "  รูปภาพ:    $(find "$STAGE/uploads" -type f | wc -l | tr -d ' ') ไฟล์"
