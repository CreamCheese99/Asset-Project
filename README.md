# Asset Management System

Web-based asset management system developed for internal use by the Faculty of Industrial Education and Technology. The system helps asset officers and authorized staff manage, track, and maintain faculty assets efficiently.

## Features
- Asset management (Create, Read, Update, Delete)
- Role-based access control (RBAC)
- Secure authentication and authorization
- RESTful API for frontend-backend communication
- User-friendly interface for asset tracking and management

## Tech Stack

**Frontend:**
- React.js
- HTML
- CSS
- Tailwind CSS

**Backend:**
- Node.js
- Express.js

**Database:**
- PostgreSQL

## System Architecture
Frontend (React) communicates with Backend (Node.js/Express) via RESTful APIs, and the backend manages data stored in PostgreSQL.


## Project Status
Developed for internal use by the Faculty of Industrial Education and Technology.


## การรันด้วย Docker Compose

ระบบประกอบด้วย 4 container

| service | หน้าที่ |
|---|---|
| `nginx` | reverse proxy (แทน Apache): `/` → frontend, `/api/` และ `/uploads/` → server |
| `frontend` | React ที่ build แล้ว เสิร์ฟด้วย nginx |
| `server` | Node.js/Express (port 3000 ภายใน) |
| `db` | PostgreSQL 16 (ข้อมูลเก็บใน volume `pgdata`) |

ข้อมูล (ฐานข้อมูลและรูปภาพ) อยู่ในโฟลเดอร์ `data/` และรหัสผ่านอยู่ใน `.env` — ทั้งสองอย่าง **ไม่อยู่ใน git**
ต้องคัดลอกไปเครื่องปลายทางเอง (ขั้นตอนที่ 1–2 ด้านล่าง)

ครั้งแรกที่ฐานข้อมูลยังว่าง container `db` จะ restore ไฟล์ `.dump` ล่าสุดใน `data/db-backup/`
แล้วรันไฟล์ทั้งหมดใน `server/migrations/` ให้อัตโนมัติ (รันซ้ำกับฐานข้อมูลที่ปรับปรุงแล้วได้ ไม่เกิดผลซ้ำ)

## ติดตั้งบน VPS (Ubuntu 24.04 LTS) เริ่มจากโฟลเดอร์ว่าง

### 1. สำรองข้อมูลจากเครื่องเดิม (เครื่องที่รันระบบอยู่ เช่น เครื่อง local)

รันในโฟลเดอร์โปรเจกต์ของเครื่องเดิม ขณะที่ระบบ Docker กำลังทำงาน (`docker compose ps` ต้องเห็น `db` เป็น Up)

```bash
mkdir -p data/deploy
docker compose exec -T db pg_dump -U postgres -Fc assets > data/deploy/assets_$(date +%F).dump
bash deploy/make-data-bundle.sh data/deploy/assets_$(date +%F).dump
```

ได้ไฟล์ `data/deploy/asset-data-bundle.tar.gz` (ฐานข้อมูล + รูปภาพทั้งหมดใน `data/uploads/`)

> ถ้าเครื่องเดิมยังไม่ได้รันด้วย Docker แต่มีไฟล์ backup อยู่แล้ว (เช่น `db_backup.dump` จาก `pg_dump -Fc`)
> ให้วางไว้ที่ `data/db-backup/` และรูปภาพไว้ที่ `data/uploads/` แล้วรัน `bash deploy/make-data-bundle.sh data/db-backup/db_backup.dump`

### 2. ส่งไฟล์ข้อมูลไป VPS

```bash
scp data/deploy/asset-data-bundle.tar.gz <user>@<ip-vps>:~/
```

ไฟล์นี้มีข้อมูลส่วนบุคคล (อีเมลผู้ใช้) ส่งผ่าน `scp` เท่านั้น และลบทิ้งเมื่อติดตั้งเสร็จ

### 3. ดาวน์โหลดโปรเจกต์บน VPS

SSH เข้า VPS แล้วรันในโฟลเดอร์ home (โฟลเดอร์ว่างก็ได้)

```bash
sudo apt-get update && sudo apt-get install -y git
git clone https://github.com/surachai-p/Asset-Project.git
cd Asset-Project
ls -la
```

ต้องเห็น `.env.example`, `docker-compose.yml`, `deploy/`, `client/`, `server/`
(ไฟล์ที่ขึ้นต้นด้วยจุดจะไม่แสดงถ้าใช้ `ls` เฉย ๆ)

### 4. ติดตั้งและเปิดระบบ

สคริปต์ติดตั้ง Docker, เปิด firewall, สร้าง `.env` พร้อมรหัสผ่านสุ่ม, แตกไฟล์ข้อมูล และเปิดระบบให้ครบ
**ไม่ต้อง** `cp .env.example .env` เอง

```bash
sudo bash deploy/install-ubuntu.sh --bundle ~/asset-data-bundle.tar.gz --http-only
```

เปิด `http://<ip-vps>` เพื่อตรวจว่าใช้งานได้ แล้วค่อยเปิด HTTPS (รันซ้ำได้ ไม่เขียนทับข้อมูล)

