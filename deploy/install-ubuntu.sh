#!/usr/bin/env bash
# ติดตั้งระบบจัดการครุภัณฑ์บน Ubuntu 24.04 LTS ด้วย Docker Compose
#
# รันจากโฟลเดอร์โปรเจกต์ (ที่ git clone มา) ด้วยสิทธิ์ root:
#   sudo bash deploy/install-ubuntu.sh --bundle /path/asset-data-bundle.tar.gz [ตัวเลือก]
#
# ตัวเลือก
#   --bundle FILE          ไฟล์ข้อมูล (ฐานข้อมูล + รูปภาพ) จาก deploy/make-data-bundle.sh
#   --letsencrypt DOMAIN   ขอใบรับรอง HTTPS ฟรีจาก Let's Encrypt (โดเมนต้องชี้มาที่ VPS นี้แล้ว)
#   --email EMAIL          อีเมลสำหรับ Let's Encrypt (ใช้คู่กับ --letsencrypt)
#   --http-only            ไม่ใช้ HTTPS (เปิดที่ port 80)
#   --no-firewall          ไม่ตั้งค่า ufw
#
# รันซ้ำได้: ไม่เขียนทับ .env และฐานข้อมูลที่มีอยู่แล้ว
set -euo pipefail

BUNDLE="" ; LE_DOMAIN="" ; LE_EMAIL="" ; HTTP_ONLY=0 ; FIREWALL=1
while [ $# -gt 0 ]; do
  case "$1" in
    --bundle) BUNDLE="$2"; shift 2 ;;
    --letsencrypt) LE_DOMAIN="$2"; shift 2 ;;
    --email) LE_EMAIL="$2"; shift 2 ;;
    --http-only) HTTP_ONLY=1; shift ;;
    --no-firewall) FIREWALL=0; shift ;;
    -h|--help) sed -n '2,16p' "$0"; exit 0 ;;
    *) echo "ไม่รู้จักตัวเลือก: $1" >&2; exit 1 ;;
  esac
done

say()  { printf '\n\033[1;32m==> %s\033[0m\n' "$*"; }
warn() { printf '\033[1;33m[!] %s\033[0m\n' "$*"; }
die()  { printf '\033[1;31m[x] %s\033[0m\n' "$*" >&2; exit 1; }

[ "$(id -u)" -eq 0 ] || die "ต้องรันด้วย sudo"
cd "$(dirname "$0")/.."
PROJECT_DIR="$(pwd)"
[ -f docker-compose.yml ] || die "ไม่พบ docker-compose.yml — ให้รันสคริปต์จากโฟลเดอร์โปรเจกต์"
. /etc/os-release
[ "${ID:-}" = "ubuntu" ] || die "สคริปต์นี้สำหรับ Ubuntu"
[ "${VERSION_ID:-}" = "24.04" ] || warn "ทดสอบกับ Ubuntu 24.04 (เครื่องนี้ ${VERSION_ID:-ไม่ทราบ})"
if [ -n "$LE_DOMAIN" ] && [ -z "$LE_EMAIL" ]; then die "--letsencrypt ต้องใช้คู่กับ --email"; fi

# ---------------------------------------------------------------- Docker
if ! command -v docker >/dev/null 2>&1 || ! docker compose version >/dev/null 2>&1; then
  say "ติดตั้ง Docker Engine (จาก repository ทางการของ Docker)"
  apt-get update -y
  apt-get install -y ca-certificates curl gnupg openssl
  install -m 0755 -d /etc/apt/keyrings
  curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
  chmod a+r /etc/apt/keyrings/docker.asc
  echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu ${VERSION_CODENAME} stable" \
    > /etc/apt/sources.list.d/docker.list
  apt-get update -y
  apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
  systemctl enable --now docker
else
  say "มี Docker แล้ว: $(docker --version)"
fi
command -v openssl >/dev/null 2>&1 || apt-get install -y openssl

# ---------------------------------------------------------------- Firewall
if [ "$FIREWALL" -eq 1 ]; then
  say "ตั้งค่า firewall (ufw): อนุญาต SSH, 80, 443"
  apt-get install -y ufw >/dev/null
  ufw allow OpenSSH >/dev/null
  ufw allow 80/tcp >/dev/null
  ufw allow 443/tcp >/dev/null
  ufw --force enable >/dev/null
  ufw status | sed 's/^/    /'
fi

# ---------------------------------------------------------------- .env
set_env() { # key value : แทนค่าที่มีอยู่ หรือเพิ่มบรรทัดใหม่
  if grep -qE "^#?\s*$1=" .env; then sed -i -E "s|^#?\s*$1=.*|$1=$2|" .env; else echo "$1=$2" >> .env; fi
}
if [ ! -f .env ]; then
  say "สร้างไฟล์ .env พร้อมรหัสผ่านสุ่ม"
  cp .env.example .env
  set_env APP_MODE production
  set_env DB_PASSWORD "$(openssl rand -hex 16)"
  set_env JWT_SECRET "$(openssl rand -hex 32)"
  chmod 600 .env
