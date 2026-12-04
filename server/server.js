const express = require("express");
const cors = require("cors");
const bodyParser = require("body-parser");
const multer = require("multer");  // นำเข้า multer
const pool = require("./db");
const app = express();
const LdapAuth = require('./LdapAuth');
const config = require('./config');
const crypto = require('crypto');
const {
  ROLES,
  signToken,
  authenticate,
  authorize,
  auditLog,
  scopedDepartment,
  canAccessDepartment,
} = require('./auth');
const PORT = config.port;

console.log(`APP_MODE = ${config.APP_MODE}`);
if (config.isLocal) {
  console.warn('!!! APP_MODE=local: ล็อกอินโดยไม่ตรวจรหัสผ่าน LDAP — ห้ามใช้บนเครื่อง production !!!');
}

app.disable('x-powered-by');
app.set('trust proxy', 1); // อยู่หลัง nginx: ใช้ IP จริงจาก X-Forwarded-For ใน audit log

// ใช้ cors สำหรับการอนุญาตให้เข้าถึง API (กำหนดใน server/.env -> CORS_ORIGINS)
const corsOptions = {
  origin: config.corsOrigins,
  methods: 'GET,HEAD,PUT,PATCH,POST,DELETE', // อนุญาต HTTP Methods ที่ใช้
  credentials: true, // อนุญาตให้ส่ง Cookie/Authorization headers ข้าม Origin
  optionsSuccessStatus: 204 // สำหรับ Preflight requests (OPTIONS method)
};
app.use(cors(corsOptions));

// JSON/form ปกติมีขนาดเล็ก (รูปภาพส่งแบบ multipart ผ่าน multer ซึ่งจำกัดขนาดแยก)
app.use(bodyParser.json({ limit: "1mb" }));
app.use(bodyParser.urlencoded({ limit: "1mb", extended: true }));

// ทุกเส้นทาง /api ต้องเข้าสู่ระบบ (ยกเว้น /api/login, /api/app-mode) และผ่านนโยบายสิทธิ์
app.use('/api', auditLog, authenticate, authorize);

// โฟลเดอร์เก็บรูปที่อัปโหลด: อิงตำแหน่งไฟล์ server.js (ไม่ขึ้นกับโฟลเดอร์ที่สั่งรัน)
// ใช้ทั้งตอนบันทึก (multer) และตอนแสดงผล (/uploads) ให้เป็นที่เดียวกันเสมอ
const UPLOAD_DIR = require('path').join(__dirname, 'uploads');
require('fs').mkdirSync(UPLOAD_DIR, { recursive: true });

// กำหนดการจัดเก็บไฟล์โดยใช้ multer
const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    cb(null, UPLOAD_DIR);
  },
  filename: function (req, file, cb) {
    // ไม่ใช้ชื่อไฟล์จากผู้ใช้ (ป้องกัน path traversal / ชื่อไฟล์แปลก) ใช้ timestamp + สุ่ม + นามสกุลที่อนุญาต
    cb(null, `${Date.now()}-${crypto.randomBytes(6).toString('hex')}${IMAGE_TYPES[file.mimetype]}`);
  }
});

const IMAGE_TYPES = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/gif': '.gif',
  'image/webp': '.webp',
};

// รับเฉพาะไฟล์รูปภาพ ไม่เกิน 5MB ต่อไฟล์
const upload = multer({
  storage: storage,
  limits: { fileSize: 5 * 1024 * 1024, files: 5 },
  fileFilter: (req, file, cb) => {
    if (IMAGE_TYPES[file.mimetype]) return cb(null, true);
    cb(new multer.MulterError('LIMIT_UNEXPECTED_FILE', 'อนุญาตเฉพาะไฟล์รูปภาพ (jpg, png, gif, webp)'));
  },
});

// ตรวจว่าผู้ใช้เข้าถึงครุภัณฑ์นี้ได้หรือไม่ (เจ้าหน้าที่ภาควิชา = เฉพาะภาควิชาตนเอง)
// คืน true ถ้าผ่าน, ถ้าไม่ผ่านจะตอบ 403/404 ให้แล้วคืน false
async function ensureAssetAccess(req, res, mainAssetId) {
  const r = await pool.query('SELECT department_id FROM mainasset WHERE main_asset_id = $1', [mainAssetId]);
  if (r.rowCount === 0) {
    res.status(404).json({ error: 'ไม่พบข้อมูลครุภัณฑ์' });
    return false;
  }
  if (!canAccessDepartment(req.user, r.rows[0].department_id)) {
    res.status(403).json({ error: 'คุณไม่มีสิทธิ์เข้าถึงข้อมูลของภาควิชา/หน่วยงานอื่น' });
    return false;
  }
  return true;
}

// ลบไฟล์ที่ multer บันทึกไว้แล้ว เมื่อคำขอนั้นบันทึกข้อมูลไม่สำเร็จ
const fs = require('fs');
function deleteStoredUpload(filename) {
  if (!filename) return;
  fs.unlink(require('path').join(UPLOAD_DIR, require('path').basename(String(filename))), () => {});
}

function removeUploadedFiles(req) {
  const files = req.file ? [req.file] : Object.values(req.files || {}).flat();
  files.forEach((f) => fs.unlink(f.path, () => {}));
}
//เพิ่ม mainasset
app.post('/api/mainasset-add', upload.fields([ 
  { name: 'image1', maxCount: 1 },
  { name: 'image2', maxCount: 1 },
  { name: 'image3', maxCount: 1 },
  { name: 'image4', maxCount: 1 },
  { name: 'image5', maxCount: 1 }
]), async (req, res) => {
  try {
    const {
      main_asset_id,
      main_asset_name,
      status,
      fiscal_year,
      date_received,
      budget_limit,
      averange_price,
      budget_type,
      asset_type,
      location_use,
      location_deliver,
      usage,
      responsible_person,
      department_id,
      curriculum,
      quantity,
    } = req.body;

    // แปลง curriculum ให้เป็น array หากจำเป็น
    // ปลอดภัยในการแปลง curriculum
let curriculumArray = [];

try {
  if (typeof curriculum === 'string') {
    curriculumArray = JSON.parse(curriculum);
  } else if (Array.isArray(curriculum)) {
    curriculumArray = curriculum;
  } else {
    curriculumArray = [];
  }
} catch (err) {
  removeUploadedFiles(req);
  return res.status(400).json({ error: 'Invalid curriculum format (must be JSON array)' });
}

// ตรวจสอบว่ามีข้อมูลหลักสูตรหรือไม่
if (!Array.isArray(curriculumArray) || curriculumArray.length === 0) {
  removeUploadedFiles(req);
  return res.status(400).json({ error: 'Missing or invalid curriculum data' });
}

    // ตรวจสอบว่า curriculum ถูกส่งมาหรือไม่
    if (!curriculumArray || curriculumArray.length === 0) {
      removeUploadedFiles(req);
      return res.status(400).json({ error: 'Missing or empty curriculum data' });
    }

    // ตรวจสอบไฟล์
    const images = [];
    for (let i = 1; i <= 5; i++) {
      if (req.files[`image${i}`]) {
        images.push(req.files[`image${i}`][0].filename);
      }
    }

    // ตรวจสอบฟิลด์ที่จำเป็น
    if (!main_asset_id || !main_asset_name) {
      removeUploadedFiles(req);
      return res.status(400).json({ error: 'Missing required fields' });
    }

    // เจ้าหน้าที่ภาควิชาเพิ่มได้เฉพาะภาควิชาตนเอง
    if (!canAccessDepartment(req.user, department_id)) {
      removeUploadedFiles(req);
      return res.status(403).json({ error: 'คุณไม่มีสิทธิ์เพิ่มข้อมูลของภาควิชา/หน่วยงานอื่น' });
    }

    // บันทึกพัสดุหลักและหลักสูตรใน transaction เดียว (ถ้าส่วนใดผิดพลาดจะไม่บันทึกครึ่ง ๆ)
    const client = await pool.connect();
    let newAsset;
    try {
    await client.query('BEGIN');

    // ป้องกันรหัสทรัพย์สินซ้ำ
    const dup = await client.query('SELECT 1 FROM mainasset WHERE main_asset_id = $1', [main_asset_id]);
    if (dup.rowCount > 0) {
      await client.query('ROLLBACK');
      removeUploadedFiles(req);
      return res.status(409).json({ error: `รหัสทรัพย์สิน ${main_asset_id} มีอยู่แล้ว` });
    }

    // INSERT mainasset
    newAsset = await client.query(
      `INSERT INTO mainasset (
        main_asset_id, 
        main_asset_name, 
        status, 
        fiscal_year, 
        date_received,
        budget_limit, 
        averange_price, 
        budget_type, 
        asset_type,
        location_use, 
        location_deliver, 
        usage, 
        responsible_person,
        department_id,
        image1,
        image2,
        image3,
        image4,
        image5,
        quantity
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20) RETURNING *`,
      [
        main_asset_id,
        main_asset_name,
        status,
        fiscal_year,
        date_received,
        budget_limit === '' || budget_limit == null ? 0 : budget_limit,
        averange_price === '' || averange_price == null ? 0 : averange_price, // ไม่มีช่องราคากลางในฟอร์มแล้ว
        budget_type,
        asset_type,
        location_use,
        location_deliver,
        status || usage || '', // ช่องการใช้งานถูกเอาออก: usage = สภาพการใช้งานครุภัณฑ์
        responsible_person,
        department_id,
        images[0] || null,
        images[1] || null,
        images[2] || null,
        images[3] || null,
        images[4] || null,
        quantity === '' || quantity == null ? 1 : parseInt(quantity, 10)
      ]
    );
    

    // INSERT assetcurriculum (asset_curriculum_name เป็น NOT NULL -> ใช้ชื่อหลักสูตร)
    for (const curriculumId of curriculumArray) {
      const result = await client.query(
        `INSERT INTO assetcurriculum (curriculum_id, main_asset_id, asset_curriculum_name)
         SELECT curriculum_id, $2, curriculum_name FROM curriculum WHERE curriculum_id = $1
         RETURNING *`,
        [curriculumId, main_asset_id]
      );
      if (result.rowCount === 0) {
        throw Object.assign(new Error(`ไม่พบหลักสูตรรหัส ${curriculumId}`), { status: 400 });
      }
    }

    await client.query('COMMIT');
    } catch (txError) {
      await client.query('ROLLBACK').catch(() => {});
      throw txError;
    } finally {
      client.release();
    }

    res.status(201).json({ message: 'Asset added successfully', data: newAsset.rows[0] });

  } catch (error) {
    console.error('Error adding asset:', error);
    removeUploadedFiles(req);
    if (error instanceof multer.MulterError || error.status === 400) {
      return res.status(400).json({ error: error.message });
    }
    res.status(500).json({ error: 'Server Error' });
  }
});