```bash
sudo bash deploy/install-ubuntu.sh --letsencrypt <โดเมน> --email <อีเมลผู้ดูแล>
```

หรือถ้ามีใบรับรองเดิม วาง `server.crt` และ `server.key` ไว้ที่ `nginx/certs/` แล้วรัน `sudo bash deploy/install-ubuntu.sh`

ตรวจผล

```bash
sudo docker compose ps
sudo docker compose logs db | grep '>>'
```

`db`, `server`, `frontend`, `nginx` ต้องเป็น `Up` และ log ต้องมี `>> restore /backup/assets_....dump`

> **LDAP:** โหมด production ล็อกอินผ่าน LDAP ของสถาบันที่ `10.252.92.100:389` (IP ภายใน)
> VPS ต้องเข้าถึงได้ ตรวจด้วย `nc -zv 10.252.92.100 389` ไม่เช่นนั้นจะล็อกอินไม่ได้

### 5. อัปเดตเมื่อมีโค้ดใหม่

push ขึ้น GitHub แล้ว ที่ VPS รันคำสั่งเดียว (ดึงโค้ด, สำรองฐานข้อมูล, build ใหม่, รัน migration)

```bash
cd ~/Asset-Project && sudo bash deploy/update.sh
```

รายละเอียดเพิ่มเติม (สำรองข้อมูลอัตโนมัติ, อัปเดตเวอร์ชัน, กู้คืน) ดูที่ [deploy/README.md](deploy/README.md)

## รันทดสอบบนเครื่องตัวเอง (macOS / Linux, HTTP)

```bash
git clone https://github.com/surachai-p/Asset-Project.git
cd Asset-Project
cp .env.example .env
```

แก้ `.env`:

- `APP_MODE=local` (ไม่ต่อ LDAP ล็อกอินด้วยอีเมลที่มีในตาราง users)
- ใส่ `#` หน้าบรรทัด `COMPOSE_FILE=...` (ใช้ HTTP ไม่ต้องมีใบรับรอง)
- `DB_PASSWORD=` และ `JWT_SECRET=` ใส่ค่าสุ่ม เช่นจาก `openssl rand -hex 32`

วางไฟล์ข้อมูล แล้วเปิดระบบ

```bash
mkdir -p data/db-backup data/uploads
cp /path/to/backup.dump data/db-backup/
cp -r /path/to/uploads/. data/uploads/
docker compose up -d --build
```

เปิด http://localhost:8080 (เปลี่ยน port ได้ที่ `HTTP_PORT`) และต่อฐานข้อมูลจากเครื่องได้ที่ `localhost:5433`

## คำสั่งที่ใช้บ่อย

```bash
docker compose logs -f server                   # ดู log
docker compose exec db psql -U postgres assets  # เข้าฐานข้อมูล
docker compose exec db pg_dump -U postgres -Fc assets > data/db-backup/backup_$(date +%F).dump   # สำรองข้อมูล
docker compose down -v                          # ลบทั้งหมดรวมฐานข้อมูล แล้ว restore ใหม่ตอน up ครั้งถัดไป
```

migration ใน `server/migrations/` (ฐานข้อมูล production เดิมต้องรันทุกไฟล์ตามลำดับชื่อ):

| ไฟล์ | เรื่อง |
|---|---|
| `2026-12-04_asset_updates.sql` | คอลัมน์จำนวน/รหัสพัสดุย่อย, ใช้งาน→ปกติ, ลบ EXAMPLE-3/4 |
| `2026-12-04b_users_email_unique.sql` | อีเมลผู้ใช้ตัวพิมพ์เล็กและห้ามซ้ำ |
| `2026-12-04c_department_on_delete_restrict.sql` | ห้ามลบภาควิชาที่ยังมีข้อมูลผูกอยู่ |
| `2026-12-04d_fix_sequences.sql` | แก้ sequence ที่ต่ำกว่ารหัสที่มีอยู่ (เพิ่มภาควิชา/หลักสูตร/ประเภทสินทรัพย์แล้ว error) |
| `2026-12-04e_merge_asset_sets.sql` | รวมชุดครุภัณฑ์ที่เคยบันทึกพัสดุย่อยเป็นพัสดุหลักแยกแถว ให้เป็นพัสดุหลัก + พัสดุย่อย (ตรวจรายการใน `2026-12-04e_merge_asset_sets.md` ก่อนรัน) |
| `2026-12-04f_subasset_images.sql` | รูปภาพพัสดุย่อย 2 รูป (`subasset.image1`, `image2`) |
| `2026-12-04g_condition_unify.sql` | พัสดุย่อย "ใช้งาน" → "ปกติ", ช่องการใช้งานของพัสดุหลักเท่ากับสภาพการใช้งานครุภัณฑ์ |

รายละเอียดด้านความปลอดภัยดูที่ [SECURITY.md](SECURITY.md)

รัน migration กับฐานข้อมูลที่มีอยู่แล้วทีละไฟล์ (`deploy/update.sh` รันให้ครบทุกไฟล์อยู่แล้ว):

```bash
docker compose exec -T db psql -U postgres -d assets < server/migrations/<ไฟล์>.sql
```
