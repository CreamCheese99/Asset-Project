import { useState } from "react";
import { FaDatabase, FaFileArchive, FaDownload } from "react-icons/fa";
import API from "../API";

// สำรองข้อมูล: แอดมินและเจ้าหน้าที่ประจำคณะ (server ตรวจสิทธิ์ซ้ำ)
const OPTIONS = [
  {
    key: "database",
    icon: FaDatabase,
    title: "สำรองฐานข้อมูล",
    detail: "ข้อมูลครุภัณฑ์ พัสดุย่อย ผู้ใช้งาน ภาควิชา และประเภทสินทรัพย์ทั้งหมด (ไม่รวมรูปภาพ)",
    file: "ไฟล์ .dump",
    fallbackName: "assets.dump",
  },
  {
    key: "full",
    icon: FaFileArchive,
    title: "สำรองทั้งระบบ",
    detail: "ฐานข้อมูลและรูปภาพที่อัปโหลดทั้งหมด ใช้ย้ายหรือติดตั้งระบบบนเครื่องใหม่ได้",
    file: "ไฟล์ .tar.gz (อาจใช้เวลาสักครู่)",
    fallbackName: "asset-backup.tar.gz",
  },
];

const filenameFrom = (header, fallback) => {
  const m = /filename="?([^";]+)"?/i.exec(header || "");
  return m ? m[1] : fallback;
};

// คำตอบที่ผิดพลาดมาเป็น Blob (เพราะขอแบบ blob) -> อ่านข้อความ error จาก JSON
const errorMessage = async (err) => {
  const data = err.response?.data;
  if (data instanceof Blob) {
    try {
      return JSON.parse(await data.text()).error;
    } catch {
      /* ไม่ใช่ JSON */
    }
  }
  return data?.error;
};

const formatSize = (bytes) =>
  bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;

const Backup = () => {
  const [busy, setBusy] = useState(null); // key ของงานที่กำลังทำ
  const [progress, setProgress] = useState(0);
  const [last, setLast] = useState(null); // ผลการสำรองล่าสุด

  const runBackup = async (opt) => {
    setBusy(opt.key);
    setProgress(0);
    setLast(null);
    try {
      const res = await API.post(`/backup/${opt.key}`, null, {
        responseType: "blob",
        timeout: 0,
        onDownloadProgress: (e) => setProgress(e.loaded),
      });
      const name = filenameFrom(res.headers["content-disposition"], opt.fallbackName);
      const url = URL.createObjectURL(res.data);
      const a = document.createElement("a");
      a.href = url;
      a.download = name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setLast({ name, size: res.data.size, at: new Date() });
    } catch (err) {
      console.error("สำรองข้อมูลไม่สำเร็จ:", err);
      alert((await errorMessage(err)) || "สำรองข้อมูลไม่สำเร็จ");
    } finally {
      setBusy(null);
    }
  };

  return (
    <div style={{ backgroundColor: "#f1f8e9" }} className="min-h-screen font-sans">
      <div className="text-gray-600">
        <p>สำรองข้อมูล &gt; <span className="text-blue-600">สำรองข้อมูลระบบ</span></p>
      </div>
      <div className="container mx-auto p-4">
        <div className="mt-4 bg-white p-6 rounded-xl shadow-md">
          <h2 className="text-2xl font-bold mb-2 text-gray-700">สำรองข้อมูล</h2>
          <p className="text-sm text-gray-600 mb-6">
            ดาวน์โหลดข้อมูลของระบบเก็บไว้ ควรสำรองเป็นประจำและเก็บไฟล์ไว้ในที่ปลอดภัย
            เพราะไฟล์มีข้อมูลผู้ใช้งานและครุภัณฑ์ทั้งหมด
          </p>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {OPTIONS.map((opt) => {
              const Icon = opt.icon;
              const isBusy = busy === opt.key;
              return (
                <div key={opt.key} className="border rounded-xl p-5 flex flex-col">
                  <div className="flex items-center mb-2">
                    <Icon className="text-green-700 mr-2" size={20} />
                    <h3 className="text-lg font-semibold text-gray-700">{opt.title}</h3>
                  </div>
                  <p className="text-sm text-gray-600 flex-1">{opt.detail}</p>
                  <p className="text-xs text-gray-500 mt-2 mb-4">{opt.file}</p>
                  <button
                    onClick={() => runBackup(opt)}
                    disabled={busy !== null}
                    className="self-start flex items-center bg-green-600 text-white px-4 py-2 rounded-full hover:bg-green-700 disabled:opacity-50"
                  >
                    <FaDownload className="mr-2" />
                    {isBusy
                      ? progress > 0
                        ? `กำลังดาวน์โหลด ${formatSize(progress)}...`
                        : "กำลังสำรองข้อมูล..."
                      : "ดาวน์โหลด"}
                  </button>
                </div>
              );
            })}
          </div>

          {last && (
            <div className="mt-6 rounded-lg border border-green-300 bg-green-50 p-3 text-sm text-green-800">
              สำรองข้อมูลสำเร็จ: <b>{last.name}</b> ({formatSize(last.size)}) เมื่อ{" "}
              {last.at.toLocaleString("th-TH")}
            </div>
          )}

          <div className="mt-6 rounded-lg bg-gray-50 border p-3 text-sm text-gray-600">
            <b>การกู้คืนข้อมูล</b> ทำโดยผู้ดูแลเครื่อง server ตามคู่มือใน <code>deploy/README.md</code>
            {" "}(ไฟล์ .tar.gz แตกไว้ในโฟลเดอร์ <code>data/</code> ของเครื่องใหม่ แล้วเปิดระบบ จะกู้คืนให้อัตโนมัติ)
          </div>
        </div>
      </div>
    </div>
  );
};

export default Backup;
