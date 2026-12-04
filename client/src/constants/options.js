// ตัวเลือกที่ใช้ร่วมกันระหว่างหน้าเพิ่ม / แก้ไข / ค้นหา ข้อมูลพัสดุ

export const DEPARTMENT_LABEL = "ภาควิชา/หน่วยงาน";
export const CONDITION_LABEL = "สภาพการใช้งานครุภัณฑ์";

// สภาพการใช้งานครุภัณฑ์ (mainasset.status)
export const CONDITION_OPTIONS = [
  "ปกติ",
  "ส่งซ่อม",
  "ชำรุด",
  "บริจาค/โอน",
  "รับโอน",
  "จำหน่าย",
];

// สภาพการใช้งานของพัสดุย่อย (subasset.status) ใช้ชุดเดียวกับพัสดุหลัก
// (ช่อง "การใช้งาน" ของพัสดุหลักถูกเอาออกแล้ว: mainasset.usage = status เสมอ)
export const USAGE_OPTIONS = CONDITION_OPTIONS;

// หัวคอลัมน์แบบย่อของสภาพการใช้งานครุภัณฑ์ในตาราง/PDF
export const CONDITION_COLUMN = "สภาพฯ";

// ประเภทเงิน / แหล่งเงิน (mainasset.budget_type)
export const BUDGET_TYPE_OPTIONS = [
  "เงินรายได้",
  "เงินงบประมาณ",
  "เงินสะสมคลัง",
];

export const COUNTING_UNIT_OPTIONS = [
  "เครื่อง",
  "เตียง",
  "แผ่น",
  "โหล",
  "ใบ",
  "คัน",
  "ขด",
  "ชุด",
  "ตัว",
  "ตู้",
  "บาน",
  "ผืน",
  "ระบบ",
  "หลัง",
];

// คืนรายการตัวเลือก โดยรวมค่าปัจจุบันไว้ด้วยหากไม่อยู่ในรายการ
// (เช่น ข้อมูลเก่าที่บันทึกเป็น "เงินกันเหลือบปี") เพื่อให้หน้าแก้ไขแสดงค่าเดิมได้
export const withCurrent = (options, current) =>
  current && !options.includes(current) ? [current, ...options] : options;

// สิทธิ์ผู้ใช้ (ตาม role_id ในตาราง role)
// 1 ผู้บริหาร, 2 แอดมิน, 3 เจ้าหน้าที่ประจำคณะ, 4 เจ้าหน้าที่ภาควิชา, 5 อาจารย์
export const ROLE_FACULTY_STAFF = "3";
export const ROLE_DEPARTMENT_STAFF = "4";
export const ROLE_TEACHER = "5";

// ผู้ที่เพิ่ม/แก้ไขข้อมูลครุภัณฑ์ได้: เจ้าหน้าที่ประจำคณะ (ทุกภาควิชา) และเจ้าหน้าที่ภาควิชา (เฉพาะภาควิชาตนเอง)
export const ASSET_EDITOR_ROLES = [ROLE_FACULTY_STAFF, ROLE_DEPARTMENT_STAFF];
export const canEditAssets = (roleId = localStorage.getItem("roleId")) =>
  ASSET_EDITOR_ROLES.includes(String(roleId));

export const getUserContext = () => ({
  roleId: localStorage.getItem("roleId"),
  departmentId: localStorage.getItem("departmentId"),
  userName: localStorage.getItem("userName"),
});

// เจ้าหน้าที่ภาควิชา: เห็น/กรอกข้อมูลได้เฉพาะภาควิชาของตนเอง
export const isDepartmentStaff = () =>
  localStorage.getItem("roleId") === ROLE_DEPARTMENT_STAFF;

// เจ้าหน้าที่ภาควิชาและอาจารย์: เห็นข้อมูลได้เฉพาะภาควิชาของตนเอง (อาจารย์ดูได้อย่างเดียว)
export const DEPARTMENT_SCOPED_ROLES = [ROLE_DEPARTMENT_STAFF, ROLE_TEACHER];
export const isDepartmentScoped = () =>
  DEPARTMENT_SCOPED_ROLES.includes(localStorage.getItem("roleId"));
