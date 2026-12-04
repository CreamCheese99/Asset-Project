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

> ติดตั้งบน VPS (Ubuntu 24.04 LTS) ดูขั้นตอนครบที่ [deploy/README.md](deploy/README.md)

ระบบประกอบด้วย 4 container

| service | หน้าที่ |
|---|---|
| `nginx` | reverse proxy (แทน Apache): `/` → frontend, `/api/` และ `/uploads/` → server |
| `frontend` | React ที่ build แล้ว เสิร์ฟด้วย nginx |
| `server` | Node.js/Express (port 3000 ภายใน) |
| `db` | PostgreSQL 16 (ข้อมูลเก็บใน volume `pgdata`) |

### เตรียมไฟล์

```bash
cp .env.example .env              # ตั้ง DB_PASSWORD, APP_MODE และ JWT_SECRET (openssl rand -hex 32)
mkdir -p data/db-backup data/uploads
cp /path/to/db_backup.dump data/db-backup/    # ไฟล์จาก pg_dump -Fc
cp -r /path/to/uploads/. data/uploads/         # รูปภาพเดิม
```

โฟลเดอร์ `data/` และไฟล์ `.env` ไม่ถูก commit

ครั้งแรกที่ volume ฐานข้อมูลยังว่าง container `db` จะ restore ไฟล์ `.dump` ล่าสุดใน `data/db-backup/` แล้วรันไฟล์ทั้งหมดใน `server/migrations/` ให้อัตโนมัติ

### ทดสอบบนเครื่อง (HTTP)

ตั้ง `APP_MODE=local` ใน `.env` (ไม่ต่อ LDAP ล็อกอินด้วยอีเมลที่มีในตาราง users)

```bash
docker compose up -d --build
```

เปิด http://localhost:8080 (เปลี่ยน port ได้ที่ `HTTP_PORT`) และต่อฐานข้อมูลจากเครื่องได้ที่ `localhost:5433`

### Production (HTTPS)

1. ตั้ง `APP_MODE=production` ใน `.env`
2. วาง `server.crt` และ `server.key` ไว้ที่ `nginx/certs/`
3. หยุด Apache เดิมเพื่อคืน port 80/443: `sudo systemctl disable --now apache2`
4. บนเครื่อง Linux ให้ container server เขียนรูปได้: `sudo chown -R 1000:1000 data/uploads`
5. รัน

```bash
docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d --build
```

### คำสั่งที่ใช้บ่อย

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

รายละเอียดด้านความปลอดภัยดูที่ [SECURITY.md](SECURITY.md)

รัน migration ใหม่กับฐานข้อมูลที่มีอยู่แล้ว:

```bash
docker compose exec -T db psql -U postgres -d assets < server/migrations/<ไฟล์>.sql
```
