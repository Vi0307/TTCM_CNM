import { useState, useEffect } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import useAuthStore from '../../stores/useAuthStore';
import { authApi } from '../../api/auth';
import AuthLayout from '../../components/common/AuthLayout';

const labelStyle = { display: 'block', fontSize: 15, fontWeight: 600, marginBottom: 8, color: '#111827' };
const inputStyle = { width: '100%', padding: '12px 14px', borderRadius: 8, border: '1px solid #d1d5db', fontSize: 16, boxSizing: 'border-box', outline: 'none' };
const primaryBtnStyle = { width: '100%', padding: '13px 16px', borderRadius: 8, border: 'none', backgroundColor: '#1239E6', color: '#ffffff', fontSize: 16, fontWeight: 600, cursor: 'pointer' };
const socialBtnStyle = { flex: 1, padding: '11px 14px', borderRadius: 8, border: '1px solid #d1d5db', backgroundColor: '#ffffff', color: '#111827', fontSize: 15, fontWeight: 600, cursor: 'pointer' };

export default function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const login = useAuthStore((s) => s.login);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const oauthError = searchParams.get('error');
    if (oauthError === 'account_locked') {
      setError('Tài khoản của bạn đã bị khóa.');
    } else if (oauthError) {
      setError(`Đăng nhập mạng xã hội thất bại (${oauthError}).`);
    }
  }, [searchParams]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const data = await login({ email, password, remember });
      // Tài khoản admin vào thẳng trang quản trị (hoặc quay lại đường dẫn /admin/* trước đó).
      if (data?.user?.role === 'admin') {
        const from = location.state?.from;
        const target =
          typeof from === 'string' && from.startsWith('/admin') ? from : '/admin';
        navigate(target, { replace: true });
      } else {
        navigate('/');
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Đăng nhập thất bại.');
    } finally {
      setLoading(false);
    }
  };

  const handleSocialLogin = async (provider) => {
    setError('');
    try {
      const { data } = await authApi.getSocialRedirectUrl(provider);
      window.location.href = data.url;
    } catch (err) {
      setError(err.response?.data?.message || `Không thể kết nối ${provider}.`);
    }
  };

  return (
    <AuthLayout title="Đăng nhập">
      {error && (
        <div style={{ backgroundColor: '#fef2f2', color: '#dc2626', padding: '10px 12px', borderRadius: 8, marginBottom: 16, fontSize: 14 }}>
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div>
          <label style={labelStyle}>Email</label>
          <input
            type="email"
            placeholder="ban@email.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            style={inputStyle}
          />
        </div>

        <div>
          <label style={labelStyle}>Mật khẩu</label>
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            style={inputStyle}
          />
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 14 }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#374151', cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={remember}
              onChange={(e) => setRemember(e.target.checked)}
              style={{ width: 16, height: 16, cursor: 'pointer' }}
            />
            <span>Nhớ đăng nhập</span>
          </label>
          <Link to="/forgot-password" style={{ color: '#1239E6', textDecoration: 'underline', fontWeight: 500 }}>
            Quên mật khẩu?
          </Link>
        </div>

        <button type="submit" disabled={loading} style={{ ...primaryBtnStyle, marginTop: 4 }}>
          {loading ? 'Đang xử lý...' : 'Đăng nhập'}
        </button>
      </form>

      <div style={{ margin: '20px 0 12px', fontSize: 14, color: '#4b5563' }}>
        Hoặc đăng nhập bằng
      </div>

      <div style={{ display: 'flex', gap: 12 }}>
        <button type="button" onClick={() => handleSocialLogin('google')} style={socialBtnStyle}>
          Google
        </button>
        <button type="button" onClick={() => handleSocialLogin('facebook')} style={socialBtnStyle}>
          Facebook
        </button>
      </div>

      <div style={{ marginTop: 20, fontSize: 14, color: '#374151' }}>
        Chưa có tài khoản?{' '}
        <Link to="/register" style={{ color: '#1239E6', fontWeight: 600, textDecoration: 'underline' }}>
          Đăng ký
        </Link>
      </div>
    </AuthLayout>
  );
}
