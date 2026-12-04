# ติดตั้งบน VPS (Ubuntu 24.04 LTS)

ระบบทั้งหมดรันด้วย Docker Compose: `nginx` (HTTPS/reverse proxy) + `frontend` + `server` + `db` (PostgreSQL 16)

## สิ่งที่ต้องมี

- VPS Ubuntu 24.04 LTS (แนะนำ 2 vCPU, RAM 2 GB, ดิสก์ 20 GB ขึ้นไป) และสิทธิ์ `sudo` ผ่าน SSH
- โดเมนที่ชี้ (DNS A record) มาที่ IP ของ VPS — ถ้าต้องการ HTTPS
- ไฟล์ข้อมูล `asset-data-bundle.tar.gz` (ฐานข้อมูลที่ปรับปรุงแล้ว + รูปภาพ) — **มีข้อมูลส่วนบุคคล (อีเมลผู้ใช้) ห้าม commit ขึ้น git**

> **LDAP:** โหมด production ล็อกอินผ่าน LDAP ของสถาบันที่ `10.252.92.100:389` ซึ่งเป็น IP ภายในเครือข่าย
> VPS ต้องเข้าถึง IP นี้ได้ (อยู่ในเครือข่ายสถาบัน หรือมี VPN) ไม่เช่นนั้นจะล็อกอินไม่ได้
> ตรวจจาก VPS ด้วย `nc -zv 10.252.92.100 389`

## 1. สำรองข้อมูลจากเครื่องเดิม (เครื่องที่รันระบบอยู่)

รันในโฟลเดอร์โปรเจกต์ของเครื่องเดิม ขณะที่ระบบ Docker ทำงานอยู่ — ได้ข้อมูลล่าสุดรวมทุกการแก้ไข

```bash
mkdir -p data/deploy
docker compose exec -T db pg_dump -U postgres -Fc assets > data/deploy/assets_$(date +%F).dump
bash deploy/make-data-bundle.sh data/deploy/assets_$(date +%F).dump
```

ได้ไฟล์ `data/deploy/asset-data-bundle.tar.gz` ประกอบด้วย

- `db-backup/assets_<วันที่>.dump` — ฐานข้อมูลทั้งหมด
- `uploads/` — รูปภาพครุภัณฑ์และพัสดุย่อยทั้งหมด

> ไม่มีระบบ Docker บนเครื่องเดิม แต่มีไฟล์ backup (จาก `pg_dump -Fc`) อยู่แล้ว:
> วางไฟล์ไว้ที่ `data/db-backup/` รูปภาพไว้ที่ `data/uploads/` แล้วรัน
> `bash deploy/make-data-bundle.sh data/db-backup/<ไฟล์>.dump`
> (migration ทั้งหมดใน `server/migrations/` จะรันให้อัตโนมัติตอนเปิดระบบครั้งแรก)

ส่งขึ้น VPS:

```bash
scp data/deploy/asset-data-bundle.tar.gz <user>@<vps>:~/
```

## 2. ติดตั้ง (บน VPS)

เริ่มจากโฟลเดอร์ home ว่าง ๆ ได้ — ต้องดาวน์โหลดทั้งโปรเจกต์ ไม่ใช่แค่ README

```bash
sudo apt-get update && sudo apt-get install -y git
git clone https://github.com/surachai-p/Asset-Project.git
cd Asset-Project
ls -la
```

ต้องเห็น `.env.example`, `docker-compose.yml`, `deploy/` (ไฟล์ขึ้นต้นด้วยจุดจะแสดงเมื่อใช้ `ls -la`)
ไม่ต้องสร้าง `.env` เอง สคริปต์สร้างให้พร้อมรหัสผ่านสุ่ม

เลือกแบบใดแบบหนึ่ง

**HTTPS ด้วย Let's Encrypt (ฟรี, ต่ออายุอัตโนมัติ)** — โดเมนต้องชี้มาที่ VPS แล้ว

```bash
sudo bash deploy/install-ubuntu.sh --bundle ~/asset-data-bundle.tar.gz --letsencrypt asset.example.ac.th --email admin@example.ac.th
```

**HTTPS ด้วยใบรับรองเดิม** (เช่น `server.crt` / `server.key` จากเครื่อง Apache เดิม) — วางไฟล์ไว้ที่ `nginx/certs/` ก่อน แล้ว

```bash
sudo bash deploy/install-ubuntu.sh --bundle ~/asset-data-bundle.tar.gz
```

**HTTP อย่างเดียว** (ทดสอบ / ยังไม่มีโดเมน)

```bash
sudo bash deploy/install-ubuntu.sh --bundle ~/asset-data-bundle.tar.gz --http-only
```

สคริปต์จะ

