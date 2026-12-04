// การยืนยันตัวตน (JWT) และการตรวจสิทธิ์ฝั่ง server
// ทุกคำขอ /api ต้องมี Authorization: Bearer <token> ยกเว้น PUBLIC_PATHS
// ข้อมูลผู้ใช้ (user_id, role_id, department_id) อ่านจาก token ที่ server ลงนามเอง
// ไม่เชื่อค่าที่ส่งมาจาก localStorage/body ของฝั่งหน้าเว็บ
const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const config = require('./config');
const pool = require('./db');

const ROLES = {
  EXECUTIVE: '1',        // ผู้บริหาร
  ADMIN: '2',            // แอดมิน
  FACULTY_STAFF: '3',    // เจ้าหน้าที่ประจำคณะ
  DEPARTMENT_STAFF: '4', // เจ้าหน้าที่ภาควิชา
  TEACHER: '5',          // อาจารย์
};

const ASSET_EDITORS = [ROLES.FACULTY_STAFF, ROLES.DEPARTMENT_STAFF];
const USER_MANAGERS = [ROLES.ADMIN, ROLES.FACULTY_STAFF];
const MASTER_DATA_EDITORS = [ROLES.FACULTY_STAFF];

// production ต้องกำหนด JWT_SECRET เสมอ, local ใช้ค่าสุ่มต่อการเปิด server หนึ่งครั้ง
const JWT_SECRET = process.env.JWT_SECRET || (config.isLocal ? crypto.randomBytes(32).toString('hex') : null);
if (!JWT_SECRET || JWT_SECRET.length < 32) {
  throw new Error('ต้องกำหนด JWT_SECRET (อย่างน้อย 32 ตัวอักษร) สำหรับ APP_MODE=production');
}
const TOKEN_TTL = process.env.JWT_TTL || '8h';

const signToken = (user) =>
  jwt.sign(
    {
      sub: String(user.user_id),
      role: String(user.role_id),
      dept: user.department_id != null ? String(user.department_id) : null,
      name: user.user_name,
    },
    JWT_SECRET,
    { expiresIn: TOKEN_TTL, algorithm: 'HS256' }
  );

const PUBLIC_PATHS = new Set(['/login', '/app-mode']);

// mount ที่ app.use('/api', authenticate)
// ตรวจลายเซ็น token แล้วอ่านบทบาท/ภาควิชาปัจจุบันจากฐานข้อมูลทุกครั้ง
// -> ผู้ใช้ที่ถูกลบหรือถูกเปลี่ยนบทบาทจะมีผลทันที ไม่ต้องรอ token หมดอายุ
async function authenticate(req, res, next) {
  if (PUBLIC_PATHS.has(req.path)) return next();

  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'กรุณาเข้าสู่ระบบ' });

  let payload;
  try {
    payload = jwt.verify(token, JWT_SECRET, { algorithms: ['HS256'] });
  } catch (err) {
    return res.status(401).json({ error: 'เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่' });
  }

  try {
    const r = await pool.query(
      'SELECT user_id, user_name, role_id, department_id FROM users WHERE user_id = $1',
      [payload.sub]
    );
    if (r.rowCount === 0) {
      return res.status(401).json({ error: 'บัญชีนี้ไม่มีสิทธิ์เข้าใช้งานแล้ว' });
    }
    const u = r.rows[0];
    req.user = {
      id: String(u.user_id),
      role: u.role_id != null ? String(u.role_id) : null,
      dept: u.department_id != null ? String(u.department_id) : null,
      name: u.user_name,
    };
    next();
  } catch (err) {
    console.error('authenticate error:', err);
    res.status(500).json({ error: 'เกิดข้อผิดพลาดในระบบ' });
  }
}

// นโยบายสิทธิ์ตามเส้นทาง (ตรวจหลัง authenticate) — [methods, pattern, roles]
const WRITE = ['POST', 'PUT', 'PATCH', 'DELETE'];
const POLICIES = [
  [WRITE, /^\/mainasset-add$/, ASSET_EDITORS],
  [WRITE, /^\/mainasset\//, ASSET_EDITORS],
  [WRITE, /^\/update-image$/, ASSET_EDITORS],
  [WRITE, /^\/subasset/, ASSET_EDITORS],
  [WRITE, /^\/department/, MASTER_DATA_EDITORS],
  [WRITE, /^\/asset_type/, MASTER_DATA_EDITORS],
  [['GET', ...WRITE], /^\/users/, USER_MANAGERS],
  [['GET', ...WRITE], /^\/backup/, USER_MANAGERS], // สำรองข้อมูล: แอดมินและเจ้าหน้าที่ประจำคณะ
];

function authorize(req, res, next) {
  const rule = POLICIES.find(([methods, pattern]) => methods.includes(req.method) && pattern.test(req.path));
  if (rule && !rule[2].includes(req.user?.role)) {
    return res.status(403).json({ error: 'คุณไม่มีสิทธิ์ทำรายการนี้' });
  }
  next();
}

// เจ้าหน้าที่ภาควิชาและอาจารย์เข้าถึงได้เฉพาะภาควิชาตนเอง (อาจารย์ดูได้อย่างเดียว: ไม่อยู่ใน ASSET_EDITORS)
const DEPARTMENT_SCOPED_ROLES = [ROLES.DEPARTMENT_STAFF, ROLES.TEACHER];
// ผู้ใช้กลุ่มนี้ที่ไม่มีภาควิชา -> ใช้ค่าที่ไม่ตรงกับภาควิชาใดเลย (ไม่เห็นข้อมูล) แทนที่จะเห็นทั้งหมด
const NO_DEPARTMENT = '-1';
// คืน department_id ที่ต้องจำกัด (หรือ null = ไม่จำกัด)
const scopedDepartment = (user) =>
  user && DEPARTMENT_SCOPED_ROLES.includes(user.role) ? (user.dept ?? NO_DEPARTMENT) : null;

const canAccessDepartment = (user, departmentId) => {
  const scope = scopedDepartment(user);
  return scope === null || String(scope) === String(departmentId);
};

// บันทึกการเปลี่ยนแปลงข้อมูล (ใคร ทำอะไร เมื่อไร ผลลัพธ์) ลง stdout -> docker logs
function auditLog(req, res, next) {
  if (!WRITE.includes(req.method)) return next();
  const started = Date.now();
  // บันทึกครั้งเดียว: ปกติเกิด 'finish' แต่คำตอบขนาดใหญ่ผ่าน proxy (เช่นไฟล์สำรองข้อมูล)
  // บางครั้งการเชื่อมต่อปิดก่อน 'finish' จึงใช้ 'close' สำรองไว้ด้วย
  let logged = false;
  const log = () => {
    if (logged) return;
    logged = true;
    const who = req.user ? `user=${req.user.id} role=${req.user.role}` : 'user=-';
    const note = res.writableFinished ? '' : ' [closed]';
    console.log(
      `[audit] ${new Date().toISOString()} ${who} ip=${req.ip} ${req.method} ${req.originalUrl} -> ${res.statusCode}${note} (${Date.now() - started}ms)`
    );
  };
  res.on('finish', log);
  res.on('close', log);
  next();
}

module.exports = {
  ROLES,
  ASSET_EDITORS,
  USER_MANAGERS,
  signToken,
  authenticate,
  authorize,
  auditLog,
  scopedDepartment,
  canAccessDepartment,
};