app.get("/api/mainasset", async (req, res) => {
  try {
    const {
      main_asset_id,
      department_id,
      status,
      asset_type,
      budget_type,
      fiscal_year,
      responsible_person,
    } = req.query;

    let query = `
      SELECT 
        mainasset.main_asset_id, 
        main_asset_name, 
        mainasset.status,  
        mainasset.department_id,
        department.department_name, 
        mainasset.asset_type, 
        mainasset.responsible_person,
        mainasset.budget_type, 
        mainasset.fiscal_year, 
        mainasset.quantity,
        COUNT(subasset.sub_asset_id) AS subamount 
      FROM mainasset  
      LEFT JOIN subasset ON mainasset.main_asset_id = subasset.main_asset_id 
      INNER JOIN department ON department.department_id = mainasset.department_id
    `;

    let conditions = [];
    let values = [];

    const deptFilter = scopedDepartment(req.user) ?? department_id;
    if (deptFilter) {
      values.push(deptFilter);
      conditions.push(`mainasset.department_id = $${values.length}`);
    }

    if (conditions.length > 0) {
      query += " WHERE " + conditions.join(" AND ");
    }

    query += `
      GROUP BY 
        mainasset.main_asset_id, 
        main_asset_name, 
        mainasset.usage, 
        mainasset.department_id, 
        department.department_name, 
        mainasset.responsible_person,
        mainasset.asset_type, 
        mainasset.budget_type, 
        mainasset.fiscal_year,
        mainasset.quantity
      ORDER BY mainasset.fiscal_year ASC;
    `;

    const result = await pool.query(query, values);
    res.status(200).json(result.rows);
  } catch (error) {
    console.error("Error fetching assets:", error);
    res.status(500).json({ error: "Server Error" });
  }
});




// //API หน้า AllAsset
// app.get('/api/mainasset', async (req, res) => {
//   try {
//     // ตรวจสอบการเชื่อมต่อกับฐานข้อมูล
//     console.log("กำลังเชื่อมต่อกับฐานข้อมูล...");
    
//     // คำสั่ง SQL สำหรับดึงข้อมูล
//     const query = `
//       SELECT ma.main_asset_id, ma.main_asset_name, ma.status, sa.sub_asset_id, sa.sub_asset_name, sa.status AS sub_asset_status
//       FROM mainasset ma
//       JOIN subasset sa ON ma.main_asset_id = sa.main_asset_id
//     `;
    
//     const result = await pool.query(query);  // ส่งคำสั่ง SQL เพื่อดึงข้อมูล
    
//     // ตรวจสอบว่ามีข้อมูลที่ดึงมา
//     if (result.rows.length === 0) {
//       return res.status(404).json({ error: "ไม่พบข้อมูล" });
//     }

//     // ส่งข้อมูลกลับไปยังคลไคลเอนต์
//     res.json(result.rows);
//   } catch (err) {
//     // เพิ่มการแสดงข้อความข้อผิดพลาด
//     console.error("ข้อผิดพลาดในการดึงข้อมูล:", err);
//     res.status(500).json({ error: "เกิดข้อผิดพลาดในการดึงข้อมูลจากฐานข้อมูล" });
//   }
// });

app.get('/api/mainasset-assetlist', async (req, res) => {
  try {
    // คำสั่ง SQL สำหรับดึงข้อมูลพร้อม URL ของรูปภาพ
    const query = `
      SELECT ma.main_asset_id, ma.main_asset_name, ma.status, 
             ma.image1, ma.image2, ma.image3, ma.image4, ma.image5
      FROM mainasset ma
      WHERE ($1::int IS NULL OR ma.department_id = $1::int)
    `;
    
    const result = await pool.query(query, [scopedDepartment(req.user)]);
    
    if (result.rows.length === 0) {
      return res.status(404).json({ error: "ไม่พบข้อมูล" });
    }

    // ส่งข้อมูลไปที่ Frontend
    res.json(result.rows);
  } catch (err) {
    console.error("ข้อผิดพลาดในการดึงข้อมูล:", err);
    res.status(500).json({ error: "เกิดข้อผิดพลาดในการดึงข้อมูลจากฐานข้อมูล" });
  }
});


// ดึง fiscal_year ที่ไม่ซ้ำ
app.get('/api/fiscal-years', async (req, res) => {
  try {
    const result = await pool.query(
      'SELECT DISTINCT fiscal_year FROM mainasset ORDER BY fiscal_year DESC'
    );
    res.json(result.rows);
  } catch (err) {
    console.error('Error fetching fiscal years:', err);
    res.status(500).send('Server error');
  }
});



const path = require('path');  // เพิ่มบรรทัดนี้
app.use('/uploads', express.static(UPLOAD_DIR));
app.get("/api/mainasset/:id", async (req, res) => {
  try {
    const encodedId = req.params.id;
    const id = decodeURIComponent(encodedId);

    const mainAssetQuery = `
      SELECT mainasset.*, department.department_name
      FROM public.mainasset
      INNER JOIN department ON department.department_id = mainasset.department_id
      WHERE mainasset.main_asset_id = $1
    `;
    const mainAssetResult = await pool.query(mainAssetQuery, [id]);

    if (mainAssetResult.rows.length === 0) {
      return res.status(404).json({ message: "Main asset not found" });
    }
    if (!canAccessDepartment(req.user, mainAssetResult.rows[0].department_id)) {
      return res.status(403).json({ message: "คุณไม่มีสิทธิ์เข้าถึงข้อมูลของภาควิชา/หน่วยงานอื่น" });
    }

    const subAssetQuery = `SELECT * FROM public.subasset WHERE main_asset_id = $1 ORDER BY sub_asset_id`;
    const subAssetResult = await pool.query(subAssetQuery, [id]);

    res.json({
      mainAsset: {
        ...mainAssetResult.rows[0],
        image_url: mainAssetResult.rows[0].image1,
      },
      subAssets: subAssetResult.rows,
    });

  } catch (error) {
    console.error("Error fetching data:", error);
    res.status(500).json({ message: "Internal server error" });
  }
});




//DataTable page
// API สำหรับลบข้อมูลใน mainasset และ subasset ตาม main_asset_id
app.delete('/api/mainasset/:id', async (req, res) => {
  const encodedId = req.params.id;
  const mainAssetId = decodeURIComponent(encodedId); // ถอดรหัส ID

  if (!(await ensureAssetAccess(req, res, mainAssetId))) return;

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // ตรวจสอบก่อนว่ามี main_asset_id อยู่ในฐานข้อมูลหรือไม่
    const checkQuery = 'SELECT * FROM public.mainasset WHERE main_asset_id = $1';
    const checkResult = await client.query(checkQuery, [mainAssetId]);

    if (checkResult.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ message: 'ไม่พบข้อมูลที่จะลบ' });
    }

    // ลบข้อมูล subasset และหลักสูตรที่ผูกไว้ก่อน
    await client.query('DELETE FROM public.subasset WHERE main_asset_id = $1', [mainAssetId]);
    await client.query('DELETE FROM public.assetcurriculum WHERE main_asset_id = $1', [mainAssetId]);
    // ลบข้อมูล mainasset
    await client.query('DELETE FROM public.mainasset WHERE main_asset_id = $1', [mainAssetId]);

    await client.query('COMMIT');
    res.status(200).json({ message: 'ลบข้อมูลสำเร็จ' });

  } catch (err) {
    await client.query('ROLLBACK');
    console.error('เกิดข้อผิดพลาดในการลบ:', err);
    res.status(500).json({ message: 'เกิดข้อผิดพลาดในการลบข้อมูล' });
  } finally {
    client.release();
  }
});



// // API สำหรับการอัปเดตข้อมูล mainasset
// app.put("/api/mainasset/:id", async (req, res) => {
//   const { id } = req.params;
//   const {
//     main_asset_id,
//     main_asset_name,
//     status,
//     fiscal_year,
//     date_received,
//     budget_limit,
//     averange_price,
//     budget_type,
//     asset_type,
//     location_use,
//     location_deliver,
//     usage,
//     responsible_person,
//     department_id,
//   } = req.body;