1. ติดตั้ง Docker Engine + Compose plugin จาก repository ทางการของ Docker
2. เปิด firewall (ufw) ให้ SSH, 80, 443
3. สร้าง `.env` พร้อม `DB_PASSWORD` และ `JWT_SECRET` แบบสุ่ม (`APP_MODE=production`)
4. แตกไฟล์ข้อมูลไปที่ `data/` และตั้งสิทธิ์โฟลเดอร์รูปภาพ
5. (ถ้าเลือก) ขอใบรับรอง Let's Encrypt และตั้ง hook ต่ออายุ
6. build และเปิดระบบ — ครั้งแรกฐานข้อมูลจะ restore จากไฟล์ `.dump` และรัน migration อัตโนมัติ

ตรวจผล: `docker compose ps` ทุก service ต้องเป็น `Up` และ log ฐานข้อมูลต้องมี `>> restore ...`

## 3. หลังติดตั้ง

- ผู้ใช้ทุกคนต้องมีอีเมลอยู่ในตาราง `users` จึงจะล็อกอินได้ (ข้อมูลเดิมมี 3 บัญชี)
- เพิ่ม/แก้บทบาทผู้ใช้ที่เมนู **จัดการสิทธิ์** ด้วยบัญชีแอดมิน (role 2)
- ไฟล์ `.env` เก็บรหัสผ่านฐานข้อมูลและ `JWT_SECRET` — สำรองไว้ในที่ปลอดภัย (`chmod 600` แล้ว)
- ลบ `~/asset-data-bundle.tar.gz` เมื่อติดตั้งเสร็จ

## อัปเดตเป็นเวอร์ชันใหม่

image ของระบบ build บน VPS จากโค้ด — push ขึ้น GitHub แล้ว ให้ดึงโค้ดและ build ใหม่บน VPS ด้วยคำสั่งเดียว

```bash
cd ~/Asset-Project
sudo bash deploy/update.sh
```

สคริปต์จะ

1. ดึงโค้ดล่าสุดของ branch ปัจจุบัน (รัน git ในนามเจ้าของโฟลเดอร์ ไม่ใช่ root) — หยุดถ้ามีไฟล์ถูกแก้บนเครื่องนี้
2. สำรองฐานข้อมูลไว้ที่ `data/backups/before-update_<เวลา>.dump` (เก็บ 10 ไฟล์ล่าสุด)
3. build และรีสตาร์ทเฉพาะ container ที่เปลี่ยน — ข้อมูลในฐานข้อมูล, `data/` และ `.env` ไม่ถูกแตะ
4. รัน migration ทุกไฟล์ใน `server/migrations/` (รันซ้ำได้ ไม่เกิดผลซ้ำ)

สลับไป branch อื่นแล้วอัปเดต: `sudo bash deploy/update.sh --branch main`

## งานดูแลระบบ

| งาน | คำสั่ง (ในโฟลเดอร์โปรเจกต์) |
|---|---|
| ดูสถานะ | `docker compose ps` |
| ดู log / audit log | `docker compose logs -f server` |
| สำรองฐานข้อมูล | `docker compose exec -T db pg_dump -U postgres -Fc assets > ~/assets_$(date +%F).dump` |
| สำรองรูปภาพ | `tar -czf ~/uploads_$(date +%F).tar.gz -C data uploads` |
| อัปเดตเวอร์ชันใหม่ | `sudo bash deploy/update.sh` (ดูหัวข้อด้านบน) |
| รัน migration กับฐานข้อมูลที่มีอยู่ | `docker compose exec -T db psql -U postgres -d assets -v ON_ERROR_STOP=1 < server/migrations/<ไฟล์>.sql` |
| หยุด / เริ่มระบบ | `docker compose stop` / `docker compose start` |

สำรองอัตโนมัติทุกคืน (เก็บ 14 วัน) — เพิ่มใน `sudo crontab -e`:

```cron
0 2 * * * cd /home/<user>/Asset-Project && docker compose exec -T db pg_dump -U postgres -Fc assets > /var/backups/assets_$(date +\%F).dump && find /var/backups -name 'assets_*.dump' -mtime +14 -delete
```

### กู้คืนจากไฟล์สำรอง

```bash
docker compose stop server
docker compose exec -T db dropdb -U postgres assets
docker compose exec -T db createdb -U postgres assets
docker compose exec -T db pg_restore -U postgres -d assets --no-owner < ~/assets_YYYY-MM-DD.dump
docker compose start server
```

> `docker compose down -v` ลบฐานข้อมูลทั้งหมด (volume `pgdata`) แล้วครั้งถัดไปจะ restore จากไฟล์ใน `data/db-backup/` ใหม่
> ใช้เฉพาะเมื่อต้องการเริ่มต้นใหม่จริง ๆ
