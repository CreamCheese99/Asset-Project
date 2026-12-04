#!/usr/bin/env bash
# อัปเดตระบบบนเครื่องที่ติดตั้งแล้ว: ดึงโค้ดใหม่ -> สำรองฐานข้อมูล -> build/รีสตาร์ท -> รัน migration
#
# รันจากโฟลเดอร์โปรเจกต์:
#   sudo bash deploy/update.sh                 # อัปเดตจาก branch ปัจจุบัน
#   sudo bash deploy/update.sh --branch main   # สลับไป branch อื่นแล้วอัปเดต
#
# ตัวเลือก
#   --branch NAME   branch ที่ต้องการ (ค่าเริ่มต้น = branch ปัจจุบัน)
#   --no-pull       ไม่ดึงโค้ดจาก git (build จากโค้ดที่มีอยู่)
#   --no-backup     ไม่สำรองฐานข้อมูลก่อนรัน migration (ไม่แนะนำ)
#
# ข้อมูลในฐานข้อมูล (volume pgdata), data/ และ .env ไม่ถูกแตะ
set -euo pipefail

BRANCH="" ; PULL=1 ; BACKUP=1
while [ $# -gt 0 ]; do
  case "$1" in
    --branch) BRANCH="$2"; shift 2 ;;
    --no-pull) PULL=0; shift ;;
    --no-backup) BACKUP=0; shift ;;
    -h|--help) sed -n '2,15p' "$0"; exit 0 ;;
    *) echo "ไม่รู้จักตัวเลือก: $1" >&2; exit 1 ;;
  esac
done

say()  { printf '\n\033[1;32m==> %s\033[0m\n' "$*"; }
warn() { printf '\033[1;33m[!] %s\033[0m\n' "$*"; }
die()  { printf '\033[1;31m[x] %s\033[0m\n' "$*" >&2; exit 1; }

# ทั้งสคริปต์อยู่ใน main() เพื่อให้ bash อ่านไฟล์ครบก่อนทำงาน
# (git pull อาจแทนที่ไฟล์นี้ระหว่างที่กำลังรัน)
main() {
cd "$(dirname "$0")/.."
[ -f docker-compose.yml ] || die "ไม่พบ docker-compose.yml — ให้รันจากโฟลเดอร์โปรเจกต์"
docker compose version >/dev/null 2>&1 || die "ใช้ docker ไม่ได้ (รันด้วย sudo หรือยังไม่ได้ติดตั้ง Docker)"
[ -f .env ] || die "ไม่พบ .env — ติดตั้งครั้งแรกให้ใช้ deploy/install-ubuntu.sh"

# git ต้องรันในนามเจ้าของโฟลเดอร์ (root รัน git ใน repo ของผู้ใช้อื่นจะถูกปฏิเสธ: dubious ownership)
OWNER="$(stat -c %U . 2>/dev/null || stat -f %Su .)"
as_owner() {
  if [ "$(id -un)" = "$OWNER" ]; then "$@"; else sudo -u "$OWNER" -H "$@"; fi
}

# ---------------------------------------------------------------- 1. โค้ด
BEFORE="$(as_owner git rev-parse --short HEAD)"
if [ "$PULL" -eq 1 ]; then
  if [ -n "$(as_owner git status --porcelain --untracked-files=no)" ]; then
    as_owner git status --short --untracked-files=no
    die "มีไฟล์ในโปรเจกต์ถูกแก้ไขบนเครื่องนี้ — commit/ยกเลิกก่อน (git checkout -- <ไฟล์>) แล้วรันใหม่"
  fi
  TARGET="${BRANCH:-$(as_owner git branch --show-current)}"
  [ -n "$TARGET" ] || die "ไม่ได้อยู่บน branch ใด — ระบุด้วย --branch NAME"
  say "ดึงโค้ดล่าสุดจาก origin/$TARGET (ในนามผู้ใช้ $OWNER)"
  as_owner git fetch origin
  if [ "$(as_owner git branch --show-current)" != "$TARGET" ]; then
    as_owner git checkout "$TARGET"
  fi
  as_owner git pull --ff-only origin "$TARGET"
fi
AFTER="$(as_owner git rev-parse --short HEAD)"
if [ "$BEFORE" = "$AFTER" ]; then
  echo "    โค้ดไม่เปลี่ยน ($AFTER)"
else
  echo "    $BEFORE -> $AFTER"
  as_owner git log --oneline "$BEFORE..$AFTER" | sed 's/^/      /'
fi

# ---------------------------------------------------------------- 2. สำรองฐานข้อมูล
BACKUP_FILE=""
if [ "$BACKUP" -eq 1 ] && grep -qx db <<< "$(docker compose ps --status running --services 2>/dev/null)"; then
  mkdir -p data/backups
  BACKUP_FILE="data/backups/before-update_$(date +%Y%m%d-%H%M%S).dump"
  say "สำรองฐานข้อมูลก่อนอัปเดต -> $BACKUP_FILE"
  docker compose exec -T db pg_dump -U postgres -Fc assets > "$BACKUP_FILE"
  echo "    $(du -h "$BACKUP_FILE" | cut -f1)"
  # เก็บไฟล์สำรองก่อนอัปเดตไว้ 10 ไฟล์ล่าสุด
  find data/backups -name 'before-update_*.dump' -type f | sort -r | tail -n +11 | while read -r old; do rm -f "$old"; done
elif [ "$BACKUP" -eq 1 ]; then
  warn "ฐานข้อมูลยังไม่ทำงาน ข้ามการสำรอง"
fi

# ---------------------------------------------------------------- 3. build + restart
say "Build และรีสตาร์ท (เฉพาะ container ที่เปลี่ยน)"
docker compose up -d --build

say "รอฐานข้อมูลพร้อม"
for _ in $(seq 1 60); do
  docker compose exec -T db pg_isready -U postgres >/dev/null 2>&1 && break
  sleep 2
done
docker compose exec -T db pg_isready -U postgres >/dev/null 2>&1 || die "ฐานข้อมูลไม่พร้อม: docker compose logs db"

# ---------------------------------------------------------------- 4. migration
say "รัน migration (ทุกไฟล์รันซ้ำได้ ไม่เกิดผลซ้ำ)"
for f in $(find server/migrations -maxdepth 1 -name '*.sql' | sort); do
  printf '    %-55s ' "$(basename "$f")"
  if OUT="$(docker compose exec -T db psql -U postgres -d assets -v ON_ERROR_STOP=1 -q < "$f" 2>&1)"; then
    echo "ok"
  else
    echo "ล้มเหลว"
    echo "$OUT" | tail -n 5 | sed 's/^/      /'
    [ -n "$BACKUP_FILE" ] && warn "กู้คืนข้อมูลก่อนอัปเดตได้จาก $BACKUP_FILE (ดูหัวข้อกู้คืนใน deploy/README.md)"
    die "migration $f ล้มเหลว"
  fi
done

# ---------------------------------------------------------------- 5. เก็บกวาด + สรุป
docker image prune -f >/dev/null 2>&1 || true   # ลบ image เก่าที่ไม่ใช้แล้วหลัง build ใหม่

say "เสร็จแล้ว (โค้ด $AFTER)"
docker compose ps
}

main "$@"
