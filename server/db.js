const { Pool } = require("pg");
const config = require("./config");

// ตั้งค่าการเชื่อมต่อ PostgreSQL (กำหนดใน server/.env)
const pool = new Pool(config.db);

pool.connect()
  .then((client) => {
    console.log(`Connected to PostgreSQL (${config.db.host}:${config.db.port}/${config.db.database})`);
    client.release();
  })
  .catch(err => console.error('PostgreSQL connection error:', err.message));

module.exports = pool;