//   try {
//     // อัปเดตข้อมูล mainasset
//     const mainAssetUpdateQuery = `
//       UPDATE public.mainasset
//       SET
//         main_asset_name = $1,
//         status = $2,
//         fiscal_year = $3,
//         date_received = $4,
//         budget_limit = $5,
//         averange_price = COALESCE($6, averange_price),
//         budget_type = $7,
//         asset_type = $8,
//         location_use = $9,
//         location_deliver = $10,
//         usage = $11,
//         responsible_person = $12,
//         department_id = $13
//       WHERE main_asset_id = $14
//       RETURNING *;
//     `;

//     const updatedMainAssetResult = await pool.query(mainAssetUpdateQuery, [
//       main_asset_name,
//       status,
//       fiscal_year,
//       date_received,
//       budget_limit,
//       averange_price,
//       budget_type,
//       asset_type,
//       location_use,
//       location_deliver,
//       usage,
//       responsible_person,
//       department_id,
//       main_asset_id || id, // ใช้ main_asset_id ที่รับจาก body หรือ id จาก params
//     ]);

//     if (updatedMainAssetResult.rows.length === 0) {
//       return res.status(404).json({ message: "Main asset not found" });
//     }

//     // อัปเดตข้อมูล subasset (ถ้ามีการส่งข้อมูล subasset มาด้วย)
//     const subAssets = req.body.subAssets || [];
//     for (const subAsset of subAssets) {
//       const {
//         sub_asset_id,
//         sub_asset_name,
//         details,
//         unit_price,
//         quantity,
//         counting_unit,
//         note,
//         type_sub_asset,
//         status: subAssetStatus,
//       } = subAsset;

//       const subAssetUpdateQuery = `
//         UPDATE public.subasset
//         SET
//           sub_asset_name = $1,
//           details = $2,
//           unit_price = $3,
//           quantity = $4,
//           counting_unit = $5,
//           note = $6,
//           type_sub_asset = $7,
//           status = $8
//         WHERE sub_asset_id = $9 AND main_asset_id = $10
//         RETURNING *;
//       `;

//       const updatedSubAssetResult = await pool.query(subAssetUpdateQuery, [
//         sub_asset_name,
//         details,
//         unit_price,
//         quantity,
//         counting_unit,
//         subAssetStatus,
//         note,
//         type_sub_asset,
//         sub_asset_id,
//         main_asset_id || id // ใช้ main_asset_id ที่รับจาก body หรือ id จาก params
//       ]);

//       if (updatedSubAssetResult.rows.length === 0) {
//         return res.status(404).json({ message: `Sub-asset ${sub_asset_id} not found` });
//       }
//     }

//     res.json({
//       message: "Asset and sub-assets updated successfully",
//       mainAsset: updatedMainAssetResult.rows[0],
//       subAssets: subAssets,
//     });
//   } catch (error) {
//     console.error("Error updating data:", error);
//     res.status(500).json({ message: "Internal server error" });
//   }
// });




//*************** edit mainasset********************* */


// สร้าง API endpoint สำหรับอัปเดตข้อมูลครุภัณฑ์
app.put('/api/mainasset/:id', async (req, res) => {
  const {
    main_asset_id,
    main_asset_name,
    status,
    fiscal_year,
    date_received,
    budget_limit,
    averange_price,
    budget_type,
    asset_type,
    location_use,
    location_deliver,
    usage,
    responsible_person,
    department_id,
    image1,
    image2,
    image3,
    image4,
    image5,
    quantity,
  } = req.body;
  // ตรวจสิทธิ์จากรหัสเดิมใน URL เสมอ; main_asset_id ใน body = รหัสใหม่ (ถ้าต้องการเปลี่ยน)
  const assetId = decodeURIComponent(req.params.id);
  const newId = String(main_asset_id ?? assetId).trim();

  if (!newId) {
    return res.status(400).json({ error: 'กรุณากรอกรหัสทรัพย์สิน' });
  }
  if (newId.length > 100) {
    return res.status(400).json({ error: 'รหัสทรัพย์สินยาวเกินไป' });
  }
  if (!(await ensureAssetAccess(req, res, assetId))) return;
  if (!canAccessDepartment(req.user, department_id)) {
    return res.status(403).json({ error: 'ไม่สามารถย้ายครุภัณฑ์ไปภาควิชา/หน่วยงานอื่นได้' });
  }
  const renaming = newId !== assetId;
  if (renaming) {
    const dup = await pool.query('SELECT 1 FROM mainasset WHERE main_asset_id = $1', [newId]);
    if (dup.rowCount > 0) {
      return res.status(409).json({ error: `รหัสทรัพย์สิน ${newId} มีอยู่แล้ว` });
    }
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    // สร้างคำสั่ง SQL สำหรับการอัปเดตข้อมูล
    const query = `
      UPDATE mainasset SET
        main_asset_name = $1,
        status = $2,
        fiscal_year = $3,
        date_received = $4,
        budget_limit = $5,
        averange_price = COALESCE($6, averange_price),
        budget_type = $7,
        asset_type = $8,
        location_use = $9,
        location_deliver = $10,
        usage = $11,
        responsible_person = $12,
        department_id = $13,
        image1 = $14,
        image2 = $15,
        image3 = $16,
        image4 = $17,
        image5 = $18,
        quantity = $20,
        main_asset_id = $21
      WHERE main_asset_id = $19
    `;
    const values = [
      main_asset_name,
      status,
      fiscal_year,
      date_received,
      budget_limit === '' || budget_limit == null ? 0 : budget_limit,
      averange_price === '' || averange_price == null ? null : averange_price,
      budget_type,
      asset_type,
      location_use,
      location_deliver,
      status || usage || '', // ช่องการใช้งานถูกเอาออก: usage = สภาพการใช้งานครุภัณฑ์
      responsible_person,
      department_id,
      image1 || null,
      image2 || null,
      image3 || null,
      image4 || null,
      image5 || null,
      assetId,
      quantity === '' || quantity == null ? null : parseInt(quantity, 10),
      newId,
    ];

    // subasset ตามไปเอง (FK ON UPDATE CASCADE), assetcurriculum ไม่มี FK -> อัปเดตเอง
    const result = await client.query(query, values);
    if (result.rowCount === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ message: 'ไม่พบข้อมูลครุภัณฑ์ที่ต้องการอัปเดต' });
    }
    if (renaming) {
      await client.query(
        'UPDATE assetcurriculum SET main_asset_id = $1 WHERE main_asset_id = $2',
        [newId, assetId]
      );
    }
    await client.query('COMMIT');

    res.status(200).json({ message: 'อัปเดตข้อมูลครุภัณฑ์สำเร็จ', main_asset_id: newId });
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('เกิดข้อผิดพลาดในการอัปเดตข้อมูล:', error);
    if (error.code === '23505') {
      return res.status(409).json({ error: `รหัสทรัพย์สิน ${newId} มีอยู่แล้ว` });
    }
    res.status(500).json({ error: 'เกิดข้อผิดพลาดในการอัปเดตข้อมูล' });
  } finally {
    client.release();
  }
});



// const storage = multer.diskStorage({
//   destination: 'public/uploads/',
//   filename: (req, file, cb) => {
//     cb(null, Date.now() + '-' + file.originalname);
//   },
// });

// const upload = multer({ storage });

app.post('/api/update-image', upload.single('image'), async (req, res) => {
  const { asset_id } = req.body;
  const index = Number(req.body.index);

  if (!req.file) {
    return res.status(400).json({ error: 'กรุณาเลือกไฟล์รูปภาพ' });
  }
  // อนุญาตเฉพาะช่อง image1..image5 (ป้องกันการแทรกชื่อคอลัมน์)
  if (!Number.isInteger(index) || index < 0 || index > 4) {
    removeUploadedFiles(req);
    return res.status(400).json({ error: 'ตำแหน่งรูปภาพไม่ถูกต้อง' });
  }
  if (!(await ensureAssetAccess(req, res, asset_id))) {
    removeUploadedFiles(req);
    return;
  }
  const filename = req.file.filename;

  try {
    const imageColumn = ['image1', 'image2', 'image3', 'image4', 'image5'][index];
    const old = await pool.query(`SELECT ${imageColumn} AS f FROM mainasset WHERE main_asset_id = $1`, [asset_id]);
    await pool.query(
      `UPDATE mainasset SET ${imageColumn} = $1 WHERE main_asset_id = $2`,
      [filename, asset_id]
    );
    deleteStoredUpload(old.rows[0]?.f); // ลบรูปเดิมที่ถูกแทนที่
    res.json({ filename });
  } catch (err) {
    removeUploadedFiles(req);
    console.error(err);
    res.status(500).send('อัปโหลดไม่สำเร็จ');
  }
});

// ลบรูปครุภัณฑ์หลัก (slot 1-5)
app.delete('/api/mainasset/:id/image/:slot', async (req, res) => {
  const id = req.params.id;
  const slot = Number(req.params.slot);
  if (!Number.isInteger(slot) || slot < 1 || slot > 5) {
    return res.status(400).json({ error: 'ตำแหน่งรูปภาพไม่ถูกต้อง (1-5)' });
  }
  if (!(await ensureAssetAccess(req, res, id))) return;
  const column = `image${slot}`;
  try {
    const old = await pool.query(`SELECT ${column} AS f FROM mainasset WHERE main_asset_id = $1`, [id]);
    await pool.query(`UPDATE mainasset SET ${column} = NULL WHERE main_asset_id = $1`, [id]);
    deleteStoredUpload(old.rows[0]?.f);
    res.json({ message: 'ลบรูปภาพแล้ว', column });
  } catch (err) {
    console.error('Error removing main asset image:', err);
    res.status(500).json({ error: 'ลบรูปภาพไม่สำเร็จ' });
  }
});

