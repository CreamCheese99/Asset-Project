import React, { useRef, useState } from "react";
import { FaFileImport, FaDownload, FaTimes } from "react-icons/fa";
import API from "../API";

// นำเข้าข้อมูลอาจารย์จากไฟล์ CSV (UTF-8) — บทบาทถูกกำหนดเป็น "อาจารย์" เสมอ (server บังคับอีกชั้น)
// คอลัมน์: ชื่อผู้ใช้งาน, อีเมล, ภาควิชา/หน่วยงาน (ใส่ชื่อหรือรหัสภาควิชาก็ได้)

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAX_ROWS = 500;
const TEMPLATE_HEADER = ["ชื่อผู้ใช้งาน", "อีเมล", "ภาควิชา/หน่วยงาน"];

// แยก CSV แบบรองรับเครื่องหมายคำพูด ("a,b"), "" ภายในคำพูด, และ BOM
const parseCsv = (text) => {
  const rows = [];
  let row = [];
  let field = "";
  let quoted = false;
  const src = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") { row.push(field); field = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && src[i + 1] === "\n") i++;
      row.push(field); rows.push(row); row = []; field = "";
    } else field += c;
  }
  if (field !== "" || row.length) { row.push(field); rows.push(row); }
  return rows;
};

const isHeaderRow = (cells) => {
  const joined = cells.join(" ").toLowerCase();
  return joined.includes("อีเมล") || joined.includes("email");
};

