FROM node:20-alpine

WORKDIR /app

# สำรองข้อมูลจากหน้าเว็บ: pg_dump (ต้องไม่เก่ากว่า PostgreSQL ของ db) และ GNU tar (รองรับ -C หลายโฟลเดอร์)
RUN apk add --no-cache postgresql16-client tar

# ใช้เฉพาะ dependency ที่ต้องใช้ตอนรัน (pg, express, multer, ldapjs ฯลฯ ไม่มี native module)
# --ignore-scripts เพื่อข้ามการ compile bcrypt/sqlite3 ที่อยู่ใน package.json แต่ไม่ได้ใช้งาน
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts && npm cache clean --force

COPY *.js ./
COPY migrations ./migrations

RUN mkdir -p uploads && chown -R node:node /app
USER node

ENV NODE_ENV=production \
    PORT=3000
EXPOSE 3000

CMD ["node", "server.js"]
