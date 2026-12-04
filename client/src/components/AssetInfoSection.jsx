import React, { useState } from "react";
import API from "../API";
import '../css/AssetInfoSection.css'
import { useImageLightbox } from "./ImageLightbox";
import { FaEdit, FaTrash } from "react-icons/fa";
import { CONDITION_OPTIONS, CONDITION_LABEL, CONDITION_COLUMN, COUNTING_UNIT_OPTIONS, withCurrent } from "../constants/options";
import { formatMoney, parseDecimalInput, formatDecimalInput } from "../utils/format";
import {
  SubAssetImageFields,
  SubAssetThumbs,
  initialSubImages,
  saveSubAssetImages,
  hasImageChanges,
} from "./SubAssetImages";

const AssetInfoSection = ({ value, onChange }) => {
  const [openLightbox, lightbox] = useImageLightbox();
  const [isPopupOpen, setIsPopupOpen] = useState(false);
  const [newSubCode, setNewSubCode] = useState("");
  const [newSubasset, setNewSubasset] = useState("");
  const [newDetail, setNewDetail] = useState("");
  const [newPrice, setNewPrice] = useState("");
  const [newQuantity, setNewQuantity] = useState("");
  const [newUnit, setNewUnit] = useState("");
  const [newStatus, setNewStatus] = useState("");
  const [newNote, setNewNote] = useState("");
  const [newTypeSubAsset, setNewTypeSubAsset] = useState("");
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState([]);
  const [statusMessage, setStatusMessage] = useState("");
  const [editMode, setEditMode] = useState(false);
  const [editId, setEditId] = useState(null);
  const [subImages, setSubImages] = useState(initialSubImages());

  const handlePriceChange = (input) => {
    setNewPrice(parseDecimalInput(input, 2)); // เก็บค่าเป็นตัวเลขล้วน ทศนิยมไม่เกิน 2 ตำแหน่ง
  };

  const handleButtonClick = (item = null) => {
    resetForm();
    setEditMode(!!item);
    if (item) {
      setEditId(item.sub_asset_id);
      setNewSubCode(item.sub_asset_code || "");
      setNewSubasset(item.sub_asset_name);
      setNewDetail(item.details);
      setNewPrice(item.unit_price.toString());
      setNewQuantity(item.quantity.toString());
      setNewUnit(item.counting_unit);
      setNewStatus(item.status);
      setNewNote(item.note);
      setNewTypeSubAsset(item.type_sub_asset);
    }
    setSubImages(initialSubImages(item));
    setIsPopupOpen(true);
  };

  const handleClosePopup = () => {
    setIsPopupOpen(false);
    setEditMode(false);
  };

  const handleSave = async () => {
    if (!newSubCode || !newSubasset || !newDetail || !newPrice || !newQuantity || !newUnit || !newStatus || !newTypeSubAsset) { // หมายเหตุไม่บังคับ
      alert("กรุณากรอกข้อมูลให้ครบถ้วน");
      return;
    }
    if (!value.main_asset_id) {
      alert("กรุณากรอกรหัสทรัพย์สินและบันทึกข้อมูลพัสดุหลักก่อนเพิ่มพัสดุย่อย");
      return;
    }

    setLoading(true);

    const subAssetData = {
      sub_asset_code: newSubCode.trim(),
      sub_asset_name: newSubasset,
      details: newDetail,
      quantity: parseInt(newQuantity),
      unit_price: parseFloat(newPrice),
      counting_unit: newUnit,
      status: newStatus,
      note: newNote,
      type_sub_asset: newTypeSubAsset,
      main_asset_id: value.main_asset_id,
    };

    try {
      let response;
      let subId = editId;
      let next;
      if (editMode) {
        response = await API.put(`/subasset/${editId}`, subAssetData);
        next = data.map(item => (item.sub_asset_id === editId ? { ...item, ...subAssetData } : item));
        setStatusMessage("แก้ไขข้อมูลพัสดุย่อยสำเร็จ!");
      } else {
        response = await API.post('/subasset', subAssetData);
        subId = response.data?.data?.sub_asset_id;
        next = [...data, { ...subAssetData, ...(response.data?.data || {}) }];
        setStatusMessage("บันทึกข้อมูลพัสดุย่อยสำเร็จ!");
      }

      // รูปภาพบันทึกหลังจากมี sub_asset_id แล้ว แล้วดึงชื่อไฟล์ล่าสุดมาแสดง
      if (subId && hasImageChanges(subImages)) {
        const errors = await saveSubAssetImages(subId, subImages);
        const fresh = await API.get(`/subasset/${encodeURIComponent(value.main_asset_id)}`);
        const updated = (fresh.data || []).find((x) => x.sub_asset_id === subId);
        if (updated) next = next.map((x) => (x.sub_asset_id === subId ? { ...x, ...updated } : x));
        if (errors.length) alert(`บันทึกข้อมูลแล้ว แต่รูปภาพมีปัญหา:\n${errors.join("\n")}`);
      }
      setData(next);

      setIsPopupOpen(false);
      resetForm();
      setLoading(false);
    } catch (error) {
      console.error('เกิดข้อผิดพลาดในการบันทึกข้อมูล:', error);
      alert('เกิดข้อผิดพลาดในการบันทึกข้อมูล!');
      setLoading(false);
      setStatusMessage("เกิดข้อผิดพลาดในการบันทึกข้อมูล!");
    }
  };

  const handleDelete = async (id) => {
    if (!window.confirm("คุณแน่ใจหรือไม่ว่าต้องการลบรายการนี้?")) return;
    try {
      if (id !== undefined && id !== null) {
        await API.delete(`/subasset/${id}`);
      }
      setData(data.filter((item) => item.sub_asset_id !== id));
      setStatusMessage("ลบข้อมูลพัสดุย่อยสำเร็จ!");
    } catch (error) {
      console.error("เกิดข้อผิดพลาดในการลบข้อมูล:", error);
      alert("เกิดข้อผิดพลาดในการลบข้อมูล!");
    }
  };

  const resetForm = () => {
    setNewSubCode("");
    setNewSubasset("");
    setNewDetail("");
    setNewPrice("");
    setNewQuantity("");
    setNewUnit("");
    setNewStatus("");
    setNewNote("");
    setNewTypeSubAsset("");
    setSubImages(initialSubImages());
  };

  return (
    <div className="subasset-container">
      <h3 className="subasset-title">ข้อมูลพัสดุย่อย</h3>
      <p className="subasset-description">ส่วนเพิ่มข้อมูลพัสดุย่อย สำหรับอาจารย์ เจ้าหน้าที่ภาควิชาหรือผู้ที่มีสิทธิ์ในการเพิ่มข้อมูลพัสดุ</p>
      <div className="subasset-button-container">
        <button className="subasset-button" onClick={() => handleButtonClick()}>+ เพิ่ม</button>
      </div>

      {isPopupOpen && (
        <div className="subasset-popup-overlay" onClick={handleClosePopup}>
          <div className="subasset-popup-container" style={{ maxHeight: "90vh", overflowY: "auto" }} onClick={(e) => e.stopPropagation()}>
            <h3 className="text-lg font-bold text-gray-700 mb-4">{editMode ? "แก้ไขข้อมูลพัสดุย่อย" : "ข้อมูลพัสดุย่อย"}</h3>
            <div className="grid grid-cols-2 gap-4">
              {/* Inputs for all fields */}
              <div>
                <label className="subasset-label">รหัสพัสดุย่อย</label>
                <input
                  type="text"
                  className="subasset-input"
                  placeholder="เช่น A, B-01"
                  value={newSubCode}
                  onChange={(e) => setNewSubCode(e.target.value)}
                />
              </div>
              <div>
                <label className="subasset-label">รายการพัสดุย่อย</label>
                <input type="text" className="subasset-input" value={newSubasset} onChange={(e) => setNewSubasset(e.target.value)} />
              </div>
              <div>
                <label className="subasset-label">ประเภทพัสดุ</label>
                <input type="text" className="subasset-input" value={newTypeSubAsset} onChange={(e) => setNewTypeSubAsset(e.target.value)} />
              </div>
              <div>
                <label className="subasset-label">รายละเอียด</label>
                <textarea
                  className="subasset-input"
                  value={newDetail}
                  onChange={(e) => setNewDetail(e.target.value)}
                  rows={4} // ปรับความสูงเริ่มต้นตามต้องการ
                  placeholder="กรอกรายละเอียดเพิ่มเติม เช่น รายการที่จัดซื้อ เงื่อนไข หรืออื่นๆ"
                />
              </div>

              <div>
                <label className="subasset-label">ราคาต่อหน่วย</label>
                <input type="text" inputMode="decimal" placeholder="0.00" className="subasset-input" value={formatDecimalInput(newPrice)} onChange={(e) => handlePriceChange(e.target.value)} />
              </div>
              <div>
                <label className="subasset-label">จำนวน</label>
                <input type="number" className="subasset-input" value={newQuantity} onChange={(e) => setNewQuantity(e.target.value)} />
              </div>
              <div>
                <label className="subasset-label">หน่วยนับ</label>
                <select className="subasset-select" value={newUnit} onChange={(e) => setNewUnit(e.target.value)}>
                  <option value="">-- กรุณาเลือก --</option>
                  {withCurrent(COUNTING_UNIT_OPTIONS, newUnit).map((opt) => (
                    <option key={opt} value={opt}>{opt}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="subasset-label">{CONDITION_LABEL}</label>
                <select className="subasset-select" value={newStatus} onChange={(e) => setNewStatus(e.target.value)}>
                  <option value="">-- กรุณาเลือก --</option>
                  {withCurrent(CONDITION_OPTIONS, newStatus).map((opt) => (
                    <option key={opt} value={opt}>{opt}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="subasset-label">หมายเหตุ (ไม่บังคับ)</label>
                <input type="text" className="subasset-input" value={newNote} onChange={(e) => setNewNote(e.target.value)} />
              </div>
              <SubAssetImageFields images={subImages} onChange={setSubImages} labelClassName="subasset-label" />
              <div className="subasset-popup-button-group" style={{ gridColumn: "1 / -1" }}>
                <button className="subasset-cancel-button" onClick={handleClosePopup}>ยกเลิก</button>
                <button className="subasset-save-button" onClick={handleSave} disabled={loading}>{loading ? "กำลังบันทึก..." : "บันทึก"}</button>
              </div>
            </div>
          </div>
        </div>
      )}

      <table className="subasset-table">
        <thead>
          <tr className="bg-gray-200 text-gray-700">
            <th className="border px-4 py-2">รหัสพัสดุย่อย</th>
            <th className="border px-4 py-2">รายการพัสดุย่อย</th>
            <th className="border px-4 py-2">รูปภาพ</th>
            <th className="border px-4 py-2">ประเภทพัสดุ</th>
            <th className="border px-4 py-2">รายละเอียด</th>
            <th className="border px-4 py-2">ราคาต่อหน่วย</th>
            <th className="border px-4 py-2">จำนวน</th>
            <th className="border px-4 py-2">หน่วยนับ</th>
            <th className="border px-4 py-2" title={CONDITION_LABEL}>{CONDITION_COLUMN}</th>
            <th className="border px-4 py-2">หมายเหตุ</th>
            <th className="border px-4 py-2">จัดการ</th>
          </tr>
        </thead>
        <tbody>
          {data.map((item) => (
            <tr key={item.sub_asset_id ?? item.sub_asset_code} className="text-gray-700">
              <td className="border px-4 py-2">{item.sub_asset_code || "-"}</td>
              <td className="border px-4 py-2">{item.sub_asset_name}</td>
              <td className="border px-2 py-2">
                <SubAssetThumbs item={item} onOpen={openLightbox} />
              </td>
              <td className="border px-4 py-2">{item.type_sub_asset}</td>
              <td className="border px-4 py-2">{item.details}</td>
              <td className="border px-4 py-2">{formatMoney(item.unit_price)}</td>
              <td className="border px-4 py-2">{item.quantity}</td>
              <td className="border px-4 py-2">{item.counting_unit}</td>
              <td className="border px-4 py-2">{item.status}</td>
              <td className="border px-4 py-2">{item.note}</td>
              <td className="border px-4 py-2 subasset-table-actions">
                <button className="edit-button" onClick={() => handleButtonClick(item)}><FaEdit /></button>
                <button className="delete-button" onClick={() => handleDelete(item.sub_asset_id)}><FaTrash /></button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {lightbox}
    </div>
  );
};

export default AssetInfoSection;
