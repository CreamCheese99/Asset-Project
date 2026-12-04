// คำนวณข้อมูลกราฟหน้า Dashboard จากรายการครุภัณฑ์ (assets) ที่ได้จาก /api/getData
// แต่ละแถว: { department_id, department_name, budget_type, fiscal_year, status, budget_limit }

// ชุดสีสำหรับแยกกลุ่ม (ภาควิชา, แหล่งเงิน) 8 สี เรียงลำดับคงที่
// ผ่านการตรวจความต่างของสีสำหรับผู้มีภาวะตาบอดสี (adjacent CVD ΔE >= 9) และไม่มีโทนดำ/เทา
const PALETTE = [
  "#2a78d6", // น้ำเงิน
  "#eb6834", // ส้ม
  "#1baf7a", // เขียวน้ำทะเล
  "#eda100", // เหลือง
  "#e87ba4", // ชมพู
  "#008300", // เขียว
  "#6250d6", // ม่วง
  "#e34948", // แดง
];

// สีคงที่ตามลำดับของรายการเต็ม เพื่อให้สีไม่เปลี่ยนเมื่อกรองข้อมูล
export const colorFor = (name, fullList = []) => {
  const idx = fullList.indexOf(name);
  return PALETTE[(idx >= 0 ? idx : fullList.length) % PALETTE.length];
};

// สีประจำสภาพการใช้งานครุภัณฑ์ (ปกติ = เขียว)
export const STATUS_COLORS = {
  "ปกติ": "#27ae60",
  "ส่งซ่อม": "#f39c12",
  "ชำรุด": "#e74c3c",
  "บริจาค/โอน": "#3498db",
  "รับโอน": "#9b59b6",
  "จำหน่าย": "#7f8c8d",
  "ไม่ระบุ": "#bdc3c7",
};

const statusColor = (status, statuses) => STATUS_COLORS[status] || colorFor(status, statuses);

const toList = (csv) => (csv ? csv.split(",").filter(Boolean) : []);

export const parseYearRange = (yearInput) => {
  if (!yearInput) return null;
  const parts = String(yearInput).split("-").map((y) => parseInt(y.trim(), 10));
  const start = parts[0];
  const end = parts.length > 1 && !isNaN(parts[1]) ? parts[1] : start;
  if (isNaN(start)) return null;
  return { start: Math.min(start, end), end: Math.max(start, end) };
};

export const filterAssets = (assets, filters) => {
  const depts = toList(filters.department);
  const funds = toList(filters.fund);
  const statuses = toList(filters.assetStatus);
  const yearRange = parseYearRange(filters.year);

  return assets.filter((a) => {
    if (depts.length && !depts.includes(a.department_name)) return false;
    if (funds.length && !funds.includes(a.budget_type)) return false;
    if (statuses.length && !statuses.includes(a.status)) return false;
    if (yearRange) {
      const y = parseInt(a.fiscal_year, 10);
      if (isNaN(y) || y < yearRange.start || y > yearRange.end) return false;
    }
    return true;
  });
};

const sortedYears = (assets) =>
  Array.from(new Set(assets.map((a) => String(a.fiscal_year)))).sort();

// กราฟแท่ง: ผลรวม budget_limit แยกตามปี และแยกชุดข้อมูลตาม groupKey
const sumByYear = (assets, groupKey, fullList) => {
  const years = sortedYears(assets);
  const groups = Array.from(new Set(assets.map((a) => a[groupKey])));
  groups.sort((a, b) => fullList.indexOf(a) - fullList.indexOf(b));

  const datasets = groups.map((group) => {
    const color = colorFor(group, fullList);
    return {
      label: group,
      data: years.map((year) =>
        assets
          .filter((a) => a[groupKey] === group && String(a.fiscal_year) === year)
          .reduce((sum, a) => sum + (Number(a.budget_limit) || 0), 0)
      ),
      backgroundColor: color,          // สีทึบ (เดิมโปร่ง 70% ทำให้สีหม่น)
      borderColor: "#ffffff",          // เส้นขาว 2px คั่นระหว่างแท่ง
      borderRadius: 4,                 // มุมมนด้านบนของแท่ง
      borderWidth: 2,
    };
  });

  return { labels: years, datasets };
};

export const fundPerYear = (assets, fundTypes) => sumByYear(assets, "budget_type", fundTypes);

export const departmentPerYear = (assets, departments) =>
  sumByYear(assets, "department_name", departments);

// กราฟวงกลม: จำนวนครุภัณฑ์แยกตาม key
const countBy = (assets, key, fullList, colorOf = colorFor) => {
  const counts = {};
  assets.forEach((a) => {
    counts[a[key]] = (counts[a[key]] || 0) + 1;
  });
  const labels = Object.keys(counts).sort((a, b) => fullList.indexOf(a) - fullList.indexOf(b));
  const colors = labels.map((l) => colorOf(l, fullList));
  return {
    labels,
    datasets: [
      {
        data: labels.map((l) => counts[l]),
        backgroundColor: colors,
        borderColor: "#ffffff",
        borderWidth: 2,
      },
    ],
  };
};

export const statusSummary = (assets, statuses) =>
  countBy(assets, "status", statuses, statusColor);

// กราฟวงกลมแยกตามสถานะ แสดงสัดส่วนของแต่ละภาควิชา
export const statusByDepartmentCharts = (assets, statuses, departments) => {
  const present = Array.from(new Set(assets.map((a) => a.status)));
  present.sort((a, b) => statuses.indexOf(a) - statuses.indexOf(b));
  return present.map((status) => {
    const rows = assets.filter((a) => a.status === status);
    return {
      title: status,
      totalValue: rows.length,
      data: countBy(rows, "department_name", departments),
    };
  });
};