// ************************************************************************************************
//หน้า AddAsset เพิ่มพัสดุย่อย
app.post('/api/subasset', async (req, res) => {
  const {
    sub_asset_code,
    sub_asset_name,
    details,
    quantity,
    unit_price,
    status,
    counting_unit,
    note,
    type_sub_asset,
    main_asset_id
  } = req.body;

  if (!(await ensureAssetAccess(req, res, main_asset_id))) return;

  try {
    // แก้ไข SQL Query
    const query = `
      INSERT INTO public."subasset" (
        sub_asset_name, 
        details, 
        quantity, 
        unit_price, 
        status, 
        counting_unit, 
        main_asset_id, 
        note, 
        type_sub_asset,
        sub_asset_code
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
      RETURNING *
    `;

    const values = [
      sub_asset_name,
      details,
      quantity,
      unit_price,
      status,
      counting_unit,
      main_asset_id,  // ตำแหน่งที่ถูกต้อง
      note, 
      type_sub_asset,
      sub_asset_code || null
    ];

    const result = await pool.query(query, values);

    res.status(201).json({ message: 'SubAsset added successfully', data: result.rows[0] });
  } catch (error) {
    console.error("Error adding sub asset:", error);
    res.status(500).json({ error: 'Error adding sub asset' });
  }
});



// Express route
app.get('/api/subasset/:mainAssetId', async (req, res) => {
  const mainAssetId = req.params.mainAssetId;
  if (!(await ensureAssetAccess(req, res, mainAssetId))) return;
  try {
    const result = await pool.query(
      'SELECT * FROM subasset WHERE main_asset_id = $1 ORDER BY sub_asset_id',
      [mainAssetId]
    );
    res.json(result.rows);
  } catch (err) {
    console.error(err);
    res.status(500).send("Server error");
  }
});

// API สำหรับลบ SubAsset โดยใช้ sub_asset_id
// หา main_asset_id ของพัสดุย่อย แล้วตรวจสิทธิ์ภาควิชา
async function ensureSubAssetAccess(req, res, subId) {
  const r = await pool.query('SELECT main_asset_id FROM subasset WHERE sub_asset_id = $1', [subId]);
  if (r.rowCount === 0) {
    res.status(404).json({ error: 'Sub asset not found' });
    return false;
  }
  return ensureAssetAccess(req, res, r.rows[0].main_asset_id);
}

app.delete('/api/subasset/:id', async (req, res) => {
  const id = parseInt(req.params.id, 10);
  if (!id) return res.status(400).json({ error: 'Invalid sub_asset_id' });
  if (!(await ensureSubAssetAccess(req, res, id))) return;
  try {
    const result = await pool.query(
      'DELETE FROM public."subasset" WHERE sub_asset_id = $1 RETURNING image1, image2', [id]
    );
    if(result.rowCount === 0){
      return res.status(404).json({ error: 'Sub asset not found' });
    }
    deleteStoredUpload(result.rows[0].image1);
    deleteStoredUpload(result.rows[0].image2);
    res.status(200).json({ message: 'Sub asset deleted successfully' });
  } catch (error) {
    console.error("Error deleting sub asset:", error);
    res.status(500).json({ error: 'Error deleting sub asset' });
  }
});

// รูปภาพพัสดุย่อย 2 ช่อง: slot 1 -> image1, slot 2 -> image2
const SUB_IMAGE_COLUMNS = { 1: 'image1', 2: 'image2' };

// อัปโหลด/แทนที่รูปพัสดุย่อย (multipart: image, slot)
app.post('/api/subasset/:id/image', upload.single('image'), async (req, res) => {
  const id = parseInt(req.params.id, 10);
  const column = SUB_IMAGE_COLUMNS[Number(req.body.slot)];

  if (!req.file) {
    return res.status(400).json({ error: 'กรุณาเลือกไฟล์รูปภาพ' });
  }
  if (!id || !column) {
    removeUploadedFiles(req);
    return res.status(400).json({ error: 'ตำแหน่งรูปภาพไม่ถูกต้อง (slot 1 หรือ 2)' });
  }
  if (!(await ensureSubAssetAccess(req, res, id))) {
    removeUploadedFiles(req);
    return;
  }

  try {
    const old = await pool.query(`SELECT ${column} AS f FROM subasset WHERE sub_asset_id = $1`, [id]);
    await pool.query(`UPDATE subasset SET ${column} = $1 WHERE sub_asset_id = $2`, [req.file.filename, id]);
    deleteStoredUpload(old.rows[0]?.f); // ลบรูปเดิมที่ถูกแทนที่
    res.json({ filename: req.file.filename, column });
  } catch (err) {
    removeUploadedFiles(req);
    console.error('Error uploading sub asset image:', err);
    res.status(500).json({ error: 'อัปโหลดรูปภาพไม่สำเร็จ' });
  }
});

// ลบรูปพัสดุย่อย
app.delete('/api/subasset/:id/image/:slot', async (req, res) => {
  const id = parseInt(req.params.id, 10);
  const column = SUB_IMAGE_COLUMNS[Number(req.params.slot)];
  if (!id || !column) {
    return res.status(400).json({ error: 'ตำแหน่งรูปภาพไม่ถูกต้อง (slot 1 หรือ 2)' });
  }
  if (!(await ensureSubAssetAccess(req, res, id))) return;

  try {
    const old = await pool.query(`SELECT ${column} AS f FROM subasset WHERE sub_asset_id = $1`, [id]);
    await pool.query(`UPDATE subasset SET ${column} = NULL WHERE sub_asset_id = $1`, [id]);
    deleteStoredUpload(old.rows[0]?.f);
    res.json({ message: 'ลบรูปภาพแล้ว', column });
  } catch (err) {
    console.error('Error removing sub asset image:', err);
    res.status(500).json({ error: 'ลบรูปภาพไม่สำเร็จ' });
  }
});

app.put('/api/subasset/:id', async (req, res) => {
  const id = parseInt(req.params.id, 10);
  const { sub_asset_code, sub_asset_name, details, quantity, unit_price, status, counting_unit, note, type_sub_asset, main_asset_id } = req.body;

  if (!id) return res.status(400).json({ error: 'Invalid sub_asset_id' });
  if (!(await ensureSubAssetAccess(req, res, id))) return;
  // ห้ามย้ายพัสดุย่อยไปอยู่ใต้ครุภัณฑ์ที่ไม่มีสิทธิ์
  if (!(await ensureAssetAccess(req, res, main_asset_id))) return;

  try {
    const query = `
      UPDATE public."subasset"
      SET sub_asset_name = $1,
          details = $2,
          quantity = $3,
          unit_price = $4,
          status = $5,
          counting_unit = $6,
          note = $7,
          type_sub_asset = $8,
          main_asset_id = $9,
          sub_asset_code = $11
      WHERE sub_asset_id = $10
      RETURNING *;
    `;
    const values = [sub_asset_name, details, quantity, unit_price, status, counting_unit, note, type_sub_asset, main_asset_id, id, sub_asset_code || null];
    
    const result = await pool.query(query, values);

    if(result.rows.length === 0){
      return res.status(404).json({ error: 'Sub asset not found' });
    }

    res.status(200).json(result.rows[0]);
  } catch (error) {
    console.error("Error updating sub asset:", error);
    res.status(500).json({ error: 'Error updating sub asset' });
  }
});




// //************************************************************************************************** */




