import React, { useState, useEffect } from "react";
import { FaUserPlus, FaEdit, FaSave, FaTrash ,FaTimes, FaFileImport} from "react-icons/fa";
import API from "../API";
import TeacherImport from "./TeacherImport";

const ADMIN_ROLE_ID = 2;

// รหัสผู้ใช้ของตนเอง จาก payload ของ token (ใช้ล็อกช่องบทบาทของตนเอง; server ตรวจซ้ำ)
const currentUserId = () => {
  try {
    const payload = (localStorage.getItem("token") || "").split(".")[1];
    const json = atob(payload.replace(/-/g, "+").replace(/_/g, "/"));
    return String(JSON.parse(json).sub);
  } catch {
    return null;
  }
};

const inputCls = "w-full border p-1.5 rounded-lg text-sm";

const Permissions = () => {
  const myRoleId = localStorage.getItem("roleId");
  const isFacultyStaff = myRoleId === "3";
  // นำเข้าข้อมูลอาจารย์: แอดมินและเจ้าหน้าที่ประจำคณะ (server ตรวจซ้ำ)
  const canImportTeachers = myRoleId === String(ADMIN_ROLE_ID) || isFacultyStaff;
  // เจ้าหน้าที่ประจำคณะกำหนดบทบาทแอดมินไม่ได้ (server ตรวจซ้ำอีกชั้น)
  const assignableRoles = (list) =>
    isFacultyStaff ? list.filter((r) => Number(r.role_id) !== ADMIN_ROLE_ID) : list;
  const canManage = (user) => !(isFacultyStaff && Number(user.role_id) === ADMIN_ROLE_ID);
  const [users, setUsers] = useState([]);
  const [editingId, setEditingId] = useState(null);
  const [editForm, setEditForm] = useState(null); // ข้อมูลในแถวที่กำลังแก้ไข
  const [savingEdit, setSavingEdit] = useState(false);
  const myUserId = currentUserId();
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isImportOpen, setIsImportOpen] = useState(false);

  const [newUser, setNewUser] = useState({
    user_name: "",
    user_email: "",
    role: "choose",
    department_id: ""
  });

  const [department, setDepartment] = useState([]);
  const [roles, setRoles] = useState([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isAddingUser, setIsAddingUser] = useState(false);

  useEffect(() => {
    const fetchUsers = async () => {
      setIsLoading(true);
      try {
        const response = await API.get('/users');
        setUsers(response.data);
      } catch (err) {
        console.error('เกิดข้อผิดพลาดในการดึงข้อมูลผู้ใช้:', err);
        alert('ไม่สามารถโหลดข้อมูลผู้ใช้ได้');
      }
      setIsLoading(false);
    };
    fetchUsers();
  }, []);

  useEffect(() => {
    const fetchDepartment = async () => {
      setIsLoading(true);
      try {
        const response = await API.get('/department');
        if (Array.isArray(response.data)) {
          setDepartment(response.data);
        } else {
          console.error("ข้อมูลภาควิชาไม่เป็นอาเรย์:", response.data);
        }
      } catch (err) {
        console.error('เกิดข้อผิดพลาดในการดึงข้อมูลภาควิชา:', err);
        alert('ไม่สามารถโหลดข้อมูลภาควิชาได้');
      }
      setIsLoading(false);
    };
    fetchDepartment();
  }, []);

  useEffect(() => {
    const fetchRole = async () => {
      try {
        const response = await API.get("/role");
        if (response.data && Array.isArray(response.data)) {
          setRoles(response.data);
        } else {
          console.error("ข้อมูลบทบาทไม่ถูกต้อง:", response.data);
        }
      } catch (err) {
        console.error("เกิดข้อผิดพลาดในการดึงข้อมูลบทบาท:", err);
        alert('ไม่สามารถโหลดข้อมูลบทบาทได้');
      }
    };
    fetchRole();
  }, []);

  
  const handleEdit = (user) => {
    setEditingId(user.user_id);
    setEditForm({
      user_name: user.user_name || "",
      user_email: user.user_email || "",
      department_id: user.department_id != null ? String(user.department_id) : "",
      role_id: user.role_id != null ? String(user.role_id) : "",
    });
  };

  const setEdit = (name, value) => setEditForm((prev) => ({ ...prev, [name]: value }));

  const handleSave = async (id) => {
    const f = {
      ...editForm,
      user_name: editForm.user_name.trim(),
      user_email: editForm.user_email.trim().toLowerCase(),
    };
    if (!f.user_name || !f.user_email || !f.department_id || !f.role_id) {
      alert("กรุณากรอกข้อมูลให้ครบถ้วน");
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.user_email)) {
      alert("รูปแบบอีเมลไม่ถูกต้อง");
      return;
    }
    if (users.some((u) => u.user_id !== id && (u.user_email || "").trim().toLowerCase() === f.user_email)) {
      alert(`อีเมล ${f.user_email} มีอยู่ในระบบแล้ว`);
      return;
    }

    setSavingEdit(true);
    try {
      const res = await API.put(`/users/${id}`, f);
      setUsers(users.map((u) => (u.user_id === id ? { ...u, ...res.data.user } : u)));
      setEditingId(null);
      setEditForm(null);
      alert("บันทึกข้อมูลผู้ใช้สำเร็จ");
    } catch (err) {
      console.error("Error saving user:", err);
      alert(err.response?.data?.error || err.response?.data?.message || "ไม่สามารถบันทึกข้อมูลผู้ใช้ได้");
    } finally {
      setSavingEdit(false);
    }
  };

  const handleCancelEdit = () => {
    setEditingId(null); // ยกเลิกการแก้ไข
    setEditForm(null);
  };
  


  const handleDelete = (id) => {
    // ตรวจสอบว่า id มีค่าหรือไม่
    console.log(id);
    if (!id) {
      alert("ไม่พบข้อมูลที่ต้องการลบ");
      return;  // หากไม่มี id ให้หยุดการทำงาน
    }
  
    if (window.confirm("คุณแน่ใจหรือไม่ว่าต้องการลบข้อมูลนี้?")) {
      API
        .delete(`/users/${id}`)  // ส่ง id เป็น parameter
        .then((response) => {
          // เช็คว่า response มีข้อความตอบกลับที่ถูกต้องหรือไม่
          if (response.status === 200) {
            // ลบผู้ใช้จาก state โดยใช้ user_id
            setUsers(users.filter(user => user.user_id !== id)); // ใช้ user_id ตรงกับฐานข้อมูล
            alert("ลบข้อมูลสำเร็จ!"); // แจ้งเตือนเมื่อสำเร็จ
          }
        })
        .catch((error) => {
          console.error("เกิดข้อผิดพลาดในการลบ:", error);
          alert(error.response?.data?.message || error.response?.data?.error || "ไม่สามารถลบข้อมูลได้");
        });
    }
  };
  
  const resetNewUser = () =>
    setNewUser({ user_name: "", user_email: "", role: "choose", department_id: "" });

  const handleAddUser = async () => {
    const user_name = newUser.user_name.trim();
    const user_email = newUser.user_email.trim().toLowerCase();

    if (!user_name || !user_email || newUser.role === "choose" || !newUser.department_id) {
      alert("กรุณากรอกข้อมูลให้ครบถ้วน");
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(user_email)) {
      alert("รูปแบบอีเมลไม่ถูกต้อง");
      return;
    }
    if (users.some((u) => (u.user_email || "").trim().toLowerCase() === user_email)) {
      alert(`อีเมล ${user_email} มีอยู่ในระบบแล้ว`);
      return;
    }
    const selectedRole = roles.find((role) => role.role_name === newUser.role);
    if (!selectedRole) {
      alert("ไม่พบข้อมูลบทบาท");
      return;
    }

    const newUserData = {
      user_name,
      user_email,
      department_id: newUser.department_id,
      role: selectedRole.role_name,
    };

    setIsAddingUser(true);
    try {
      const response = await API.post("/users", newUserData);
      const created = response.data.user || {
        user_id: response.data.userId,
        ...newUserData,
        role_id: selectedRole.role_id,
        role_name: selectedRole.role_name,
        department_name: department.find(d => String(d.department_id) === String(newUserData.department_id))?.department_name,
      };
      setUsers((prevUsers) => [...prevUsers, created]);
      alert("เพิ่มผู้ใช้งานสำเร็จ!");
      setIsModalOpen(false);
      resetNewUser();
    } catch (err) {
      console.error("เกิดข้อผิดพลาดในการเพิ่มผู้ใช้:", err);
      alert(err.response?.data?.error || "เกิดข้อผิดพลาด ไม่สามารถเพิ่มผู้ใช้ได้");
    } finally {
      setIsAddingUser(false);
    }
  };

  return (
    <div className="container mx-auto p-4 mt-4 bg-white rounded-lg shadow-md rounded-xl">
      <h2 className="text-2xl font-bold mb-4 text-gray-700">จัดการสิทธิ์ผู้ใช้งาน</h2>
      <div className="flex flex-wrap gap-2 mb-4">
        <button
          className="flex items-center bg-blue-400 text-white px-4 py-2 rounded-full hover:bg-blue-500"
          onClick={() => setIsModalOpen(true)}
        >
          <FaUserPlus className="mr-2" />
          เพิ่มผู้ใช้
        </button>
        {canImportTeachers && (
          <button
            className="flex items-center bg-green-500 text-white px-4 py-2 rounded-full hover:bg-green-600"
            onClick={() => setIsImportOpen(true)}
          >
            <FaFileImport className="mr-2" />
            นำเข้าข้อมูลอาจารย์
          </button>
        )}
      </div>

      {isLoading ? (
        <div>กำลังโหลด...</div>
      ) : (
        <table className="w-full border-collapse border-t border-gray-300 rounded-xl">
          <thead>
            <tr className="text-gray-500 rounded-xl">
              <th className="py-2 text-left">ชื่อผู้ใช้งาน</th>
              <th className="py-2 text-left">อีเมล</th>
              <th className="py-2 text-left">ภาควิชา/หน่วยงาน</th>
              <th className="py-2 text-left">บทบาท</th>
              <th className="py-2 text-left">จัดการ</th>
            </tr>
          </thead>
          <tbody>
            {users.map((user) => (
              <tr key={user.user_id} className="border-t border-gray-300">
                {editingId === user.user_id && editForm ? (
                  <>
                    <td className="py-2 pr-2">
                      <input
                        type="text"
                        className={inputCls}
                        value={editForm.user_name}
                        onChange={(e) => setEdit("user_name", e.target.value)}
                        placeholder="ชื่อผู้ใช้งาน"
                      />
                    </td>
                    <td className="py-2 pr-2">
                      <input
                        type="email"
                        className={inputCls}
                        value={editForm.user_email}
                        onChange={(e) => setEdit("user_email", e.target.value)}
                        placeholder="อีเมล"
                      />
                    </td>
                    <td className="py-2 pr-2">
                      <select
                        className={inputCls}
                        value={editForm.department_id}
                        onChange={(e) => setEdit("department_id", e.target.value)}
                      >
                        <option value="">เลือกภาควิชา/หน่วยงาน</option>
                        {department.map((dept) => (
                          <option key={dept.department_id} value={dept.department_id}>
                            {dept.department_name}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="py-2 pr-2">
                      <select
                        className={inputCls}
                        value={editForm.role_id}
                        onChange={(e) => setEdit("role_id", e.target.value)}
                        disabled={String(user.user_id) === myUserId}
                        title={String(user.user_id) === myUserId ? "ไม่สามารถเปลี่ยนบทบาทของตนเองได้" : ""}
                      >
                        <option value="">เลือกบทบาท</option>
                        {(String(user.user_id) === myUserId ? roles : assignableRoles(roles)).map((role) => (
                          <option key={role.role_id} value={role.role_id}>
                            {role.role_name}
                          </option>
                        ))}
                      </select>
                    </td>
                  </>
                ) : (
                  <>
                    <td className="py-2">{user.user_name}</td>
                    <td className="py-2">{user.user_email}</td>
                    <td className="py-2">{user.department_name}</td>
                    <td className="py-2">{user.role_name}</td>
                  </>
                )}

                
                <td className="py-2 flex space-x-2">
                  {!canManage(user) ? (
                    <span className="text-xs text-gray-400">เฉพาะแอดมิน</span>
                  ) : (
                  <>
                  {editingId === user.user_id ? (
                    <>
                      <button
                        onClick={() => handleSave(user.user_id)} // บันทึกการเปลี่ยนแปลง
                        disabled={savingEdit}
                        title="บันทึก"
                        className="text-blue-500 hover:text-blue-700 bg-gray-100 rounded-lg p-2"
                      >
                        <FaSave />
                      </button>
                      <button
                          onClick={() => handleCancelEdit(user.role_name)}
                          className="text-gray-500 hover:text-gray-700 bg-gray-100 rounded-lg p-2"
                        >
                          <FaTimes />
                        </button>
                      </>
                    ) : (
                      <button
                        onClick={() => handleEdit(user)}
                        title="แก้ไข"
                         className="text-yellow-500 hover:text-yellow-700 bg-gray-100 rounded-lg p-2"
                      >
                        <FaEdit />
                      </button>
                  )}
                  <button
                    onClick={() => handleDelete(user.user_id)} // ลบผู้ใช้
                    className="text-red-500 hover:text-red-700 bg-gray-200 rounded-lg p-2"
                  >
                    <FaTrash />
                  </button>
                  </>
                  )}
                </td>

              </tr>
            ))}
          </tbody>
        </table>
      )}

      {isImportOpen && (
        <TeacherImport
          department={department}
          users={users}
          onImported={(created) => setUsers((prev) => [...prev, ...created])}
          onClose={() => setIsImportOpen(false)}
        />
      )}

      {isModalOpen && (
        <div className="fixed top-0 left-0 z-10 w-full h-full bg-gray-500 bg-opacity-50 flex justify-center items-center rounded-xl">
          <div className="bg-white p-6 rounded-xl shadow-md w-1/2">
            <h3 className="text-lg font-semibold mb-4">เพิ่มผู้ใช้งานใหม่</h3>
            <input
              type="text"
              className="w-full border p-2 rounded-xl mb-4"
              placeholder="ชื่อผู้ใช้งาน"
              value={newUser.user_name}
              onChange={(e) => setNewUser({ ...newUser, user_name: e.target.value })}
            />
            <input
              type="email"
              className="w-full border p-2 rounded-xl mb-4"
              placeholder="อีเมล"
              value={newUser.user_email}
              onChange={(e) => setNewUser({ ...newUser, user_email: e.target.value })}
            />
 
            <select
              className="w-full border p-2 rounded-xl mb-4"
              value={newUser.role}
              onChange={(e) => setNewUser({ ...newUser, role: e.target.value })}
            >
              <option value="choose">เลือกบทบาท</option>
              {assignableRoles(roles).map((role) => (
                <option key={role.role_id} value={role.role_name}>
                  {role.role_name}
                </option>
              ))}
            </select>


            <select
              className="w-full border p-2 rounded-xl mb-4"
              value={newUser.department_id}
              onChange={(e) => setNewUser({ ...newUser, department_id: e.target.value })}
            >
              <option value="">เลือกภาควิชา/หน่วยงาน</option>
              {department.map((dept) => (
                <option key={dept.department_id} value={dept.department_id}>
                  {dept.department_name}
                </option>
              ))}
            </select>
            <div className="flex justify-end space-x-4">
              <button
                onClick={() => { setIsModalOpen(false); resetNewUser(); }}
                className="bg-gray-400 text-white px-4 py-2 rounded-xl"
              >
                ยกเลิก
              </button>
              <button
                onClick={handleAddUser}
                className="bg-blue-500 text-white px-4 py-2 rounded-xl"
                disabled={isAddingUser}
              >
                {isAddingUser ? "กำลังเพิ่ม..." : "เพิ่มผู้ใช้งาน"}
              </button>
              
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default Permissions;