import React, { useState, useEffect } from "react";
import API from "../API";
import { useParams, useNavigate } from "react-router-dom";
import Breadcrumb7 from "../components/Breadcrumb7";
import ActionButtons3 from "../components/ActionButtons3";
import { useImageLightbox } from "../components/ImageLightbox";
import { FaEdit, FaTrash } from "react-icons/fa";
import {
  SubAssetImageFields,
  SubAssetThumbs,
  initialSubImages,
  saveSubAssetImages,
  hasImageChanges,
} from "../components/SubAssetImages";
import {
  DEPARTMENT_LABEL,
  CONDITION_LABEL,
  CONDITION_OPTIONS,
  CONDITION_COLUMN,
  BUDGET_TYPE_OPTIONS,
  COUNTING_UNIT_OPTIONS,
  withCurrent,
  isDepartmentScoped,
  canEditAssets,
} from "../constants/options";
import {
  formatMoney,
  parseDecimalInput,
  formatDecimalInput,
  uploadsUrl,
} from "../utils/format";

const inputClass = (editable) =>
  `w-full border-2 border-blue-100 rounded-xl p-2 ${editable ? "bg-white" : "bg-yellow-100"}`;

// แปลงค่าวันที่จากฐานข้อมูลเป็น yyyy-mm-dd สำหรับ <input type="date">
const toDateInput = (value) => {
  if (!value) return "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const d = new Date(value);
  if (isNaN(d)) return "";
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${mm}-${dd}`;
};

const emptySub = {
  sub_asset_code: "",
  sub_asset_name: "",
  type_sub_asset: "",
  details: "",
  unit_price: "",
  quantity: "",
  counting_unit: "",
  status: "",
  note: "",
};

const EditInfo = () => {
  // id ใน URL = รหัสทรัพย์สินที่บันทึกอยู่ในฐานข้อมูลตอนนี้ (ใช้เรียก API เสมอ)
  // mainAsset.main_asset_id = ค่าในช่องที่กำลังแก้ (อาจเป็นรหัสใหม่ที่ยังไม่บันทึก)
  const { id } = useParams();
  const navigate = useNavigate();
  const roleId = localStorage.getItem("roleId");
  const userDepartmentId = localStorage.getItem("departmentId");
  const staff = isDepartmentScoped();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [dirty, setDirty] = useState(false); // มีการแก้ไขที่ยังไม่บันทึก
  const [saving, setSaving] = useState(false);

  const [mainAsset, setMainAsset] = useState(null);
  const [subAssets, setSubAssets] = useState([]);

  const [departments, setDepartments] = useState([]);
  const [assetTypes, setAssetTypes] = useState([]);

  // popup พัสดุย่อย
  const [isPopupOpen, setIsPopupOpen] = useState(false);
  const [editSubId, setEditSubId] = useState(null);
  const [subForm, setSubForm] = useState(emptySub);
  const [subImages, setSubImages] = useState(initialSubImages());
  const [savingSub, setSavingSub] = useState(false);

  // รูปภาพขยาย
  const [openLightbox, lightbox] = useImageLightbox();

  useEffect(() => {
    if (!id) {
      setError("ไม่พบรหัสทรัพย์สิน");
      setLoading(false);
      return;
    }

    const load = async () => {
      try {
        const [assetRes, deptRes, typeRes] = await Promise.all([
          API.get(`/mainasset/${encodeURIComponent(id)}`),
          API.get("/department").catch(() => ({ data: [] })),
          API.get("/asset_type").catch(() => ({ data: [] })),
        ]);
        const asset = assetRes.data?.mainAsset;
        setMainAsset({
          ...asset,
          date_received: toDateInput(asset?.date_received),
        });
        setSubAssets(assetRes.data?.subAssets || []);
        setDepartments(Array.isArray(deptRes.data) ? deptRes.data : []);
        setAssetTypes(Array.isArray(typeRes.data) ? typeRes.data : []);
      } catch (err) {
        console.error("Error fetching data:", err);
        setError("ไม่สามารถโหลดข้อมูลได้");
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [id]);

  const handleChange = (name, value) => {
    setMainAsset((prev) => ({ ...prev, [name]: value }));
    if (!/^image\d$/.test(name)) setDirty(true); // รูปภาพบันทึกทันทีตอนอัปโหลด
  };

  const handleSaveMainasset = async () => {
    const newId = (mainAsset?.main_asset_id || "").trim();
    if (!newId) {
      alert("กรุณากรอกรหัสทรัพย์สิน");
      return;
    }
    if (!mainAsset?.main_asset_name) {
      alert("กรุณากรอกชื่อสินทรัพย์");
      return;
    }
    const renaming = newId !== id;
    if (renaming && !window.confirm(`ยืนยันเปลี่ยนรหัสทรัพย์สิน\nจาก: ${id}\nเป็น: ${newId}`)) {
      return;
    }
    setSaving(true);
    try {
      const payload = {
        ...mainAsset,
        main_asset_id: newId,
        department_id: staff ? userDepartmentId : mainAsset.department_id,
        budget_limit: mainAsset.budget_limit === "" ? 0 : mainAsset.budget_limit,
        quantity: mainAsset.quantity === "" ? null : mainAsset.quantity,
      };
      await API.put(`/mainasset/${encodeURIComponent(id)}`, payload);
      const dept = departments.find((d) => String(d.department_id) === String(payload.department_id));
      if (dept) handleChange("department_name", dept.department_name);
      setDirty(false);
      alert("บันทึกข้อมูลสำเร็จ");
      if (renaming) {
        // เปลี่ยน URL ให้ตรงกับรหัสใหม่ (หน้าโหลดข้อมูลใหม่จากรหัสนั้น)
        navigate(`/edit-info/${encodeURIComponent(newId)}`, { replace: true });
      }
    } catch (err) {
      console.error("Error saving data:", err);
      alert(err.response?.data?.error || err.response?.data?.message || "เกิดข้อผิดพลาดในการบันทึกข้อมูล");
    } finally {
      setSaving(false);
    }
  };

  const handleImageChange = (e, index) => {
    const file = e.target.files[0];
    if (!file) return;
    const formData = new FormData();
    formData.append("image", file);
    formData.append("index", index);
    formData.append("asset_id", id);

    API.post("/update-image", formData, {
      headers: { "Content-Type": "multipart/form-data" },
    })
      .then((res) => handleChange(`image${index + 1}`, res.data.filename))
      .catch((err) => {
        console.error("อัปโหลดรูปภาพไม่สำเร็จ", err);
        alert("อัปโหลดรูปภาพไม่สำเร็จ");
      });
  };

  const handleImageRemove = async (index) => {
    if (!window.confirm(`ต้องการลบรูปภาพ ${index + 1} ใช่หรือไม่? (ลบแล้วกู้คืนไม่ได้)`)) return;
    try {
      await API.delete(`/mainasset/${encodeURIComponent(id)}/image/${index + 1}`);
      handleChange(`image${index + 1}`, null);
    } catch (err) {
      console.error("ลบรูปภาพไม่สำเร็จ", err);
      alert(err.response?.data?.error || "ลบรูปภาพไม่สำเร็จ");
    }
  };

  /* ***************** พัสดุย่อย ***************** */
  const openSubPopup = (item = null) => {
    if (item) {
      setEditSubId(item.sub_asset_id);
      setSubForm({
        sub_asset_code: item.sub_asset_code || "",
        sub_asset_name: item.sub_asset_name || "",
        type_sub_asset: item.type_sub_asset || "",
        details: item.details || "",
        unit_price: item.unit_price != null ? parseDecimalInput(String(item.unit_price), 2) : "",
        quantity: item.quantity != null ? String(item.quantity) : "",
        counting_unit: item.counting_unit || "",
        status: item.status || "",
        note: item.note || "",
      });
      setSubImages(initialSubImages(item));
    } else {
      setEditSubId(null);
      setSubForm(emptySub);
      setSubImages(initialSubImages());
    }
    setIsPopupOpen(true);
  };

  const closeSubPopup = () => {
    setIsPopupOpen(false);
    setEditSubId(null);
    setSubForm(emptySub);
    setSubImages(initialSubImages());
  };

  const setSub = (name, value) => setSubForm((prev) => ({ ...prev, [name]: value }));

  const handleSaveSubasset = async () => {
    const f = subForm;
    if (!f.sub_asset_code || !f.sub_asset_name || !f.details || !f.unit_price || !f.quantity ||
        !f.counting_unit || !f.status || !f.type_sub_asset) { // หมายเหตุไม่บังคับ
      alert("กรุณากรอกข้อมูลให้ครบถ้วน");
      return;
    }

    const subAssetData = {
      ...f,
      sub_asset_code: f.sub_asset_code.trim(),
      quantity: parseInt(f.quantity, 10),
      unit_price: parseFloat(f.unit_price),
      main_asset_id: id,
    };

    setSavingSub(true);
    try {
      let subId = editSubId;
      if (editSubId !== null) {
        const res = await API.put(`/subasset/${editSubId}`, subAssetData);
        setSubAssets((prev) =>
          prev.map((item) =>
            item.sub_asset_id === editSubId ? { ...item, ...subAssetData, ...(res.data || {}) } : item
          )
        );
      } else {
        const res = await API.post("/subasset", subAssetData);
        subId = res.data?.data?.sub_asset_id;
        setSubAssets((prev) => [...prev, { ...subAssetData, ...(res.data?.data || {}) }]);
      }

      // รูปภาพบันทึกหลังจากมี sub_asset_id แล้ว จากนั้นโหลดรายการใหม่เพื่อแสดงรูปล่าสุด
      if (subId && hasImageChanges(subImages)) {
        const errors = await saveSubAssetImages(subId, subImages);
        const fresh = await API.get(`/subasset/${encodeURIComponent(id)}`);
        setSubAssets(Array.isArray(fresh.data) ? fresh.data : []);
        if (errors.length) {
          alert(`บันทึกข้อมูลแล้ว แต่รูปภาพมีปัญหา:\n${errors.join("\n")}`);
          closeSubPopup();
          return;
        }
      }
      alert("บันทึกข้อมูลเรียบร้อยแล้ว");
      closeSubPopup();
    } catch (err) {
      console.error("เกิดข้อผิดพลาดในการบันทึกข้อมูล:", err);
      alert("เกิดข้อผิดพลาดในการบันทึกข้อมูล");
    } finally {
      setSavingSub(false);
    }
  };

  const handleDeleteSub = async (subId) => {
    if (!window.confirm("คุณแน่ใจหรือไม่ว่าต้องการลบรายการนี้?")) return;
    try {
      await API.delete(`/subasset/${subId}`);
      setSubAssets((prev) => prev.filter((item) => item.sub_asset_id !== subId));
      alert("ลบข้อมูลสำเร็จ");
    } catch (err) {
      console.error("เกิดข้อผิดพลาดในการลบข้อมูล:", err);
      alert("เกิดข้อผิดพลาดในการลบข้อมูล");
    }
  };

  if (loading) return <div className="text-center py-10">Loading...</div>;
  if (error) return <div className="text-center py-10 text-red-500">{error}</div>;
  if (!mainAsset) return <div className="text-center py-10 text-red-500">ไม่พบข้อมูล</div>;

  // เจ้าหน้าที่ภาควิชาแก้ไขได้เฉพาะข้อมูลของภาควิชาตนเอง
  if (staff && String(mainAsset.department_id) !== String(userDepartmentId)) {
    return (
      <div className="text-center py-10 text-red-500">
        คุณไม่มีสิทธิ์แก้ไขข้อมูลพัสดุของภาควิชา/หน่วยงานอื่น
      </div>
    );
  }

  const canEditMain = canEditAssets(roleId);
  // หน้านี้คือหน้าแก้ไข: ผู้มีสิทธิ์แก้ไขได้ทันที ไม่ต้องกดปุ่มก่อน
  const editable = canEditMain;

  const departmentOptions = staff
    ? departments.filter((d) => String(d.department_id) === String(userDepartmentId))
    : departments;
  const assetTypeNames = withCurrent(
    assetTypes.map((t) => t.asset_type_name),
    mainAsset.asset_type
  );

  const images = [1, 2, 3, 4, 5].map((n) => mainAsset[`image${n}`]);
  const imageUrls = images.filter(Boolean).map(uploadsUrl);
  const openMainImage = (img) => openLightbox(imageUrls, imageUrls.indexOf(uploadsUrl(img)));

  const textField = (label, name, props = {}) => (
    <div>
      <label className="block text-gray-700 text-sm mb-2">{label}</label>
      <input
        type="text"
        className={inputClass(editable)}
        value={mainAsset[name] ?? ""}
        readOnly={!editable}
        onChange={(e) => handleChange(name, e.target.value)}
        {...props}
      />
    </div>
  );

  const selectField = (label, name, options, props = {}) => (
    <div>
      <label className="block text-gray-700 text-sm mb-2">{label}</label>
      <select
        className={inputClass(editable)}
        value={mainAsset[name] ?? ""}
        disabled={!editable}
        onChange={(e) => handleChange(name, e.target.value)}
        {...props}
      >
        <option value="">-- กรุณาเลือก --</option>
        {withCurrent(options, mainAsset[name]).map((opt) => (
          <option key={opt} value={opt}>{opt}</option>
        ))}
      </select>
    </div>
  );

  return (
    <div style={{ backgroundColor: "#f1f8e9" }} className="min-h-screen font-sans">
      <Breadcrumb7 />
      <div className="container mx-auto p-4">
        {!canEditMain && (
          <div className="mt-4 rounded-md border border-yellow-300 bg-yellow-50 p-3 text-sm text-yellow-800">
            บัญชีของคุณดูข้อมูลได้อย่างเดียว การแก้ไขข้อมูลพัสดุทำได้เฉพาะเจ้าหน้าที่ประจำคณะและเจ้าหน้าที่ภาควิชา
          </div>
        )}

        {/* ข้อมูลครุภัณฑ์ */}
        <div className="bg-white mt-4 p-4 rounded-md shadow-md">
          <h3 className="text-lg font-bold text-gray-700 mb-4">ข้อมูลครุภัณฑ์</h3>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-gray-700 text-sm mb-2">รหัสทรัพย์สิน</label>
              <input
                type="text"
                className={inputClass(editable)}
                value={mainAsset.main_asset_id ?? ""}
                readOnly={!editable}
                maxLength={100}
                onChange={(e) => handleChange("main_asset_id", e.target.value)}
              />
              {editable && (mainAsset.main_asset_id ?? "").trim() !== id && (
                <p className="text-xs text-orange-600 mt-1">รหัสเดิม: {id} (จะเปลี่ยนเมื่อกดบันทึก)</p>
              )}
            </div>
            <div>
              <label className="block text-gray-700 text-sm mb-2">{DEPARTMENT_LABEL}</label>
              <select
                className={inputClass(editable && !staff)}
                value={mainAsset.department_id ?? ""}
                disabled={!editable || staff}
                onChange={(e) => handleChange("department_id", e.target.value)}
              >
                <option value="">-- กรุณาเลือก --</option>
                {departmentOptions.map((d) => (
                  <option key={d.department_id} value={d.department_id}>{d.department_name}</option>
                ))}
              </select>
            </div>
            {selectField(CONDITION_LABEL, "status", CONDITION_OPTIONS)}
          </div>
        </div>

        {/* วิธีการได้มา */}
        <div className="bg-white mt-4 p-4 rounded-md shadow-md">
          <h3 className="text-lg font-bold text-gray-700 mb-4">วิธีการได้มา</h3>
          <div className="grid grid-cols-2 gap-4">
            {textField("ปีงบประมาณ", "fiscal_year", { type: "number", min: 2500, max: 2700 })}
            {textField("วันที่ตรวจรับ", "date_received", { type: "date" })}
            {selectField("ประเภทเงิน", "budget_type", BUDGET_TYPE_OPTIONS)}
            <div>
              <label className="block text-gray-700 text-sm mb-2">วงเงินงบประมาณ (บาท)</label>
              <input
                type="text"
                inputMode="decimal"
                className={inputClass(editable)}
                value={editable ? formatDecimalInput(mainAsset.budget_limit) : formatMoney(mainAsset.budget_limit)}
                readOnly={!editable}
                onChange={(e) => handleChange("budget_limit", parseDecimalInput(e.target.value, 2))}
              />
            </div>
          </div>
        </div>

        {/* รายละเอียดพัสดุ */}
        <div className="bg-white mt-4 p-4 rounded-md shadow-md">
          <h3 className="text-lg font-bold text-gray-700 mb-4">รายละเอียดพัสดุ</h3>
          <div className="grid grid-cols-2 gap-4">
            {textField("ชื่อสินทรัพย์", "main_asset_name")}
            {selectField("ประเภทสินทรัพย์", "asset_type", assetTypeNames)}
            {textField("สถานที่ใช้งาน", "location_use")}
            {textField("สถานที่ส่งมอบ", "location_deliver")}
            {textField("ผู้รับผิดชอบ", "responsible_person")}
            {textField("จำนวน", "quantity", {
              type: "number",
              min: 1,
              step: 1,
              onChange: (e) => handleChange("quantity", e.target.value.replace(/[^\d]/g, "")),
            })}
          </div>

          <div>
            <label className="label block mb-2 mt-4">รูปภาพ</label>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-3 gap-4 mt-4">
              {images.map((img, index) => (
                <div key={index} className="border rounded p-2 shadow-sm bg-white">
                  {img ? (
                    <img
                      src={uploadsUrl(img)}
                      alt={`รูปภาพ ${index + 1}`}
                      title="คลิกเพื่อดูรูปขนาดใหญ่"
                      className="w-full h-40 object-cover rounded cursor-zoom-in"
                      onClick={() => openMainImage(img)}
                    />
                  ) : (
                    <p className="text-sm text-gray-500 text-center">ไม่มีรูปภาพ</p>
                  )}
                  {editable && (
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) => {
                        handleImageChange(e, index);
                        e.target.value = ""; // เลือกไฟล์เดิมซ้ำได้
                      }}
                      className="mt-2 w-full text-sm"
                    />
                  )}
                  {editable && img && (
                    <button
                      type="button"
                      className="mt-1 text-sm text-red-600 hover:underline"
                      onClick={() => handleImageRemove(index)}
                    >
                      ลบรูป
                    </button>
                  )}
                </div>
              ))}
            </div>

            {lightbox}
          </div>
        </div>

        {canEditMain && (
          <div className="sticky bottom-0 z-30 mt-4 flex flex-wrap items-center justify-end gap-3 rounded-md border border-blue-100 bg-white/95 p-3 shadow-lg backdrop-blur">
            <span className={`mr-auto text-sm ${dirty ? "text-orange-600 font-semibold" : "text-gray-500"}`}>
              {dirty ? "มีการแก้ไขที่ยังไม่ได้บันทึก" : "แก้ไขข้อมูลในช่องด้านบนได้ทันที แล้วกดบันทึก"}
            </span>
            <button
              className="rounded-xl bg-gray-400 px-4 py-2 text-white hover:bg-gray-600 disabled:opacity-50"
              onClick={() => window.confirm("ยกเลิกการแก้ไขที่ยังไม่บันทึก?") && window.location.reload()}
              disabled={saving || !dirty}
            >
              ยกเลิกการแก้ไข
            </button>
            <button
              className="rounded-xl bg-blue-600 px-6 py-2 font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
              onClick={handleSaveMainasset}
              disabled={saving || !dirty}
            >
              {saving ? "กำลังบันทึก..." : "บันทึกข้อมูล"}
            </button>
          </div>
        )}

        {/* ตารางแสดงข้อมูลพัสดุย่อย */}
        <div className="bg-white mt-4 p-4 rounded-md shadow-md overflow-x-auto">
          <h3 className="text-lg font-bold text-gray-700 mb-4">ข้อมูลพัสดุย่อย</h3>
          {canEditMain && (
            <div className="flex justify-between items-center mb-6">
              <button
                className="bg-green-500 text-white px-4 py-2 rounded-xl hover:bg-green-700"
                onClick={() => openSubPopup()}
              >
                + เพิ่ม
              </button>
            </div>
          )}

          {isPopupOpen && (
            <div className="fixed inset-0 flex items-center justify-center bg-black bg-opacity-50 z-40" onClick={closeSubPopup}>
              <div className="bg-white p-6 rounded-md shadow-md w-1/2 max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
                <h3 className="text-lg font-bold text-gray-700 mb-4">
                  {editSubId !== null ? "แก้ไขข้อมูลพัสดุย่อย" : "ข้อมูลพัสดุย่อย"}
                </h3>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-gray-700 text-sm mb-2">รหัสพัสดุย่อย</label>
                    <input
                      type="text"
                      className="w-full border-2 border-blue-100 rounded-xl p-2"
                      placeholder="เช่น A, B-01"
                      value={subForm.sub_asset_code}
                      onChange={(e) => setSub("sub_asset_code", e.target.value)}
                    />
                  </div>
                  <div>
                    <label className="block text-gray-700 text-sm mb-2">รายการพัสดุย่อย</label>
                    <input
                      type="text"
                      className="w-full border-2 border-blue-100 rounded-xl p-2"
                      value={subForm.sub_asset_name}
                      onChange={(e) => setSub("sub_asset_name", e.target.value)}
                    />
                  </div>
                  <div>
                    <label className="block text-gray-700 text-sm mb-2">ประเภทพัสดุ</label>
                    <input
                      type="text"
                      className="w-full border-2 border-blue-100 rounded-xl p-2"
                      value={subForm.type_sub_asset}
                      onChange={(e) => setSub("type_sub_asset", e.target.value)}
                    />
                  </div>
                  <div>
                    <label className="block text-gray-700 text-sm mb-2">รายละเอียด</label>
                    <textarea
                      className="w-full border-2 border-blue-100 rounded-xl p-2"
                      rows={3}
                      value={subForm.details}
                      onChange={(e) => setSub("details", e.target.value)}
                    />
                  </div>
                  <div>
                    <label className="block text-gray-700 text-sm mb-2">ราคาต่อหน่วย (บาท)</label>
                    <input
                      type="text"
                      inputMode="decimal"
                      placeholder="0.00"
                      className="w-full border-2 border-blue-100 rounded-xl p-2"
                      value={formatDecimalInput(subForm.unit_price)}
                      onChange={(e) => setSub("unit_price", parseDecimalInput(e.target.value, 2))}
                    />
                  </div>
                  <div>
                    <label className="block text-gray-700 text-sm mb-2">จำนวน</label>
                    <input
                      type="number"
                      min="1"
                      className="w-full border-2 border-blue-100 rounded-xl p-2"
                      value={subForm.quantity}
                      onChange={(e) => setSub("quantity", e.target.value.replace(/[^\d]/g, ""))}
                    />
                  </div>
                  <div>
                    <label className="block text-gray-700 text-sm mb-2">หน่วยนับ</label>
                    <select
                      className="w-full border-2 border-blue-100 rounded-xl p-2"
                      value={subForm.counting_unit}
                      onChange={(e) => setSub("counting_unit", e.target.value)}
                    >
                      <option value="">-- กรุณาเลือก --</option>
                      {withCurrent(COUNTING_UNIT_OPTIONS, subForm.counting_unit).map((opt) => (
                        <option key={opt} value={opt}>{opt}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-gray-700 text-sm mb-2">{CONDITION_LABEL}</label>
                    <select
                      className="w-full border-2 border-blue-100 rounded-xl p-2"
                      value={subForm.status}
                      onChange={(e) => setSub("status", e.target.value)}
                    >
                      <option value="">-- กรุณาเลือก --</option>
                      {withCurrent(CONDITION_OPTIONS, subForm.status).map((opt) => (
                        <option key={opt} value={opt}>{opt}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-gray-700 text-sm mb-2">หมายเหตุ (ไม่บังคับ)</label>
                    <input
                      type="text"
                      className="w-full border-2 border-blue-100 rounded-xl p-2"
                      value={subForm.note}
                      onChange={(e) => setSub("note", e.target.value)}
                    />
                  </div>
                  <SubAssetImageFields images={subImages} onChange={setSubImages} />
                  <div className="col-span-2 flex justify-end items-end mt-4">
                    <button
                      className="bg-red-500 text-white px-4 py-2 rounded-xl hover:bg-red-700 mr-2"
                      onClick={closeSubPopup}
                    >
                      ยกเลิก
                    </button>
                    <button
                      type="button"
                      className="bg-blue-500 text-white px-4 py-2 rounded-xl hover:bg-blue-700"
                      onClick={handleSaveSubasset}
                      disabled={savingSub}
                    >
                      {savingSub ? "กำลังบันทึก..." : "บันทึก"}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          <table className="table-auto w-full border-collapse text-sm">
            <thead>
              <tr className="bg-gray-200 text-gray-700">
                <th className="border px-4 py-2">รหัสพัสดุย่อย</th>
                <th className="border px-4 py-2">รายการพัสดุย่อย</th>
                <th className="border px-4 py-2">รูปภาพ</th>
                <th className="border px-4 py-2">ประเภทพัสดุ</th>
                <th className="border px-4 py-2">รายละเอียด</th>
                <th className="border px-4 py-2">ราคาต่อหน่วย (บาท)</th>
                <th className="border px-4 py-2">จำนวน</th>
                <th className="border px-4 py-2">หน่วยนับ</th>
                <th className="border px-4 py-2" title={CONDITION_LABEL}>{CONDITION_COLUMN}</th>
                <th className="border px-4 py-2">หมายเหตุ</th>
                {canEditMain && <th className="border px-4 py-2">จัดการ</th>}
              </tr>
            </thead>
            <tbody>
              {subAssets.length > 0 ? (
                subAssets.map((item) => (
                  <tr key={item.sub_asset_id} className="text-center">
                    <td className="border px-4 py-2">{item.sub_asset_code || "-"}</td>
                    <td className="border px-4 py-2">{item.sub_asset_name}</td>
                    <td className="border px-2 py-2"><SubAssetThumbs item={item} onOpen={openLightbox} /></td>
                    <td className="border px-4 py-2">{item.type_sub_asset}</td>
                    <td className="border px-4 py-2">{item.details}</td>
                    <td className="border px-4 py-2 text-right">{formatMoney(item.unit_price)}</td>
                    <td className="border px-4 py-2">{item.quantity}</td>
                    <td className="border px-4 py-2">{item.counting_unit}</td>
                    <td className="border px-4 py-2">{item.status}</td>
                    <td className="border px-4 py-2">{item.note}</td>
                    {canEditMain && (
                      <td className="border px-4 py-2">
                        <button
                          className="text-yellow-500 hover:text-yellow-700 bg-gray-100 rounded-lg p-2 mr-2"
                          onClick={() => openSubPopup(item)}
                        >
                          <FaEdit />
                        </button>
                        <button
                          className="text-red-500 hover:text-red-700 bg-gray-100 rounded-lg p-2"
                          onClick={() => handleDeleteSub(item.sub_asset_id)}
                        >
                          <FaTrash />
                        </button>
                      </td>
                    )}
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan="11" className="text-center text-gray-500 py-4">ไม่มีข้อมูล</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
      <ActionButtons3 />
    </div>
  );
};

export default EditInfo;