app.get("/api/department-curriculum", async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT d.department_id, d.department_name, 
             COALESCE(json_agg(c.curriculum_name) FILTER (WHERE c.curriculum_name IS NOT NULL), '[]') AS curriculum
      FROM department d
      LEFT JOIN curriculum c ON d.department_id = c.department_id
      GROUP BY d.department_id, d.department_name
    `);
    res.json(result.rows);
  } catch (err) {
    console.error("Database error: ", err);
    res.status(500).json({ error: "เกิดข้อผิดพลาดในการดึงข้อมูลภาควิชา" });
  }
});

app.get('/api/department', async (req, res) => {
  try {
    // ดึงข้อมูลจากฐานข้อมูล โดยจัดเรียงตาม department_id
    const result = await pool.query('SELECT * FROM department ORDER BY department_id ASC');
    
    // ถ้าไม่มีข้อมูลในตาราง department
    if (result.rows.length === 0) {
      return res.status(404).json({ message: 'No departments found' }); // ส่ง 404 ถ้าไม่มีข้อมูล
    }

    // ส่งข้อมูลกลับในรูปแบบ JSON
    res.status(200).json(result.rows); // ส่งข้อมูลพร้อมสถานะ 200 OK

  } catch (err) {
    console.error('Error fetching department:', err); // log ข้อผิดพลาดในเซิร์ฟเวอร์
    // ส่งข้อความข้อผิดพลาดในรูปแบบ JSON
    res.status(500).json({ error: 'Server error, please try again later' }); // ส่ง 500 เมื่อเกิดข้อผิดพลาดที่เซิร์ฟเวอร์
  }
});

// ดึงข้อมูลหลักสูตรตามภาควิชา
app.get('/api/curriculum/:departmentId', async (req, res) => {
  const { departmentId } = req.params;
  
  try {
    // Query เพื่อดึงข้อมูลหลักสูตรที่เชื่อมโยงกับ departmentId
    const result = await pool.query(
      'SELECT * FROM curriculum WHERE department_id = $1',
      [departmentId]
    );

    if (result.rows.length > 0) {
      res.json(result.rows); // ส่งข้อมูลหลักสูตรที่เกี่ยวข้อง
    } else {
      res.status(404).json({ error: 'No curricula found for this department' });
    }
  } catch (err) {
    console.error('Error fetching curriculum:', err);
    res.status(500).json({ error: 'Internal Server Error' });
  }
});

app.post("/api/department", async (req, res) => {
  const { department_name, curriculum } = req.body;

  if (!department_name) {
    return res.status(400).json({ error: "กรุณากรอกชื่อภาควิชา" });
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    // เพิ่มภาควิชา (ไม่ใส่ department_id เพราะเป็น SERIAL)
    const departmentResult = await client.query(
      `INSERT INTO department (department_name) VALUES ($1) RETURNING department_id, department_name`,
      [department_name]
    );

    const newDepartmentId = departmentResult.rows[0].department_id; // ดึงค่า ID ที่เพิ่มมาใหม่

    // เพิ่มหลักสูตรที่เกี่ยวข้อง
    if (curriculum && curriculum.length > 0) {
      for (const curriculum_name of curriculum) {
        if (curriculum_name.trim() !== "") {
          await client.query(
            `INSERT INTO curriculum (curriculum_name, department_id) VALUES ($1, $2)`,
            [curriculum_name, newDepartmentId]
          );
        }
      }
    }

    await client.query("COMMIT");

    res.status(201).json({
      message: "เพิ่มภาควิชาเรียบร้อย",
      data: departmentResult.rows[0],
    });
  } catch (error) {
    await client.query("ROLLBACK");
    console.error("Database error: ", error);
    res.status(500).json({ error: "เกิดข้อผิดพลาดในการเพิ่มข้อมูลภาควิชา" });
  } finally {
    client.release();
  }
});


// แก้ไขภาควิชา พร้อมหลักสูตร
app.put("/api/department/:id", async (req, res) => {
  const { id } = req.params;
  const { department_name, curriculum } = req.body;

  if (!department_name) {
    return res.status(400).json({ error: "กรุณากรอกชื่อภาควิชาใหม่" });
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    // อัปเดตชื่อภาควิชา
    const result = await client.query(
      `UPDATE department SET department_name = $1 WHERE department_id = $2 RETURNING *`,
      [department_name, id]
    );

    if (result.rowCount === 0) {
      await client.query("ROLLBACK");
      return res.status(404).json({ error: "ไม่พบภาควิชาที่ต้องการอัปเดต" });
    }

    // ลบหลักสูตรเก่าทั้งหมดก่อน
    await client.query(`DELETE FROM curriculum WHERE department_id = $1`, [id]);

    // เพิ่มหลักสูตรใหม่
    if (curriculum && curriculum.length > 0) {
      for (const curriculum_name of curriculum) {
        await client.query(
          `INSERT INTO curriculum (curriculum_name, department_id) VALUES ($1, $2)`,
          [curriculum_name, id]
        );
      }
    }

    await client.query("COMMIT");

    res.json({ message: "อัปเดตภาควิชาเรียบร้อย", updatedData: result.rows[0] });
  } catch (error) {
    await client.query("ROLLBACK");
    console.error("Database error: ", error);
    res.status(500).json({ error: "เกิดข้อผิดพลาดในการอัปเดตข้อมูลภาควิชา" });
  } finally {
    client.release();
  }
});

app.delete("/api/department/:id", async (req, res) => {
  const id = parseInt(req.params.id, 10);
  if (!id) return res.status(400).json({ error: "รหัสภาควิชาไม่ถูกต้อง" });

  // ฐานข้อมูลตั้ง ON DELETE RESTRICT: ลบได้เฉพาะภาควิชาที่ไม่มีข้อมูลผูกอยู่
  // (หลักสูตรที่ยังไม่ถูกใช้กับครุภัณฑ์ใด ลบไปพร้อมภาควิชาได้ เพราะแก้ไขเป็นส่วนหนึ่งของภาควิชา)
  const usage = await pool.query(`
    SELECT
      (SELECT COUNT(*) FROM users     WHERE department_id = $1)::int AS users,
      (SELECT COUNT(*) FROM mainasset WHERE department_id = $1)::int AS assets,
      (SELECT COUNT(*) FROM assetcurriculum ac
         JOIN curriculum c ON c.curriculum_id = ac.curriculum_id
        WHERE c.department_id = $1)::int AS used_curricula
  `, [id]);
  const u = usage.rows[0];
  if (u.users || u.assets || u.used_curricula) {
    const parts = [];
    if (u.users) parts.push(`ผู้ใช้ ${u.users} คน`);
    if (u.assets) parts.push(`ครุภัณฑ์ ${u.assets} รายการ`);
    if (u.used_curricula) parts.push(`หลักสูตรที่ผูกกับครุภัณฑ์ ${u.used_curricula} รายการ`);
    return res.status(409).json({
      error: `ไม่สามารถลบได้ เนื่องจากยังมี${parts.join(", ")} อยู่ในภาควิชา/หน่วยงานนี้ กรุณาย้ายหรือลบข้อมูลเหล่านี้ก่อน`,
    });
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    await client.query(`DELETE FROM curriculum WHERE department_id = $1`, [id]);
    const result = await client.query(
      `DELETE FROM department WHERE department_id = $1 RETURNING *`, 
      [id]
    );

    if (result.rowCount === 0) {
      await client.query("ROLLBACK");
      return res.status(404).json({ error: "ไม่พบภาควิชาที่ต้องการลบ" });
    }

    await client.query("COMMIT");

    res.json({ message: "ลบภาควิชาเรียบร้อย" });
  } catch (error) {
    await client.query("ROLLBACK");
    console.error("Database error: ", error);
    if (error.code === '23503') {
      return res.status(409).json({ error: "ไม่สามารถลบได้ เนื่องจากยังมีข้อมูลอ้างอิงภาควิชา/หน่วยงานนี้อยู่" });
    }
    res.status(500).json({ error: "เกิดข้อผิดพลาดในการลบข้อมูลภาควิชา" });
  } finally {
    client.release();
  }
});

/********************************************************************************************************************* */
//ประเภทสินทรัพย์

// 📌 1. ดึงข้อมูลทั้งหมด
app.get("/api/asset_type", async (req, res) => {
  try {
    const result = await pool.query("SELECT * FROM asset_type ORDER BY asset_type_id ASC");
    res.json(result.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "เกิดข้อผิดพลาดในระบบ" });
  }
});

// app.get("/api/asset_type/:id", async (req, res) => {
//   const { id } = req.params; // ดึงค่าของ id จาก URL params
//   try {
//     const result = await pool.query("SELECT * FROM asset_type WHERE asset_type_id = $1", [id]); // ใช้ parameterized query เพื่อป้องกัน SQL Injection
//     if (result.rows.length === 0) {
//       return res.status(404).json({ error: "ประเภทสินทรัพย์ไม่พบ" });
//     }
//     res.json(result.rows[0]); // ส่งข้อมูลของประเภทสินทรัพย์ที่ตรงกับ id
//   } catch (err) {
//     console.error(err);
//     res.status(500).json({ error: "เกิดข้อผิดพลาดในระบบ" });
//   }
// });

// 📌 2. เพิ่มข้อมูล
app.post("/api/asset_type", async (req, res) => {
  try {
    const { asset_type_name } = req.body;
    if (!asset_type_name) {
      return res.status(400).json({ error: "ชื่อประเภทสินทรัพย์ห้ามว่าง" });
    }

    const result = await pool.query(
      "INSERT INTO asset_type (asset_type_name) VALUES ($1) RETURNING *",
      [asset_type_name]
    );
    res.status(201).json(result.rows[0]);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "เกิดข้อผิดพลาดในระบบ" });
  }
});

app.put("/api/asset_type/:id", async (req, res) => {
  try {
    const { id } = req.params;
    const { asset_type_name } = req.body;

    const result = await pool.query(
      "UPDATE asset_type SET asset_type_name = $1 WHERE asset_type_id = $2 RETURNING *",
      [asset_type_name, id]
    );

    if (result.rowCount === 0) {
      return res.status(404).json({ error: "ไม่พบประเภทสินทรัพย์" });
    }

    res.json(result.rows[0]);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "เกิดข้อผิดพลาดในระบบ" });
  }
});

// 📌 4. ลบข้อมูล
app.delete("/api/asset_type/:id", async (req, res) => {
  try {
    const { id } = req.params;

    const result = await pool.query(
      "DELETE FROM asset_type WHERE asset_type_id = $1 RETURNING *",
      [id]
    );

    if (result.rowCount === 0) {
      return res.status(404).json({ error: "ไม่พบประเภทสินทรัพย์" });
    }

    res.json({ message: "ลบประเภทสินทรัพย์สำเร็จ" });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "เกิดข้อผิดพลาดในระบบ" });
  }
});

//****************************************************************************************************************** */
// //เพิ่มข้อมูลผู้ใช้
// Endpoint สำหรับเพิ่มผู้ใช้ใหม่
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

app.post("/api/users", async (req, res) => {
  const user_name = String(req.body.user_name || '').trim();
  // เก็บอีเมลเป็นตัวพิมพ์เล็กไม่มีช่องว่าง เพื่อให้ล็อกอินผ่าน LDAP ตรงกันเสมอ
  const user_email = String(req.body.user_email || '').trim().toLowerCase();
  const department_id = parseInt(req.body.department_id, 10);
  const role = req.body.role;

  if (!user_name) return res.status(400).json({ error: "กรุณากรอกชื่อผู้ใช้งาน" });
  if (!EMAIL_RE.test(user_email)) return res.status(400).json({ error: "รูปแบบอีเมลไม่ถูกต้อง" });
  if (!department_id) return res.status(400).json({ error: "กรุณาเลือกภาควิชา/หน่วยงาน" });
  if (!role || role === "choose") return res.status(400).json({ error: "กรุณาเลือกบทบาท" });

  const client = await pool.connect();
  try {
    const roleResult = await client.query('SELECT role_id FROM role WHERE role_name = $1', [role]);
    if (roleResult.rowCount === 0) {
      return res.status(400).json({ error: "ไม่พบบทบาทที่เลือก" });
    }
    const roleId = roleResult.rows[0].role_id;
    if (req.user.role === ROLES.FACULTY_STAFF && String(roleId) === ROLES.ADMIN) {
      return res.status(403).json({ error: "เจ้าหน้าที่ประจำคณะไม่สามารถกำหนดบทบาทแอดมินได้" });
    }

    const deptResult = await client.query('SELECT 1 FROM department WHERE department_id = $1', [department_id]);
    if (deptResult.rowCount === 0) {
      return res.status(400).json({ error: "ไม่พบภาควิชา/หน่วยงานที่เลือก" });
    }

    const dup = await client.query(
      'SELECT 1 FROM users WHERE LOWER(TRIM(user_email)) = $1', [user_email]
    );
    if (dup.rowCount > 0) {
      return res.status(409).json({ error: `อีเมล ${user_email} มีอยู่ในระบบแล้ว` });
    }

    await client.query('BEGIN');
    const userResult = await client.query(
      `INSERT INTO users (user_name, user_email, department_id, role_id)
       VALUES ($1, $2, $3, $4) RETURNING user_id`,
      [user_name, user_email, department_id, roleId]
    );
    const userId = userResult.rows[0].user_id;
    await client.query('INSERT INTO userrole (user_id, role_id) VALUES ($1, $2)', [userId, roleId]);
    await client.query('COMMIT');

    const created = await client.query(`
      SELECT u.user_id, u.user_name, u.user_email, u.department_id, d.department_name, u.role_id, r.role_name
      FROM users u
      LEFT JOIN department d ON u.department_id = d.department_id
      LEFT JOIN role r ON u.role_id = r.role_id
      WHERE u.user_id = $1
    `, [userId]);

    res.status(201).json({ message: "User created successfully", userId, user: created.rows[0] });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error("Error creating user:", err);
    if (err.code === '23505') {
      return res.status(409).json({ error: `อีเมล ${user_email} มีอยู่ในระบบแล้ว` });
    }
    res.status(500).json({ error: "ไม่สามารถเพิ่มผู้ใช้ได้" });
  } finally {
    client.release();
  }
});



// นำเข้าข้อมูลอาจารย์หลายรายการ (แอดมินและเจ้าหน้าที่ประจำคณะ — ตรวจใน POLICIES ตามกฎ /users)
// body: { users: [{ user_name, user_email, department }] } โดย department เป็นรหัสหรือชื่อภาควิชา/หน่วยงาน
// บทบาทถูกกำหนดเป็น "อาจารย์" เสมอ ไม่ว่าข้อมูลที่ส่งมาจะระบุอะไร
const IMPORT_MAX_ROWS = 500;

app.post("/api/users/import", async (req, res) => {
  const rows = Array.isArray(req.body.users) ? req.body.users : null;
  if (!rows || rows.length === 0) return res.status(400).json({ error: "ไม่พบข้อมูลที่จะนำเข้า" });
  if (rows.length > IMPORT_MAX_ROWS) {
    return res.status(400).json({ error: `นำเข้าได้ครั้งละไม่เกิน ${IMPORT_MAX_ROWS} รายการ` });
  }

  const client = await pool.connect();
  try {
    const [deptResult, existing] = await Promise.all([
      client.query('SELECT department_id, department_name FROM department'),
      client.query('SELECT LOWER(TRIM(user_email)) AS email FROM users'),
    ]);
    const deptById = new Map(deptResult.rows.map((d) => [String(d.department_id), d.department_id]));
    const deptByName = new Map(deptResult.rows.map((d) => [String(d.department_name).trim().toLowerCase(), d.department_id]));
    const takenEmails = new Set(existing.rows.map((r) => r.email));

    const valid = [];
    const skipped = [];
    rows.forEach((row, i) => {
      const rowNo = Number.isInteger(row?.row) ? row.row : i + 1;
      const user_name = String(row?.user_name ?? '').trim();
      const user_email = String(row?.user_email ?? '').trim().toLowerCase();
      const deptKey = String(row?.department ?? '').trim();
      const department_id = deptById.get(deptKey) ?? deptByName.get(deptKey.toLowerCase());

      let reason = null;
      if (!user_name) reason = 'ไม่มีชื่อผู้ใช้งาน';
      else if (!EMAIL_RE.test(user_email)) reason = 'รูปแบบอีเมลไม่ถูกต้อง';
      else if (!deptKey) reason = 'ไม่ได้ระบุภาควิชา/หน่วยงาน';
      else if (department_id == null) reason = `ไม่พบภาควิชา/หน่วยงาน "${deptKey}"`;
      else if (takenEmails.has(user_email)) reason = 'อีเมลนี้มีอยู่ในระบบแล้ว หรือซ้ำในไฟล์';

      if (reason) {
        skipped.push({ row: rowNo, user_name, user_email, reason });
      } else {
        takenEmails.add(user_email);
        valid.push({ user_name, user_email, department_id });
      }
    });

    const created = [];
    if (valid.length > 0) {
      await client.query('BEGIN');
      for (const u of valid) {
        const r = await client.query(
          `INSERT INTO users (user_name, user_email, department_id, role_id)
           VALUES ($1, $2, $3, $4) RETURNING user_id`,
          [u.user_name, u.user_email, u.department_id, ROLES.TEACHER]
        );
        await client.query('INSERT INTO userrole (user_id, role_id) VALUES ($1, $2)', [r.rows[0].user_id, ROLES.TEACHER]);
        created.push(r.rows[0].user_id);
      }
      await client.query('COMMIT');
    }

    const users = created.length
      ? (await client.query(`
          SELECT u.user_id, u.user_name, u.user_email, u.department_id, d.department_name, u.role_id, r.role_name
          FROM users u
          LEFT JOIN department d ON u.department_id = d.department_id
          LEFT JOIN role r ON u.role_id = r.role_id
          WHERE u.user_id = ANY($1::int[])
          ORDER BY u.user_id
        `, [created])).rows
      : [];

    res.status(201).json({ created: users, skipped });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error("Error importing users:", err);
    if (err.code === '23505') {
      return res.status(409).json({ error: 'มีอีเมลซ้ำกับข้อมูลในระบบ กรุณาลองใหม่อีกครั้ง' });
    }
    res.status(500).json({ error: "ไม่สามารถนำเข้าข้อมูลอาจารย์ได้" });
  } finally {
    client.release();
  }
});

app.get("/api/users", async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT 
        u.user_id,
        u.user_name, 
        u.user_email, 
        u.department_id,
        d.department_name, 
        u.role_id,
        r.role_name 
      FROM "users" u
      LEFT JOIN department d ON u.department_id = d.department_id
      LEFT JOIN role r ON u.role_id = r.role_id
      ORDER BY u.user_id ASC
    `);

    res.json(result.rows);
  } catch (err) {
    console.error("Error fetching users:", err);
    res.status(500).json({ error: "Failed to fetch users" });
  }
});