else
  say "ใช้ไฟล์ .env ที่มีอยู่แล้ว (ไม่เขียนทับ)"
  grep -qE '^JWT_SECRET=.{32,}' .env || set_env JWT_SECRET "$(openssl rand -hex 32)"
fi

# ---------------------------------------------------------------- ข้อมูล
mkdir -p data/db-backup data/uploads
if [ -n "$BUNDLE" ]; then
  [ -f "$BUNDLE" ] || die "ไม่พบไฟล์ $BUNDLE"
  say "แตกไฟล์ข้อมูล $BUNDLE"
  tar -xzf "$BUNDLE" -C data
fi
ls data/db-backup/*.dump >/dev/null 2>&1 || warn "ไม่พบไฟล์ .dump ใน data/db-backup — ฐานข้อมูลจะว่าง"
chown -R 1000:1000 data/uploads   # container server รันด้วย uid 1000
echo "    ฐานข้อมูล: $(ls data/db-backup/*.dump 2>/dev/null | tail -n1 || echo '-')"
echo "    รูปภาพ:    $(find data/uploads -type f | wc -l) ไฟล์"

# ---------------------------------------------------------------- HTTPS
mkdir -p nginx/certs
if [ -n "$LE_DOMAIN" ] && [ ! -f "/etc/letsencrypt/live/$LE_DOMAIN/fullchain.pem" ]; then
  say "ขอใบรับรอง Let's Encrypt สำหรับ $LE_DOMAIN"
  apt-get install -y certbot >/dev/null
  docker compose stop nginx >/dev/null 2>&1 || true   # certbot ใช้ port 80 ชั่วคราว
  certbot certonly --standalone -n --agree-tos -m "$LE_EMAIL" -d "$LE_DOMAIN" \
    --pre-hook "cd $PROJECT_DIR && docker compose stop nginx" \
    --post-hook "cd $PROJECT_DIR && docker compose start nginx"
fi
if [ -n "$LE_DOMAIN" ]; then
  # ต่ออายุอัตโนมัติ (certbot.timer) แล้วคัดลอกใบรับรองใหม่ให้ nginx
  HOOK=/etc/letsencrypt/renewal-hooks/deploy/asset-project.sh
  cat > "$HOOK" <<HOOKEOF
#!/bin/sh
cp /etc/letsencrypt/live/$LE_DOMAIN/fullchain.pem $PROJECT_DIR/nginx/certs/server.crt
cp /etc/letsencrypt/live/$LE_DOMAIN/privkey.pem   $PROJECT_DIR/nginx/certs/server.key
chmod 600 $PROJECT_DIR/nginx/certs/server.key
HOOKEOF
  chmod +x "$HOOK"
  "$HOOK"
fi

if [ "$HTTP_ONLY" -eq 1 ]; then
  say "โหมด HTTP อย่างเดียว (port 80)"
  sed -i -E 's|^COMPOSE_FILE=|# COMPOSE_FILE=|' .env
  set_env HTTP_PORT 80
elif [ -f nginx/certs/server.crt ] && [ -f nginx/certs/server.key ]; then
  say "ใช้ HTTPS ด้วยใบรับรองใน nginx/certs"
  set_env COMPOSE_FILE docker-compose.yml:docker-compose.prod.yml
else
  warn "ยังไม่มี nginx/certs/server.crt และ server.key -> เปิดแบบ HTTP ที่ port 80 ไปก่อน"
  warn "วางใบรับรองแล้วรันสคริปต์นี้ซ้ำ หรือใช้ --letsencrypt DOMAIN --email EMAIL"
  sed -i -E 's|^COMPOSE_FILE=|# COMPOSE_FILE=|' .env
  set_env HTTP_PORT 80
fi

# ---------------------------------------------------------------- Start
say "Build และเปิดระบบ (ครั้งแรกใช้เวลาหลายนาที)"
docker compose up -d --build

say "รอฐานข้อมูลและ server พร้อม"
for _ in $(seq 1 60); do
  if docker compose exec -T db pg_isready -U postgres >/dev/null 2>&1 \
     && grep -q "Connected to PostgreSQL" <<< "$(docker compose logs server 2>/dev/null)"; then break; fi
  sleep 2
done
docker compose ps
echo
docker compose logs db 2>/dev/null | grep -E '>> (restore|migration|ไม่พบ|ยังไม่มี)' | sed 's/^/    /' || true
COUNT=$(docker compose exec -T db psql -U postgres -d assets -tA -c 'select count(*) from mainasset' 2>/dev/null || echo '?')
echo "    ครุภัณฑ์ในฐานข้อมูล: $COUNT รายการ"

say "เสร็จแล้ว"
if grep -qE '^COMPOSE_FILE=.*prod' .env; then
  echo "    เปิดใช้งาน: https://${LE_DOMAIN:-<โดเมนของ VPS>}"
else
  echo "    เปิดใช้งาน: http://<IP หรือโดเมนของ VPS>"
fi
echo "    ดู log:     docker compose logs -f server"
