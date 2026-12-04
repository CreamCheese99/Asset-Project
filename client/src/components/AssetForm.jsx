import React, { useState, useEffect } from 'react';
import API from '../API';
import "../css/AssetForm.css";
import {
  DEPARTMENT_LABEL,
  CONDITION_LABEL,
  CONDITION_OPTIONS,
  withCurrent,
  isDepartmentStaff,
} from "../constants/options";

const AssetForm = ({ value = { curriculum: [] }, onChange }) => {
  const [department, setDepartment] = useState([]);
  // เจ้าหน้าที่ภาควิชา: กำหนดภาควิชาเป็นของตนเองและเปลี่ยนไม่ได้
  const lockedDepartmentId = isDepartmentStaff() ? localStorage.getItem("departmentId") || "" : "";
  const [curriculum, setCurriculum] = useState([]);
  const [loadingCurriculum, setLoadingCurriculum] = useState(false);

  // Fetch department data from the API using API
  useEffect(() => {
    const fetchDepartment = async () => {
      try {
        const response = await API.get('/department');
        if (Array.isArray(response.data)) {
          setDepartment(response.data); // Set the department to state
        } else {
          console.error("The response data is not an array:", response.data);
        }
      } catch (err) {
        console.error('Error fetching department:', err);
      }
    };

    fetchDepartment();
  }, []);

  useEffect(() => {
    if (lockedDepartmentId && String(value.department_id || "") !== String(lockedDepartmentId)) {
      handleDepartmentChange(lockedDepartmentId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lockedDepartmentId, value.department_id]);

  // ฟังก์ชันจัดการการเลือกภาควิชา
  const handleDepartmentChange = async (departmentId) => {
    onChange('department_id', departmentId); // อัปเดตค่า department_id
    if (departmentId) {
      setLoadingCurriculum(true); // เริ่มโหลด
      try {
        const response = await API.get(`/curriculum/${departmentId}`);
        if (Array.isArray(response.data)) {
          setCurriculum(response.data); // ดึงข้อมูลหลักสูตรของภาควิชานั้น
        } else {
          console.error("curriculum data is not an array:", response.data);
        }
      } catch (err) {
        console.error('Error fetching curriculum:', err);
      } finally {
        setLoadingCurriculum(false); // การโหลดเสร็จสมบูรณ์
      }
    } else {
      setCurriculum([]); // ถ้าไม่มีการเลือกภาควิชา ให้ล้างข้อมูลหลักสูตร
    }
  };

  // ฟังก์ชันจัดการการเลือกหลักสูตร
  const handleCurriculumChange = (curriculumId) => {
    // ตรวจสอบว่า value.curriculum เป็นอาเรย์หรือไม่ก่อน
    const updatedCurriculum = Array.isArray(value.curriculum) ? value.curriculum : [];
    const updatedList = updatedCurriculum.includes(curriculumId)
      ? updatedCurriculum.filter((id) => id !== curriculumId)  // เอาออกถ้าติ๊กซ้ำ
      : [...updatedCurriculum, curriculumId]; // เพิ่มใหม่

    onChange('curriculum', updatedList);
  };

  
  return (
    <div className="asset-form-container">
      <h3 className="asset-form-title">ข้อมูลครุภัณฑ์</h3>
      <div className="asset-form-grid">
        <div>
          <label className="asset-form-label">รหัสทรัพย์สิน</label>
          <input
            type="text"
            className="asset-form-input"
            placeholder="สมอ.xxx-xxx-xxxx/61"
            value={value.main_asset_id || ''}
            onChange={(e) => onChange('main_asset_id', e.target.value)}
          />
        </div>

        <div>
          <label className="asset-form-label">{DEPARTMENT_LABEL}</label>
          <select
            className="asset-form-select"
            value={value.department_id || ""}
            onChange={(e) => handleDepartmentChange(e.target.value)}
            disabled={!!lockedDepartmentId}
          >
            <option value="">-- กรุณาเลือก --</option>
            {Array.isArray(department) &&
              department
                .filter((dept) => !lockedDepartmentId || String(dept.department_id) === String(lockedDepartmentId))
                .map((dept) => (
                <option key={dept.department_id} value={dept.department_id}>
                  {dept.department_name}
                </option>
              ))}
          </select>

          {loadingCurriculum ? (
            <div>กำลังโหลดหลักสูตร...</div>
          ) : (
            curriculum.length > 0 && (
              <div>
                <label className="asset-form-label">เลือกหลักสูตร/งาน</label>
                {curriculum.map((curriculum) => (
                  <div key={curriculum.curriculum_id}>
                    <input
                      type="checkbox"
                      value={curriculum.curriculum_id}
                      checked={Array.isArray(value.curriculum) && value.curriculum.includes(curriculum.curriculum_id)}
                      onChange={() => handleCurriculumChange(curriculum.curriculum_id)}
                    />
                    {curriculum.curriculum_name}
                  </div>
                ))}
              </div>
            )
          )}
        </div>

        <div>
          <label className="asset-form-label">{CONDITION_LABEL}</label>
          <select
            className="asset-form-select"
            value={value.status || ''}
            onChange={(e) => onChange('status', e.target.value)}
          >
            <option value="">-- กรุณาเลือก --</option>
            {withCurrent(CONDITION_OPTIONS, value.status).map((opt) => (
              <option key={opt} value={opt}>{opt}</option>
            ))}
          </select>
        </div>
      </div>
    </div>
  );
};

export default AssetForm;