//************************************** */
// ดึง user รายบุคคล



//*************************************** */


// API สำหรับลบข้อมูลผู้ใช้
app.delete('/api/users/:id', async (req, res) => {
  const id = parseInt(req.params.id, 10);
  if (!id) {
    return res.status(400).json({ message: 'รหัสผู้ใช้ไม่ถูกต้อง' });
  }

  if (String(id) === String(req.user.id)) {
    return res.status(403).json({ message: 'ไม่สามารถลบบัญชีของตนเองได้' });
  }

  try {
    if (req.user.role === ROLES.FACULTY_STAFF) {
      const t = await pool.query('SELECT role_id FROM users WHERE user_id = $1', [id]);
      if (t.rowCount && String(t.rows[0].role_id) === ROLES.ADMIN) {
        return res.status(403).json({ message: 'เจ้าหน้าที่ประจำคณะไม่สามารถลบผู้ใช้ที่เป็นแอดมินได้' });
      }
    }

    // ลบข้อมูลผู้ใช้ (userrole ถูกลบตามด้วย ON DELETE CASCADE)
    // ใช้ pool.query เพื่อคืน connection ทุกครั้ง (เดิม connection ไม่ถูกคืน ทำให้ระบบค้างหลังลบ 10 ครั้ง)
    const result = await pool.query('DELETE FROM users WHERE user_id = $1 RETURNING user_id', [id]);
    
    if (result.rowCount === 0) {
      return res.status(404).json({ message: 'ไม่พบผู้ใช้ที่ต้องการลบ' });
    }

    res.status(200).json({ message: 'ลบข้อมูลผู้ใช้สำเร็จ' });
  } catch (err) {
    console.error("เกิดข้อผิดพลาดในการลบข้อมูลผู้ใช้:", err);
    res.status(500).json({ message: 'ไม่สามารถลบข้อมูลผู้ใช้ได้' });
  }
});