const TeacherImport = ({ department, users, onImported, onClose }) => {
  const fileRef = useRef(null);
  const [fileName, setFileName] = useState("");
  const [rows, setRows] = useState([]); // แถวที่อ่านจากไฟล์ พร้อมผลตรวจสอบ
  const [importing, setImporting] = useState(false);
  const [result, setResult] = useState(null);

  const findDept = (key) => {
    const k = key.trim().toLowerCase();
    return department.find(
      (d) => String(d.department_id) === k || String(d.department_name).trim().toLowerCase() === k
    );
  };

  const downloadTemplate = () => {
    const example = ["นายตัวอย่าง ใจดี", "example@kmitl.ac.th", department[0]?.department_name || ""];
    const csv = [TEMPLATE_HEADER, example]
      .map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(","))
      .join("\r\n");
    // ใส่ BOM เพื่อให้ Excel เปิดภาษาไทยได้ถูกต้อง
    const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "teacher-import-template.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleFile = async (e) => {
    const file = e.target.files?.[0];
    setResult(null);
    if (!file) return;
    setFileName(file.name);

    const text = await file.text();
    let parsed = parseCsv(text).map((cells, i) => ({ line: i + 1, cells }));
    parsed = parsed.filter((r) => r.cells.some((c) => c.trim() !== ""));
    if (parsed.length && isHeaderRow(parsed[0].cells)) parsed = parsed.slice(1);

    if (parsed.length > MAX_ROWS) {
      alert(`นำเข้าได้ครั้งละไม่เกิน ${MAX_ROWS} รายการ (ไฟล์นี้มี ${parsed.length} รายการ)`);
      setRows([]);
      return;
    }

    const existing = new Set(users.map((u) => (u.user_email || "").trim().toLowerCase()));
    const seen = new Set();
    setRows(
      parsed.map(({ line, cells }) => {
        const user_name = (cells[0] || "").trim();
        const user_email = (cells[1] || "").trim().toLowerCase();
        const deptKey = (cells[2] || "").trim();
        const dept = deptKey ? findDept(deptKey) : null;
        let error = "";
        if (!user_name) error = "ไม่มีชื่อผู้ใช้งาน";
        else if (!EMAIL_RE.test(user_email)) error = "รูปแบบอีเมลไม่ถูกต้อง";
        else if (!deptKey) error = "ไม่ได้ระบุภาควิชา/หน่วยงาน";
        else if (!dept) error = `ไม่พบภาควิชา/หน่วยงาน "${deptKey}"`;
        else if (existing.has(user_email)) error = "อีเมลนี้มีอยู่ในระบบแล้ว";
        else if (seen.has(user_email)) error = "อีเมลซ้ำในไฟล์";
        if (!error) seen.add(user_email);
        return { line, user_name, user_email, deptKey, dept, error };
      })
    );
  };

  const validRows = rows.filter((r) => !r.error);

  const handleImport = async () => {
    if (validRows.length === 0) return;
    if (!window.confirm(`ยืนยันนำเข้าข้อมูลอาจารย์ ${validRows.length} รายการ ในบทบาท "อาจารย์"?`)) return;
    setImporting(true);
    try {
      const res = await API.post("/users/import", {
        users: validRows.map((r) => ({
          row: r.line,
          user_name: r.user_name,
          user_email: r.user_email,
          department: String(r.dept.department_id),
        })),
      });
      const { created = [], skipped = [] } = res.data || {};
      onImported(created);
      setResult({ created: created.length, skipped });
      setRows([]);
      setFileName("");
      if (fileRef.current) fileRef.current.value = "";
    } catch (err) {
      console.error("เกิดข้อผิดพลาดในการนำเข้าข้อมูลอาจารย์:", err);
      alert(err.response?.data?.error || "ไม่สามารถนำเข้าข้อมูลอาจารย์ได้");
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="fixed top-0 left-0 z-10 w-full h-full bg-gray-500 bg-opacity-50 flex justify-center items-center">
      <div className="bg-white p-6 rounded-xl shadow-md w-11/12 max-w-4xl max-h-[90vh] flex flex-col">
        <div className="flex justify-between items-start mb-3">
          <div>
            <h3 className="text-lg font-semibold">นำเข้าข้อมูลอาจารย์</h3>
            <p className="text-sm text-gray-600">
              ผู้ใช้ที่นำเข้าทั้งหมดจะได้รับบทบาท <b>อาจารย์</b> (ดูข้อมูลได้อย่างเดียว เฉพาะพัสดุของภาควิชาตนเอง)
            </p>
          </div>
          <button onClick={onClose} className="text-gray-500 hover:text-gray-700 p-1" title="ปิด">
            <FaTimes />
          </button>
        </div>

        <div className="rounded-lg bg-gray-50 border p-3 text-sm text-gray-700 mb-3">
          ไฟล์ CSV (UTF-8) มี 3 คอลัมน์ตามลำดับ: <b>ชื่อผู้ใช้งาน</b>, <b>อีเมล</b>, <b>ภาควิชา/หน่วยงาน</b> (ชื่อหรือรหัส)
          แถวแรกเป็นหัวตารางได้ — จาก Excel ให้บันทึกเป็น “CSV UTF-8”
          <button
            onClick={downloadTemplate}
            className="ml-2 inline-flex items-center text-blue-600 hover:underline"
          >
            <FaDownload className="mr-1" /> ดาวน์โหลดไฟล์ตัวอย่าง
          </button>
        </div>

        <label className="inline-flex items-center self-start bg-gray-100 hover:bg-gray-200 border rounded-lg px-4 py-2 cursor-pointer mb-3">
          <FaFileImport className="mr-2" />
          {fileName || "เลือกไฟล์ CSV"}
          <input ref={fileRef} type="file" accept=".csv,text/csv" className="hidden" onChange={handleFile} />
        </label>

        {result && (
          <div className="rounded-lg border border-green-300 bg-green-50 p-3 text-sm text-green-800 mb-3">
            นำเข้าสำเร็จ {result.created} รายการ
            {result.skipped.length > 0 && (
              <ul className="mt-1 text-red-700 list-disc list-inside">
                {result.skipped.map((s) => (
                  <li key={`${s.row}-${s.user_email}`}>แถว {s.row} ({s.user_email || "-"}): {s.reason}</li>
                ))}
              </ul>
            )}
          </div>
        )}

        {rows.length > 0 && (
          <>
            <p className="text-sm mb-2">
              พบ {rows.length} รายการ — นำเข้าได้ <b className="text-green-700">{validRows.length}</b>
              {rows.length - validRows.length > 0 && (
                <>, ข้าม <b className="text-red-600">{rows.length - validRows.length}</b></>
              )}
            </p>
            <div className="overflow-auto border rounded-lg flex-1 min-h-0">
              <table className="w-full text-sm">
                <thead className="bg-gray-100 sticky top-0">
                  <tr className="text-left text-gray-600">
                    <th className="px-2 py-1">แถว</th>
                    <th className="px-2 py-1">ชื่อผู้ใช้งาน</th>
                    <th className="px-2 py-1">อีเมล</th>
                    <th className="px-2 py-1">ภาควิชา/หน่วยงาน</th>
                    <th className="px-2 py-1">สถานะ</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.line} className={`border-t ${r.error ? "bg-red-50" : ""}`}>
                      <td className="px-2 py-1">{r.line}</td>
                      <td className="px-2 py-1">{r.user_name || "-"}</td>
                      <td className="px-2 py-1">{r.user_email || "-"}</td>
                      <td className="px-2 py-1">{r.dept?.department_name || r.deptKey || "-"}</td>
                      <td className={`px-2 py-1 ${r.error ? "text-red-600" : "text-green-700"}`}>
                        {r.error || "พร้อมนำเข้า"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}

        <div className="flex justify-end space-x-4 mt-4">
          <button onClick={onClose} className="bg-gray-400 text-white px-4 py-2 rounded-xl">
            ปิด
          </button>
          <button
            onClick={handleImport}
            disabled={importing || validRows.length === 0}
            className="bg-blue-500 text-white px-4 py-2 rounded-xl disabled:opacity-50"
          >
            {importing ? "กำลังนำเข้า..." : `นำเข้า ${validRows.length} รายการ`}
          </button>
        </div>
      </div>
    </div>
  );
};

export default TeacherImport;
