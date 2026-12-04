import React from "react";
import "../css/AcquisitionInfo.css";
import { BUDGET_TYPE_OPTIONS, withCurrent } from "../constants/options";
import { parseDecimalInput, formatDecimalInput } from "../utils/format";

const AcquisitionInfo = ({ value, onChange }) => {
  // ฟังก์ชันแปลงจาก yyyy-mm-dd → dd/mm/yyyy (แสดงผล)
  const formatDateToDisplay = (isoDate) => {
    if (!isoDate) return "";
    const [year, month, day] = isoDate.split("-");
    return `${day}/${month}/${year}`;
  };

  
  const formatMillionBaht = (num) => {
    if (!num || isNaN(num)) return "";
    const million = parseFloat(num) / 1_000_000;
    return `${million.toFixed(2)} ล้านบาท`;
  };
  

  // เมื่อมีการกรอกค่าใหม่ จะแปลงกลับเป็นตัวเลขเพื่อนำไปใช้ต่อ
  const handleBudgetChange = (input) => {
    const rawValue = parseDecimalInput(input, 2); // ลบ comma, ทศนิยมไม่เกิน 2 ตำแหน่ง
    onChange("budget_limit", rawValue); // ส่งค่าเป็นตัวเลขกลับไปเก็บ
  };

  return (
    <div className="acquisition-container">
      <h3 className="acquisition-title">วิธีการได้มา</h3>
      <div className="grid-2-cols">
        <div>
          <label className="acquisition-label">ปีงบประมาณ</label>
          <input
            type="number"
            className="acquisition-select"
            value={value.fiscal_year || ""}
            onChange={(e) => onChange("fiscal_year", e.target.value)}
            placeholder="กรอกปี พ.ศ"
            min="2500"
            max="2700"
          />
        </div>

        {/* วันที่ตรวจรับ */}
        <div>
          <label className="acquisition-label">วันที่ตรวจรับ</label>
          <input
            type="date"
            className="acquisition-input"
            value={value.date_received || ""}
            onChange={(e) => onChange("date_received", e.target.value)}
          />
          <p className="text-gray-500 text-sm mt-1">
            แสดงผล: {formatDateToDisplay(value.date_received)}
          </p>
        </div>

        <div>
          <label className="acquisition-label">ประเภทเงิน</label>
          <select
            className="acquisition-select"
            value={value.budget_type || ""}
            onChange={(e) => onChange("budget_type", e.target.value)}
          >
            <option value="">-- กรุณาเลือก --</option>
            {withCurrent(BUDGET_TYPE_OPTIONS, value.budget_type).map((opt) => (
              <option key={opt} value={opt}>{opt}</option>
            ))}
          </select>
        </div>

        <div>
          <label className="acquisition-label">วงเงินงบประมาณ (บาท)</label>
          <input
            type="text"
            inputMode="decimal"
            className="acquisition-input"
            value={formatDecimalInput(value.budget_limit)} // แสดงพร้อม comma
            onChange={(e) => handleBudgetChange(e.target.value)} // ส่งค่าเป็นตัวเลขโดยลบจุลภาค
            placeholder="กรอกจำนวนเงิน (บาท)"
          />
          <p className="text-gray-500 text-sm mt-1">
            {formatMillionBaht(value.budget_limit)} {/* แสดงผลเป็นล้านบาท */}
          </p>
        </div>

      </div>
    </div>
  );
};

export default AcquisitionInfo;
