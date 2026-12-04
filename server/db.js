const { Pool, types } = require("pg");
const config = require("./config");

// คอลัมน์ชนิด date (OID 1082) ส่งเป็นข้อความ 'YYYY-MM-DD' ตรง ๆ
// เดิม pg แปลงเป็น Date เวลาเที่ยงคืนตาม timezone ของ server แล้วส่งออกเป็น
// '2024-08-29T17:00:00.000Z' เมื่อหน้าเว็บส่งค่านี้กลับมาบันทึก วันที่จะถอยไป 1 วันทุกครั้ง
types.setTypeParser(1082, (value) => value);

// ตั้งค่าการเชื่อมต่อ PostgreSQL (กำหนดใน server/.env)
const pool = new Pool(config.db);

pool.connect()
  .then((client) => {
    console.log(`Connected to PostgreSQL (${config.db.host}:${config.db.port}/${config.db.database})`);
    client.release();
  })
  .catch(err => console.error('PostgreSQL connection error:', err.message));

module.exports = pool;
