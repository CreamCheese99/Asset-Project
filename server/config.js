// ค่าตั้งค่าของระบบ อ่านจากไฟล์ server/.env (ดูตัวอย่างที่ server/.env.example)
//
// APP_MODE=local       ทดสอบบนเครื่องตัวเอง: ไม่ต่อ LDAP, port 5000, อนุญาต CORS จาก Vite dev server
// APP_MODE=production  ใช้งานจริง: ล็อกอินผ่าน LDAP, port 443, CORS เฉพาะโดเมน production
//
// ถ้าไม่ได้กำหนด APP_MODE จะถือเป็น production เพื่อให้เครื่องจริงทำงานเหมือนเดิม
const path = require("path");
require("dotenv").config({ path: path.join(__dirname, ".env") });

const APP_MODE = (process.env.APP_MODE || "production").toLowerCase();
const isLocal = APP_MODE === "local";

if (!["local", "production"].includes(APP_MODE)) {
  throw new Error(`APP_MODE ต้องเป็น "local" หรือ "production" (ได้รับ "${APP_MODE}")`);
}

const list = (value) =>
  (value || "")
    .split(",")
    .map((v) => v.trim())
    .filter(Boolean);

const config = {
  APP_MODE,
  isLocal,
  port: Number(process.env.PORT || (isLocal ? 5000 : 443)),

  corsOrigins: list(process.env.CORS_ORIGINS).length
    ? list(process.env.CORS_ORIGINS)
    : isLocal
    ? ["http://localhost:5173", "http://127.0.0.1:5173"]
    : ["http://miso.siet.kmitl.ac.th"],

  db: {
    user: process.env.DB_USER || "postgres",
    host: process.env.DB_HOST || "localhost",
    database: process.env.DB_NAME || "assets",
    password: process.env.DB_PASSWORD || "1234",
    port: Number(process.env.DB_PORT || 5432),
  },

  ldap: {
    host: process.env.LDAP_HOST || "10.252.92.100",
    port: Number(process.env.LDAP_PORT || 389),
    baseDn: process.env.LDAP_BASE_DN || "dc=kmitl,dc=ac,dc=th",
  },

  // โหมด local เท่านั้น: ถ้ากำหนดไว้ ต้องใส่รหัสผ่านนี้ตอนล็อกอิน (ถ้าเว้นว่าง รับรหัสผ่านใดก็ได้)
  localLoginPassword: process.env.LOCAL_LOGIN_PASSWORD || "",
};

module.exports = config;
