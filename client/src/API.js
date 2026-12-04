import axios from 'axios';

const API = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL,
});

// แนบ token ที่ได้จากการเข้าสู่ระบบไปกับทุกคำขอ
API.interceptors.request.use((config) => {
  const token = localStorage.getItem('token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// token หมดอายุหรือไม่ถูกต้อง -> ล้างข้อมูลแล้วกลับไปหน้าเข้าสู่ระบบ
API.interceptors.response.use(
  (response) => response,
  (error) => {
    const isLogin = error.config?.url?.endsWith('/login');
    if (error.response?.status === 401 && !isLogin) {
      ['token', 'roleId', 'userName', 'departmentId'].forEach((k) => localStorage.removeItem(k));
      if (window.location.pathname !== '/') {
        alert(error.response.data?.error || 'เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่');
        window.location.href = '/';
      }
    }
    return Promise.reject(error);
  }
);

export default API;
