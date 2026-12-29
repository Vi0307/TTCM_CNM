import { useState, useEffect } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import useAuthStore from '../../stores/useAuthStore';
import { authApi } from '../../api/auth';

export default function LoginPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const login = useAuthStore((s) => s.login);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const oauthError = searchParams.get('error');
    if (oauthError) {
      setError(`Đăng nhập mạng xã hội thất bại (${oauthError}).`);
    }
  }, [searchParams]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await login({ email, password });
      navigate('/');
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
    <div style={{ maxWidth: 420, margin: '48px auto', padding: 24, border: '1px solid #e5e7eb', borderRadius: 8 }}>
      <h2 style={{ marginBottom: 16 }}>Đăng nhập</h2>
      {error && <div style={{ color: '#dc2626', marginBottom: 12 }}>{error}</div>}

      <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <input
          type="email"
          placeholder="Email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
          style={{ padding: 10, borderRadius: 6, border: '1px solid #d1d5db' }}
        />
        <input
          type="password"
          placeholder="Mật khẩu"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
          style={{ padding: 10, borderRadius: 6, border: '1px solid #d1d5db' }}
        />
        <button type="submit" disabled={loading} style={{ padding: 10, borderRadius: 6, cursor: 'pointer' }}>
          {loading ? 'Đang xử lý...' : 'Đăng nhập'}
        </button>
      </form>

      <div style={{ marginTop: 12, display: 'flex', justifyContent: 'space-between', fontSize: 14 }}>
        <Link to="/forgot-password">Quên mật khẩu?</Link>
        <Link to="/register">Chưa có tài khoản? Đăng ký</Link>
      </div>

      <hr style={{ margin: '20px 0' }} />

      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <button type="button" onClick={() => handleSocialLogin('google')} style={{ padding: 10, borderRadius: 6, cursor: 'pointer' }}>
          Đăng nhập với Google
        </button>
        <button type="button" onClick={() => handleSocialLogin('facebook')} style={{ padding: 10, borderRadius: 6, cursor: 'pointer' }}>
          Đăng nhập với Facebook
        </button>
      </div>
    </div>
  );
}

