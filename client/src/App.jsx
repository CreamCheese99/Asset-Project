import { BrowserRouter as Router, Routes, Route } from 'react-router-dom'
import Layout from './components/layout/Layout'
import Home from './pages/Home'
import ManageAssets from './pages/ManageAssets'
import ManagePermissions from './pages/ManagePermissions'
// import AssetList from './pages/AssetList'
import AddAsset from './pages/AddAsset' 
import ManagePerInfo from './pages/ManagePerInfo'
import Login from './pages/Login'
import ShowInfo from './pages/ShowInfo'
import EditInfo from './pages/EditInfo'
import GuideBook from './pages/GuideBook'
import Backup from './pages/Backup'

import { useEffect, useState } from 'react';
import { canEditAssets } from './constants/options';

  

// แสดงหน้าเฉพาะบทบาทที่กำหนด (ให้ตรงกับเมนูใน Header)
const RoleRoute = ({ roles, children }) => {
  const roleId = localStorage.getItem('roleId');
  return roles.includes(roleId)
    ? children
    : <div className="text-center py-10 text-red-500">คุณไม่มีสิทธิ์ในการเข้าถึงหน้านี้</div>;
};

function App() {

  const [roleId, setRoleId] = useState(localStorage.getItem('roleId')); // ดึง roleId จาก localStorage
  
  return (
    <Router>
      <Routes>
        <Route path="/" element={<Layout />}>
          <Route index element={<Login />} />
          <Route path="manage-assets" element={<ManageAssets />} />
          <Route path="manage-permissions" element={<RoleRoute roles={['2', '3']}><ManagePermissions /></RoleRoute>} />
          {/* <Route path="asset-list" element={<AssetList />} /> */}
          {/* <Route path="add-asset" element={<AddAsset />} />  */}

          {/* เส้นทางที่ป้องกันการเข้าถึงสำหรับ AddAsset */}
        <Route 
          path="/add-asset" 
          element={
            canEditAssets(roleId) ? (
              <AddAsset />
            ) : (
              <div>คุณไม่มีสิทธิ์ในการเข้าถึงหน้านี้ เนื่องจากเป็นส่วนเพิ่มข้อมูลครุภัณฑ์ ของเจ้าหน้าที่ประจำคณะและเจ้าหน้าที่ภาควิชาเท่านั้น</div> // แสดงข้อความการเข้าถึงถูกปฏิเสธหรือเปลี่ยนเส้นทาง
            )
          } 
        />


          <Route path="manage-personal-info" element={<RoleRoute roles={['3']}><ManagePerInfo/></RoleRoute>} />
          <Route path="/home" element={<Home/>}/>
          <Route path="/show-info/:id" element={<ShowInfo/>}/>
          <Route path="/edit-info/:id" element={<EditInfo/>}/>
          <Route path="/guidebook" element={<GuideBook/>}/>
          <Route path="/backup" element={<RoleRoute roles={['2', '3']}><Backup /></RoleRoute>} />
          
        </Route>
      </Routes>
    </Router>
  )
}
export default App



