// การแสดงผลตัวเลข/ค่าเงิน (ฐานข้อมูลยังเก็บเป็นตัวเลขล้วนเหมือนเดิม)

// 1234567.5 -> "1,234,567.50"
export const formatMoney = (value) => {
  if (value === null || value === undefined || value === "") return "";
  const num = Number(value);
  if (isNaN(num)) return String(value);
  return num.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
};

// 1234 -> "1,234"
export const formatNumber = (value) => {
  if (value === null || value === undefined || value === "") return "";
  const num = Number(value);
  if (isNaN(num)) return String(value);
  return num.toLocaleString("en-US");
};

// รับค่าที่ผู้ใช้พิมพ์ (อาจมี comma) -> คืนค่าตัวเลขล้วน ทศนิยมไม่เกิน `decimals` ตำแหน่ง
// เช่น "1,234.567" -> "1234.56"
export const parseDecimalInput = (input, decimals = 2) => {
  let raw = String(input ?? "").replace(/,/g, "").replace(/[^\d.]/g, "");
  const firstDot = raw.indexOf(".");
  if (firstDot !== -1) {
    const intPart = raw.slice(0, firstDot);
    const decPart = raw.slice(firstDot + 1).replace(/\./g, "").slice(0, decimals);
    raw = decimals > 0 ? `${intPart}.${decPart}` : intPart;
  }
  return raw;
};

// แสดงค่าระหว่างพิมพ์ โดยใส่ comma ที่ส่วนจำนวนเต็มและคงส่วนทศนิยมตามที่พิมพ์
// เช่น "1234.5" -> "1,234.5"
export const formatDecimalInput = (raw) => {
  if (raw === null || raw === undefined || raw === "") return "";
  const [intPart, decPart] = String(raw).split(".");
  const intFormatted = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return decPart !== undefined ? `${intFormatted}.${decPart}` : intFormatted;
};

// ที่อยู่ไฟล์รูปภาพ อ้างอิงจาก VITE_API_BASE_URL (ตัด /api ท้ายออก)
export const uploadsUrl = (filename) => {
  const base = (import.meta.env.VITE_API_BASE_URL || "").replace(/\/api\/?$/, "");
  return `${base}/uploads/${filename}`;
};
