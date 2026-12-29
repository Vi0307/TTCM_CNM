import { useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import useAuthStore from '../../stores/useAuthStore';

export default function SocialCallbackPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const setToken = useAuthStore((s) => s.setToken);
  const fetchMe = useAuthStore((s) => s.fetchMe);

  useEffect(() => {
    const token = searchParams.get('token');
    if (!token) {
      navigate('/login?error=missing_token');
      return;
    }
    setToken(token);
    fetchMe().then(() => navigate('/'));
  }, [searchParams, setToken, fetchMe, navigate]);

  return <div style={{ textAlign: 'center', marginTop: 48 }}>Đang hoàn tất đăng nhập...</div>;
}