// แก้ไขข้อมูลผู้ใช้: ชื่อ, อีเมล, ภาควิชา/หน่วยงาน, บทบาท
app.put('/api/users/:id', async (req, res) => {
  const id = parseInt(req.params.id, 10);
  const user_name = String(req.body.user_name || '').trim();
  const user_email = String(req.body.user_email || '').trim().toLowerCase();
  const department_id = parseInt(req.body.department_id, 10);
  const role_id = parseInt(req.body.role_id, 10);

  if (!id) return res.status(400).json({ error: 'รหัสผู้ใช้ไม่ถูกต้อง' });
  if (!user_name) return res.status(400).json({ error: 'กรุณากรอกชื่อผู้ใช้งาน' });
  if (!EMAIL_RE.test(user_email)) return res.status(400).json({ error: 'รูปแบบอีเมลไม่ถูกต้อง' });
  if (!department_id) return res.status(400).json({ error: 'กรุณาเลือกภาควิชา/หน่วยงาน' });
  if (!role_id) return res.status(400).json({ error: 'กรุณาเลือกบทบาท' });

  const client = await pool.connect();
  try {
    const t = await client.query('SELECT user_id, role_id FROM users WHERE user_id = $1', [id]);
    if (t.rowCount === 0) return res.status(404).json({ error: 'ไม่พบผู้ใช้ที่ต้องการแก้ไข' });
    const target = t.rows[0];
    const isSelf = String(target.user_id) === String(req.user.id);

    if (isSelf && String(role_id) !== String(target.role_id)) {
      return res.status(403).json({ error: 'ไม่สามารถเปลี่ยนบทบาทของตนเองได้' });
    }
    if (req.user.role === ROLES.FACULTY_STAFF &&
        (String(role_id) === ROLES.ADMIN || String(target.role_id) === ROLES.ADMIN)) {
      return res.status(403).json({ error: 'เจ้าหน้าที่ประจำคณะไม่สามารถกำหนดหรือแก้ไขผู้ใช้ที่เป็นแอดมินได้' });
    }

    const [roleOk, deptOk, dup] = await Promise.all([
      client.query('SELECT 1 FROM role WHERE role_id = $1', [role_id]),
      client.query('SELECT 1 FROM department WHERE department_id = $1', [department_id]),
      client.query('SELECT 1 FROM users WHERE LOWER(TRIM(user_email)) = $1 AND user_id <> $2', [user_email, id]),
    ]);
    if (roleOk.rowCount === 0) return res.status(400).json({ error: 'ไม่พบบทบาทที่เลือก' });
    if (deptOk.rowCount === 0) return res.status(400).json({ error: 'ไม่พบภาควิชา/หน่วยงานที่เลือก' });
    if (dup.rowCount > 0) return res.status(409).json({ error: `อีเมล ${user_email} มีอยู่ในระบบแล้ว` });

    await client.query('BEGIN');
    await client.query(
      'UPDATE users SET user_name = $1, user_email = $2, department_id = $3, role_id = $4 WHERE user_id = $5',
      [user_name, user_email, department_id, role_id, id]
    );
    await client.query('UPDATE userrole SET role_id = $1 WHERE user_id = $2', [role_id, id]);
    await client.query('COMMIT');

    const updated = await client.query(`
      SELECT u.user_id, u.user_name, u.user_email, u.department_id, d.department_name, u.role_id, r.role_name
      FROM users u
      LEFT JOIN department d ON u.department_id = d.department_id
      LEFT JOIN role r ON u.role_id = r.role_id
      WHERE u.user_id = $1
    `, [id]);
    res.json({ message: 'บันทึกข้อมูลผู้ใช้สำเร็จ', user: updated.rows[0] });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('Error updating user:', err);
    if (err.code === '23505') {
      return res.status(409).json({ error: `อีเมล ${user_email} มีอยู่ในระบบแล้ว` });
    }
    res.status(500).json({ error: 'ไม่สามารถบันทึกข้อมูลผู้ใช้ได้' });
  } finally {
    client.release();
  }
});

app.put('/api/users/:id/role', async (req, res) => {
  const id = parseInt(req.params.id, 10);
  const role_id = parseInt(req.body.role_id, 10);

  if (!id) {
    return res.status(400).json({ message: 'รหัสผู้ใช้ไม่ถูกต้อง' });
  }
  if (!role_id) {
    return res.status(400).json({ message: 'กรุณาระบุ role_id' });
  }

  const client = await pool.connect();

  try {
    const userResult = await client.query('SELECT user_id, role_id FROM users WHERE user_id = $1', [id]);

    if (userResult.rowCount === 0) {
      return res.status(404).json({ message: 'ไม่พบผู้ใช้ที่ต้องการแก้ไข' });
    }

    const roleExists = await client.query('SELECT 1 FROM role WHERE role_id = $1', [role_id]);
    if (roleExists.rowCount === 0) {
      return res.status(400).json({ message: 'ไม่พบบทบาทที่เลือก' });
    }

    const target = userResult.rows[0];
    if (String(target.user_id) === String(req.user.id)) {
      return res.status(403).json({ message: 'ไม่สามารถเปลี่ยนบทบาทของตนเองได้' });
    }
    if (req.user.role === ROLES.FACULTY_STAFF &&
        (String(role_id) === ROLES.ADMIN || String(target.role_id) === ROLES.ADMIN)) {
      return res.status(403).json({ message: 'เจ้าหน้าที่ประจำคณะไม่สามารถกำหนดหรือแก้ไขบทบาทแอดมินได้' });
    }

    const updateQuery = 'UPDATE users SET role_id = $1 WHERE user_id = $2 RETURNING user_id, role_id';
    const result = await client.query(updateQuery, [role_id, id]);

    res.status(200).json({ 
      message: 'อัปเดตบทบาทผู้ใช้สำเร็จ',
      user: result.rows[0]
    });
  } catch (err) {
    console.error("เกิดข้อผิดพลาดในการอัปเดตบทบาทผู้ใช้:", err);
    res.status(500).json({ message: 'ไม่สามารถอัปเดตบทบาทผู้ใช้ได้' });
  } finally {
    client.release();
  }
});


// API สำหรับดึงข้อมูลบทบาททั้งหมด
app.get('/api/role', async (req, res) => {
  try {
    const result = await pool.query('SELECT * FROM role');
    res.json(result.rows);
  } catch (err) {
    console.error('Error fetching roles:', err);
    res.status(500).send('Server Error');
  }
});


//***********************Login************************* */

