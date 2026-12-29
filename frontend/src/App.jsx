import { useEffect } from 'react';
import { BrowserRouter, Routes, Route, Link } from 'react-router-dom';
import useAuthStore from './stores/useAuthStore';
import LoginPage from './pages/auth/LoginPage';
import RegisterPage from './pages/auth/RegisterPage';
import ForgotPasswordPage from './pages/auth/ForgotPasswordPage';
import ResetPasswordPage from './pages/auth/ResetPasswordPage';
import SocialCallbackPage from './pages/auth/SocialCallbackPage';

function HomePage() {
  const { user, logout } = useAuthStore();

  return (
    <div style={{ maxWidth: 720, margin: '48px auto', padding: 24 }}>
      <h1>Bicycle Shop</h1>
      {user ? (
        <div>
          <p>Xin chào, <strong>{user.name}</strong> ({user.email})</p>
          <button onClick={logout} style={{ padding: '8px 16px', cursor: 'pointer' }}>
            Đăng xuất
          </button>
        </div>
      ) : (
        <div style={{ display: 'flex', gap: 16 }}>
          <Link to="/login">Đăng nhập</Link>
          <Link to="/register">Đăng ký</Link>
        </div>
      )}
    </div>
  );
}

export default function App() {
  const fetchMe = useAuthStore((s) => s.fetchMe);

  useEffect(() => {
    fetchMe();
  }, [fetchMe]);

  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/reset-password" element={<ResetPasswordPage />} />
        <Route path="/auth/social-callback" element={<SocialCallbackPage />} />
      </Routes>
    </BrowserRouter>
  );
}
