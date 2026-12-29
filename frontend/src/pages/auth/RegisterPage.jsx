import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import useAuthStore from '../../stores/useAuthStore';

export default function RegisterPage() {
  const navigate = useNavigate();
  const register = useAuthStore((s) => s.register);

  const [form, setForm] = useState({
    name: '',
    email: '',
    password: '',
    password_confirmation: '',
    phone: '',
    address: '',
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

  return (
    <div style={{ maxWidth: 420, margin: '48px auto', padding: 24, border: '1px solid #e5e7eb', borderRadius: 8 }}>
      <h2 style={{ marginBottom: 16 }}>Đăng ký tài khoản</h2>
      {error && <div style={{ color: '#dc2626', marginBottom: 12 }}>{error}</div>}

      <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <input name="name" placeholder="Họ tên" value={form.name} onChange={handleChange} required style={{ padding: 10, borderRadius: 6, border: '1px solid #d1d5db' }} />
        <input name="email" type="email" placeholder="Email" value={form.email} onChange={handleChange} required style={{ padding: 10, borderRadius: 6, border: '1px solid #d1d5db' }} />
        <input name="phone" placeholder="Số điện thoại (tùy chọn)" value={form.phone} onChange={handleChange} style={{ padding: 10, borderRadius: 6, border: '1px solid #d1d5db' }} />
        <input name="address" placeholder="Địa chỉ (tùy chọn)" value={form.address} onChange={handleChange} style={{ padding: 10, borderRadius: 6, border: '1px solid #d1d5db' }} />
        <input name="password" type="password" placeholder="Mật khẩu (tối thiểu 6 ký tự)" value={form.password} onChange={handleChange} required style={{ padding: 10, borderRadius: 6, border: '1px solid #d1d5db' }} />
        <input name="password_confirmation" type="password" placeholder="Xác nhận mật khẩu" value={form.password_confirmation} onChange={handleChange} required style={{ padding: 10, borderRadius: 6, border: '1px solid #d1d5db' }} />
        <button type="submit" disabled={loading} style={{ padding: 10, borderRadius: 6, cursor: 'pointer' }}>
          {loading ? 'Đang xử lý...' : 'Đăng ký'}
        </button>
      </form>

      <div style={{ marginTop: 12, fontSize: 14 }}>
        <Link to="/login">Đã có tài khoản? Đăng nhập</Link>
      </div>
    </div>
  );
}

