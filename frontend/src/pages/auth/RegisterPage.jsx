import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import useAuthStore from '../../stores/useAuthStore';
import { authApi } from '../../api/auth';
import AuthLayout from '../../components/common/AuthLayout';

const labelStyle = { display: 'block', fontSize: 15, fontWeight: 600, marginBottom: 8, color: '#111827' };
const inputStyle = { width: '100%', padding: '12px 14px', borderRadius: 8, border: '1px solid #d1d5db', fontSize: 16, boxSizing: 'border-box', outline: 'none' };
const primaryBtnStyle = { width: '100%', padding: '13px 16px', borderRadius: 8, border: 'none', backgroundColor: '#1239E6', color: '#ffffff', fontSize: 16, fontWeight: 600, cursor: 'pointer' };
const socialBtnStyle = { flex: 1, padding: '11px 14px', borderRadius: 8, border: '1px solid #d1d5db', backgroundColor: '#ffffff', color: '#111827', fontSize: 15, fontWeight: 600, cursor: 'pointer' };

export default function RegisterPage() {
  const navigate = useNavigate();
  const register = useAuthStore((s) => s.register);

  const [form, setForm] = useState({
    name: '',
    email: '',
    password: '',
    password_confirmation: '',
  });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleChange = (e) => {
    setForm((prev) => ({ ...prev, [e.target.name]: e.target.value }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await register(form);
      navigate('/');
    } catch (err) {
      const errors = err.response?.data?.errors;
      const firstError = errors ? Object.values(errors).flat()[0] : null;
      setError(firstError || err.response?.data?.message || 'Đăng ký thất bại.');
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
    <AuthLayout title="Đăng ký">
      {error && (
        <div style={{ backgroundColor: '#fef2f2', color: '#dc2626', padding: '10px 12px', borderRadius: 8, marginBottom: 16, fontSize: 14 }}>
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div>
          <label style={labelStyle}>Họ và tên</label>
          <input name="name" value={form.name} onChange={handleChange} required style={inputStyle} />
        </div>

        <div>
          <label style={labelStyle}>Email</label>
          <input name="email" type="email" placeholder="ban@email.com" value={form.email} onChange={handleChange} required style={inputStyle} />
        </div>

        <div>
          <label style={labelStyle}>Mật khẩu</label>
          <input name="password" type="password" value={form.password} onChange={handleChange} required style={inputStyle} />
          <div style={{ fontSize: 12, color: '#6b7280', marginTop: 4 }}>Ít nhất 6 ký tự</div>
        </div>

        <div>
          <label style={labelStyle}>Nhập lại mật khẩu</label>
          <input name="password_confirmation" type="password" value={form.password_confirmation} onChange={handleChange} required style={inputStyle} />
        </div>

        <button type="submit" disabled={loading} style={{ ...primaryBtnStyle, marginTop: 4 }}>
          {loading ? 'Đang xử lý...' : 'Đăng ký'}
        </button>
      </form>

      <div style={{ margin: '20px 0 12px', fontSize: 14, color: '#4b5563' }}>
        Hoặc đăng ký bằng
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
        Đã có tài khoản?{' '}
        <Link to="/login" style={{ color: '#1239E6', fontWeight: 600, textDecoration: 'underline' }}>
          Đăng nhập
        </Link>
      </div>
    </AuthLayout>
  );
}
