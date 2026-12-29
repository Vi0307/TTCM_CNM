import { useState } from 'react';
import { Link } from 'react-router-dom';
import { authApi } from '../../api/auth';
import AuthLayout from '../../components/common/AuthLayout';

const labelStyle = { display: 'block', fontSize: 15, fontWeight: 600, marginBottom: 8, color: '#111827' };
const inputStyle = { width: '100%', padding: '12px 14px', borderRadius: 8, border: '1px solid #d1d5db', fontSize: 16, boxSizing: 'border-box', outline: 'none' };
const primaryBtnStyle = { width: '100%', padding: '13px 16px', borderRadius: 8, border: 'none', backgroundColor: '#1239E6', color: '#ffffff', fontSize: 16, fontWeight: 600, cursor: 'pointer' };

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [debugUrl, setDebugUrl] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setMessage('');
    setDebugUrl('');
    setLoading(true);
    try {
      const { data } = await authApi.forgotPassword(email);
      setMessage(data.message);
      if (data.debug_reset_url) {
        setDebugUrl(data.debug_reset_url);
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Có lỗi xảy ra.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout title="Quên mật khẩu">
      <p style={{ fontSize: 15, color: '#4b5563', marginBottom: 20, marginTop: -16 }}>
        Nhập email đã đăng ký, chúng tôi sẽ gửi liên kết đặt lại mật khẩu cho bạn.
      </p>

      {error && (
        <div style={{ backgroundColor: '#fef2f2', color: '#dc2626', padding: '10px 12px', borderRadius: 8, marginBottom: 16, fontSize: 14 }}>
          {error}
        </div>
      )}
      {message && (
        <div style={{ backgroundColor: '#f0fdf4', color: '#16a34a', padding: '10px 12px', borderRadius: 8, marginBottom: 16, fontSize: 14 }}>
          {message}
        </div>
      )}
      {debugUrl && (
        <div style={{ marginBottom: 16, fontSize: 13, wordBreak: 'break-all' }}>
          Link test local: <a href={debugUrl} style={{ color: '#1239E6' }}>{debugUrl}</a>
        </div>
      )}

      <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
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

        <button type="submit" disabled={loading} style={primaryBtnStyle}>
          {loading ? 'Đang gửi...' : 'Gửi liên kết đặt lại mật khẩu'}
        </button>
      </form>

      <div style={{ marginTop: 20, fontSize: 14 }}>
        <Link to="/login" style={{ color: '#1239E6', fontWeight: 600, textDecoration: 'underline' }}>
          Quay lại đăng nhập
        </Link>
      </div>
    </AuthLayout>
  );
}