//const ldapAuth = new LdapAuth('10.252.92.100', 389, 'dc=kmitl,dc=ac,dc=th'); 
// โหมด local: ไม่ต่อ LDAP ใช้อีเมลที่มีอยู่ในตาราง users ล็อกอินได้เลย
async function localLogin(req, res) {
  const { username, password } = req.body;

  if (!username || typeof password !== 'string' || !password.trim()) {
    return res.status(400).json({ message: 'Username and password are required' });
  }
  if (config.localLoginPassword && password !== config.localLoginPassword) {
    return res.status(401).json({ message: 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง (local mode)' });
  }

  try {
    const result = await pool.query(
      'SELECT user_id, user_name, department_id, role_id FROM users WHERE LOWER(TRIM(user_email)) = LOWER(TRIM($1)) ORDER BY user_id LIMIT 1',
      [username.trim()]
    );

    if (result.rowCount === 0) {
      return res.status(403).json({ message: 'ไม่พบอีเมลนี้ในตาราง users (local mode)' });
    }

    const dbUser = result.rows[0];
    console.log(`[local mode] login as ${username} (role ${dbUser.role_id})`);
    res.json({
      token: signToken(dbUser),
      roleId: dbUser.role_id,
      user_name: dbUser.user_name,
      department_id: dbUser.department_id
    });
  } catch (error) {
    console.error('Error:', error);
    res.status(500).json({ message: 'เกิดข้อผิดพลาดในระบบ' });
  }
}

app.get('/api/app-mode', (req, res) => {
  res.json({ mode: config.APP_MODE });
});

app.post('/api/login', async (req, res) => {
  if (config.isLocal) {
    return localLogin(req, res);
  }

  const ldapAuth = new LdapAuth(config.ldap.host, config.ldap.port, config.ldap.baseDn); 
  const { username, password } = req.body;

  if (!username || typeof password !== 'string' || !password.trim()) {
    return res.status(400).json({ message: 'Username and password are required' });
  }

  try {
    const isAuthenticated = await ldapAuth.authenticate(username, password);

    if (isAuthenticated) {
      const userInfo = await ldapAuth.getUserInfo(username);

      // ตรวจสอบสิทธิ์ในฐานข้อมูล โดยใช้ email จาก LDAP
      const result = await pool.query(
        `SELECT user_id, user_name, department_id, role_id FROM users
         WHERE LOWER(TRIM(user_email)) = LOWER(TRIM($1)) ORDER BY user_id LIMIT 1`,
        [userInfo.mail]
      );

      if (result.rowCount === 0) {
        return res.status(403).json({ message: 'ไม่มีสิทธิ์ในการเข้าสู่ระบบ' });
      }

      const dbUser = result.rows[0];

      const token = signToken(dbUser);

      res.json({
        token: token,
        roleId: dbUser.role_id,
        user_name: dbUser.user_name,
        department_id: dbUser.department_id
      });
    } else {
      res.status(401).json({
        message: 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง'
      });
    }
  } catch (error) {
    console.error('Error:', error);
    res.status(500).json({
      message: 'เกิดข้อผิดพลาดในการเข้าสู่ระบบ'
    });
  }
  finally
  {
    if (ldapAuth && typeof ldapAuth.close === 'function') {
      await ldapAuth.close(); // เรียกใช้เมธอด close() เพื่อปิด Connection
    }
  }
});











//****************************

// app.get("/api/department-assets", async (req, res) => {
//   try {
//     const result = await pool.query(
//       `SELECT 
//           d.department_id, 
//           ma.fiscal_year, 
//           ma.budget_type, 
//           SUM(ma.budget_limit) as budget_limit
//         FROM mainasset ma
//         JOIN department d ON ma.department_id = d.department_id  -- สมมติว่าใช้ department_id
//         GROUP BY d.department_id, ma.fiscal_year, ma.budget_type
//         ORDER BY ma.fiscal_year;`
//             );

//     res.json(result.rows);
//   } catch (error) {
//     console.error("Database error:", error);
//     res.status(500).json({ error: "เกิดข้อผิดพลาดในการดึงข้อมูล" });
//   }
// });


// app.get("/api/status-summary", async (req, res) => {
//   try {
//     const result = await pool.query(
//       `SELECT status, fiscal_year, COUNT(*) as count 
//       FROM mainasset 
//       GROUP BY status, fiscal_year 
//       ORDER BY fiscal_year;`
//     );

//     // จัดกลุ่มข้อมูลโดยแบ่งตามปีงบประมาณ (fiscal_year)
//     const groupedData = {};
//     result.rows.forEach(row => {
//       const { fiscal_year, status, count } = row;
//       if (!groupedData[fiscal_year]) {
//         groupedData[fiscal_year] = {
//           labels: [],
//           data: [],
//         };
//       }
//       groupedData[fiscal_year].labels.push(status);
//       groupedData[fiscal_year].data.push(parseInt(count));
//     });

//     // สร้างโครงสร้างข้อมูลสำหรับส่งไปยัง Frontend
//     const responseData = Object.keys(groupedData).map(year => ({
//       fiscal_year: year,
//       labels: groupedData[year].labels,
//       datasets: [{
//         data: groupedData[year].data,
//         backgroundColor: ["#FF6384", "#36A2EB", "#FFCE56", "#4BC0C0", "#9966FF"],
//       }]
//     }));

//     res.json(responseData);
//   } catch (error) {
//     console.error("Database error:", error);
//     res.status(500).json({ error: "เกิดข้อผิดพลาดในการดึงข้อมูล" });
//   }
// });




// app.get("/api/mainasset-dash", async (req, res) => {
//   try {
//     const { department, budgetType, year } = req.query;

//     let query = `
//       SELECT d.department_name AS department, m.budget_type, m.fiscal_year, SUM(m.budget_limit) AS total_budget
//       FROM mainasset m
//       JOIN department d ON m.department_id = d.department_id
//       WHERE 1=1
//     `;

//     let params = [];

//     if (department) {
//       query += ` AND d.department_name = $${params.length + 1}`;
//       params.push(department);
//     }
//     if (budgetType) {
//       query += ` AND m.budget_type = $${params.length + 1}`;
//       params.push(budgetType);
//     }
//     if (year) {
//       query += ` AND m.fiscal_year = $${params.length + 1}`;
//       params.push(year);
//     }

//     query += " GROUP BY d.department_name, m.budget_type, m.fiscal_year ORDER BY m.fiscal_year";

//     const result = await pool.query(query, params);

//     // 🔹 ห่อข้อมูลที่ส่งกลับด้วย `departmentDetails`
//     res.json({ departmentDetails: result.rows });
//   } catch (err) {
//     console.error(err);
//     res.status(500).json({ error: "เกิดข้อผิดพลาดในระบบ" });
//   }
// });


//************************************************Home***************************************************************** */

// แหล่งเงินที่แสดงในตัวกรองหน้าแรกเสมอ (รวมกับค่าที่มีอยู่จริงในฐานข้อมูล)
const DEFAULT_FUND_TYPES = ['เงินงบประมาณ', 'เงินรายได้', 'เงินสะสมคลัง'];
const DEFAULT_ASSET_STATUSES = ['ปกติ', 'ส่งซ่อม', 'ชำรุด', 'บริจาค/โอน', 'รับโอน', 'จำหน่าย'];

const uniqueMerge = (base, extra) => {
  const out = [...base];
  extra.forEach((v) => {
    if (v !== null && v !== undefined && v !== '' && !out.includes(v)) out.push(v);
  });
  return out;
};

app.get('/api/getData', async (req, res) => {
  try {
    const departmentResult = await pool.query(
      'SELECT department_id, department_name FROM department ORDER BY department_id'
    );
    const departmentList = departmentResult.rows;
    const departments = departmentList.map((row) => row.department_name);

    // รายการครุภัณฑ์ทั้งหมด (หน้าเว็บใช้กรองและสร้างกราฟ)
    const assetResult = await pool.query(`
      SELECT ma.main_asset_id, ma.department_id, d.department_name,
             ma.budget_type, ma.fiscal_year, ma.status, ma.budget_limit
      FROM mainasset ma
      JOIN department d ON ma.department_id = d.department_id
      WHERE ($1::int IS NULL OR ma.department_id = $1::int)  -- เจ้าหน้าที่ภาควิชา: เฉพาะภาควิชาตนเอง
      ORDER BY ma.fiscal_year
    `, [scopedDepartment(req.user)]);
    const assets = assetResult.rows.map((row) => ({
      ...row,
      status: row.status && row.status.trim() ? row.status : 'ไม่ระบุ',
      fiscal_year: row.fiscal_year != null ? String(row.fiscal_year) : '',
      budget_limit: Number(row.budget_limit) || 0,
    }));

    const years = Array.from(new Set(assets.map((a) => a.fiscal_year))).filter(Boolean).sort();
    const fundTypes = uniqueMerge(DEFAULT_FUND_TYPES, assets.map((a) => a.budget_type));
    const assetStatuses = uniqueMerge(DEFAULT_ASSET_STATUSES, assets.map((a) => a.status));

    // โครงสร้างเดิม (เผื่อมีส่วนอื่นใช้งานอยู่)
    const departmentDetails = {};
    departments.forEach((dept) => {
      departmentDetails[dept] = {};
      fundTypes.forEach((fund) => {
        departmentDetails[dept][fund] = {};
        years.forEach((year) => {
          departmentDetails[dept][fund][year] = assets
            .filter((a) => a.department_name === dept && a.budget_type === fund && a.fiscal_year === year)
            .map((a) => a.budget_limit);
        });
      });
    });

    const statusSummaryByDepartment = {};
    assetStatuses.forEach((status) => {
      statusSummaryByDepartment[status] = {};
      departments.forEach((dept) => {
        statusSummaryByDepartment[status][dept] = assets.filter(
          (a) => a.status === status && a.department_name === dept
        ).length;
      });
    });

    res.json({
      departments,
      departmentList,
      fundTypes,
      years,
      assetStatuses,
      assets,
      departmentDetails,
      statusSummaryByDepartment,
    });
  } catch (err) {
    console.error(err);
    res.status(500).send('Server error');
  }
});

// สำรองข้อมูล (ฐานข้อมูล / ฐานข้อมูล+รูปภาพ)
require('./backup').registerBackupRoutes(app, { uploadDir: UPLOAD_DIR });

// เส้นทางที่ไม่มีอยู่
app.use('/api', (req, res) => res.status(404).json({ error: 'ไม่พบเส้นทางที่ร้องขอ' }));

// จัดการ error ที่หลุดมาจาก middleware (เช่น ไฟล์ใหญ่เกิน / ไม่ใช่รูปภาพ) ให้ตอบเป็น JSON ไม่เปิดเผยรายละเอียดภายใน
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  if (err instanceof multer.MulterError) {
    const msg = err.code === 'LIMIT_FILE_SIZE' ? 'ไฟล์รูปภาพต้องไม่เกิน 5MB' : (err.field || err.message);
    return res.status(400).json({ error: msg });
  }
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'รูปแบบข้อมูล JSON ไม่ถูกต้อง' });
  }
  if (err.type === 'entity.too.large') {
    return res.status(413).json({ error: 'ข้อมูลมีขนาดใหญ่เกินไป' });
  }
  console.error('Unhandled error:', err);
  res.status(500).json({ error: 'เกิดข้อผิดพลาดในระบบ' });
});

app.listen(PORT, () => {
  console.log(`Server is running on http://localhost:${PORT}`);
});

// ปิด LDAP Connection เมื่อเซิร์ฟเวอร์หยุดทำงาน
process.on('SIGTERM', () => {
  pool.end().finally(() => process.exit(0));
});