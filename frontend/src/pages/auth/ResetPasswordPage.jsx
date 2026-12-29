import { useState, useEffect } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { authApi } from '../../api/auth';
import AuthLayout from '../../components/common/AuthLayout';

const labelStyle = { display: 'block', fontSize: 15, fontWeight: 600, marginBottom: 8, color: '#111827' };
const inputStyle = { width: '100%', padding: '12px 14px', borderRadius: 8, border: '1px solid #d1d5db', fontSize: 16, boxSizing: 'border-box', outline: 'none' };
const primaryBtnStyle = { width: '100%', padding: '13px 16px', borderRadius: 8, border: 'none', backgroundColor: '#1239E6', color: '#ffffff', fontSize: 16, fontWeight: 600, cursor: 'pointer' };

export default function ResetPasswordPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const email = searchParams.get('email') || '';
  const token = searchParams.get('token') || '';

  const [checking, setChecking] = useState(true);
  const [tokenValid, setTokenValid] = useState(false);
  const [password, setPassword] = useState('');
  const [passwordConfirmation, setPasswordConfirmation] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!token || !email) {
      setTokenValid(false);
      setError('Liên kết đặt lại mật khẩu không hợp lệ hoặc thiếu token.');
      setChecking(false);
      return;
    }

    authApi.verifyResetToken(token, email)
      .then(() => {
        setTokenValid(true);
      })
      .catch((err) => {
        setTokenValid(false);
        setError(err.response?.data?.message || 'Liên kết đặt lại mật khẩu không hợp lệ hoặc đã hết hạn.');
      })
      .finally(() => {
        setChecking(false);
      });
  }, [token, email]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setMessage('');
    setLoading(true);
    try {
      const { data } = await authApi.resetPassword({
        token,
        email,
        password,
        password_confirmation: passwordConfirmation,
      });
      setMessage(data.message);
      setTimeout(() => navigate('/login'), 1500);
    } catch (err) {
      setError(err.response?.data?.message || 'Đặt lại mật khẩu thất bại.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout title="Đặt lại mật khẩu">
      {checking ? (
        <p style={{ fontSize: 15, color: '#4b5563' }}>Đang xác thực liên kết...</p>
      ) : !tokenValid ? (
        <div>
          <div style={{ backgroundColor: '#fef2f2', color: '#dc2626', padding: '12px 14px', borderRadius: 8, marginBottom: 20, fontSize: 15 }}>
            {error}
          </div>
          <Link to="/forgot-password" style={{ color: '#1239E6', fontWeight: 600, textDecoration: 'underline', fontSize: 15 }}>
            Yêu cầu liên kết đặt lại mật khẩu mới
          </Link>
        </div>
      ) : (
        <>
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

          <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
            <div>
              <label style={labelStyle}>Email</label>
              <input type="email" value={email} disabled style={{ ...inputStyle, backgroundColor: '#f3f4f6', color: '#6b7280' }} />
            </div>
            <div>
              <label style={labelStyle}>Mật khẩu mới</label>
              <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required style={inputStyle} />
            </div>
            <div>
              <label style={labelStyle}>Nhập lại mật khẩu mới</label>
              <input type="password" value={passwordConfirmation} onChange={(e) => setPasswordConfirmation(e.target.value)} required style={inputStyle} />
            </div>
            <button type="submit" disabled={loading} style={primaryBtnStyle}>
              {loading ? 'Đang cập nhật...' : 'Cập nhật mật khẩu'}
            </button>
          </form>

          <div style={{ marginTop: 20, fontSize: 14 }}>
            <Link to="/login" style={{ color: '#1239E6', fontWeight: 600, textDecoration: 'underline' }}>
              Quay lại đăng nhập
            </Link>
          </div>
        </>
      )}
    </AuthLayout>
  );
}
