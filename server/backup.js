// สำรองข้อมูลจากหน้าเว็บ (แอดมินและเจ้าหน้าที่ประจำคณะ — ตรวจใน POLICIES ของ auth.js)
//
//   POST /api/backup/database  -> assets_<เวลา>.dump        (pg_dump -Fc: ฐานข้อมูลอย่างเดียว)
//   POST /api/backup/full      -> asset-backup_<เวลา>.tar.gz
//                                 ├── db-backup/assets_<เวลา>.dump
//                                 └── uploads/...  (รูปภาพทั้งหมด)
//
// ไฟล์ .tar.gz มีโครงสร้างเดียวกับ deploy/make-data-bundle.sh จึงใช้ติดตั้งเครื่องใหม่ได้ทันที
// (แตกไฟล์ไว้ใน data/ แล้ว docker compose up -> restore อัตโนมัติ)
// ใช้ POST เพื่อให้ auditLog บันทึกว่าใครสำรองข้อมูลเมื่อไร
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const config = require('./config');

const pad = (n) => String(n).padStart(2, '0');
// เวลาตาม TZ ของ server (container ตั้งเป็น Asia/Bangkok)
const timestamp = () => {
  const d = new Date();
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
};

class BackupError extends Error {}

// บันทึกว่าใครสำรองข้อมูลไฟล์ใด (นอกเหนือจาก [audit])
const logBackup = (req, filename, size) =>
  console.log(`[backup] ${new Date().toISOString()} user=${req.user?.id} role=${req.user?.role} ip=${req.ip} ${filename} (${size} bytes)`);

// รันคำสั่งแล้วรอจนจบ (เก็บ stderr ไว้แจ้งใน log)
function run(cmd, args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { ...options, stdio: ['ignore', 'ignore', 'pipe'] });
    let stderr = '';
    child.stderr.on('data', (d) => { stderr += d; });
    child.on('error', (err) => {
      reject(err.code === 'ENOENT'
        ? new BackupError(`ไม่พบโปรแกรม ${cmd} บน server (ต้องติดตั้งก่อนจึงจะสำรองข้อมูลได้)`)
        : err);
    });
    child.on('close', (code) => {
      if (code === 0) return resolve();
      console.error(`[backup] ${cmd} exited ${code}: ${stderr.trim()}`);
      reject(new BackupError(`สำรองข้อมูลไม่สำเร็จ (${cmd} ผิดพลาด)`));
    });
  });
}

const pgDump = (outFile) =>
  run('pg_dump', ['-Fc', '-f', outFile], {
    env: {
      ...process.env,
      PGHOST: config.db.host,
      PGPORT: String(config.db.port),
      PGUSER: config.db.user,
      PGPASSWORD: config.db.password,
      PGDATABASE: config.db.database,
    },
  });

function registerBackupRoutes(app, { uploadDir }) {
  // สำรองได้ครั้งละหนึ่งงาน เพื่อไม่ให้ server/ฐานข้อมูลทำงานหนักซ้อนกัน
  let running = false;

  const withBackup = (handler) => async (req, res) => {
    if (running) {
      return res.status(409).json({ error: 'กำลังสำรองข้อมูลอยู่ กรุณารอสักครู่แล้วลองใหม่' });
    }
    running = true;
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'asset-backup-'));
    const done = () => {
      running = false;
      fs.rm(tmp, { recursive: true, force: true }, () => {});
    };
    try {
      await handler(req, res, tmp, done);
    } catch (err) {
      done();
      if (!(err instanceof BackupError)) console.error('[backup] error:', err);
      if (!res.headersSent) {
        res.status(500).json({ error: err instanceof BackupError ? err.message : 'สำรองข้อมูลไม่สำเร็จ' });
      } else {
        res.destroy(err);
      }
    }
  };

  const sendHeaders = (res, filename, type) => {
    res.set({
      'Content-Type': type,
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Access-Control-Expose-Headers': 'Content-Disposition',
      'Cache-Control': 'no-store',
    });
  };

  app.post('/api/backup/database', withBackup(async (req, res, tmp, done) => {
    const filename = `assets_${timestamp()}.dump`;
    const file = path.join(tmp, filename);
    await pgDump(file);
    sendHeaders(res, filename, 'application/octet-stream');
    res.set('Content-Length', String(fs.statSync(file).size));
    logBackup(req, filename, fs.statSync(file).size);
    const stream = fs.createReadStream(file);
    stream.on('error', (err) => { done(); res.destroy(err); });
    res.on('close', done);
    stream.pipe(res);
  }));

  app.post('/api/backup/full', withBackup(async (req, res, tmp, done) => {
    const ts = timestamp();
    fs.mkdirSync(path.join(tmp, 'db-backup'));
    await pgDump(path.join(tmp, 'db-backup', `assets_${ts}.dump`));

    // สร้าง .tar.gz ลงไฟล์ชั่วคราวก่อน ถ้าผิดพลาดจะตอบ error ได้ (ยังไม่ได้ส่งข้อมูลบางส่วนออกไป)
    const archive = path.join(tmp, `asset-backup_${ts}.tar.gz`);
    await run('tar', [
      '-czf', archive,
      '-C', tmp, 'db-backup',
      '-C', path.dirname(uploadDir), path.basename(uploadDir),
    ]);

    sendHeaders(res, path.basename(archive), 'application/gzip');
    res.set('Content-Length', String(fs.statSync(archive).size));
    logBackup(req, path.basename(archive), fs.statSync(archive).size);
    const stream = fs.createReadStream(archive);
    stream.on('error', (err) => { done(); res.destroy(err); });
    res.on('close', done);
    stream.pipe(res);
  }));
}

module.exports = { registerBackupRoutes };
