import { useEffect, useState } from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { updatePasswordApi, updateProfileApi } from '../../api/profileApi.js';
import useAuthStore from '../../stores/useAuthStore.js';
import './ProfilePage.css';

const TABS = [
  { id: 'orders', label: 'Đơn hàng' },
  { id: 'info', label: 'Thông tin cá nhân' },
  { id: 'password', label: 'Đổi mật khẩu' },
];

function ProfilePage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { user, token, loading, setUser, logout } = useAuthStore();

  const tabFromUrl = searchParams.get('tab');
  const activeTab =
    tabFromUrl === 'orders' || tabFromUrl === 'password' ? tabFromUrl : 'info';

  // Form thông tin cá nhân
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [infoSaving, setInfoSaving] = useState(false);
  const [infoAlert, setInfoAlert] = useState({ type: '', text: '' });

  // Form đổi mật khẩu
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pwdSaving, setPwdSaving] = useState(false);
  const [pwdAlert, setPwdAlert] = useState({ type: '', text: '' });

  const isPreview = searchParams.get('preview') === '1' && !token;
  const displayUser = isPreview
    ? {
        name: 'Nguyễn Văn An',
        email: 'an.nguyen@velotech.vn',
        phone: '0901 234 567',
        address: '10/3 Hải Sơn',
        email_verified_at: '2026-12-29T00:00:00Z',
      }
    : user;

  useEffect(() => {
    if (displayUser) {
      setName(displayUser.name || '');
      setPhone(displayUser.phone || '');
      setAddress(displayUser.address || '');
    }
  }, [displayUser?.name, displayUser?.phone, displayUser?.address]);

  if (!token && !isPreview) {
    return <Navigate to="/login" replace />;
  }

  function handleSelectTab(tabId) {
    setInfoAlert({ type: '', text: '' });
    setPwdAlert({ type: '', text: '' });
    const nextParams = {};
    if (tabId !== 'info') nextParams.tab = tabId;
    if (isPreview) nextParams.preview = '1';
    setSearchParams(nextParams);
  }

  async function handleLogout() {
    await logout();
    navigate('/');
  }

  async function handleSaveInfo(event) {
    event.preventDefault();
    setInfoAlert({ type: '', text: '' });

    try {
      setInfoSaving(true);
      const res = await updateProfileApi({ name, phone, address });
      if (res.user) {
        setUser(res.user);
      }
      setInfoAlert({
        type: 'success',
        text: res.message || 'Đã cập nhật thông tin cá nhân.',
      });
    } catch (error) {
      const firstError =
        error.response?.data?.errors &&
        Object.values(error.response.data.errors)[0]?.[0];
      setInfoAlert({
        type: 'error',
        text:
          firstError ||
          error.response?.data?.message ||
          'Không thể cập nhật thông tin.',
      });
    } finally {
      setInfoSaving(false);
    }
  }

  async function handleChangePassword(event) {
    event.preventDefault();
    setPwdAlert({ type: '', text: '' });

    if (newPassword.length < 8) {
      setPwdAlert({
        type: 'error',
        text: 'Mật khẩu mới phải có ít nhất 8 ký tự.',
      });
      return;
    }

    if (newPassword !== confirmPassword) {
      setPwdAlert({
        type: 'error',
        text: 'Mật khẩu nhập lại không khớp.',
      });
      return;
    }

    try {
      setPwdSaving(true);
      const res = await updatePasswordApi({
        current_password: currentPassword,
        password: newPassword,
        password_confirmation: confirmPassword,
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPwdAlert({
        type: 'success',
        text: res.message || 'Đổi mật khẩu thành công.',
      });
    } catch (error) {
      const firstError =
        error.response?.data?.errors &&
        Object.values(error.response.data.errors)[0]?.[0];
      setPwdAlert({
        type: 'error',
        text:
          firstError ||
          error.response?.data?.message ||
          'Không thể đổi mật khẩu.',
      });
    } finally {
      setPwdSaving(false);
    }
  }

  return (
    <section className="profile-page">
      <div className="shop-container">
        <div className="profile-header">
          <h1 className="profile-title">
            {displayUser?.name || (loading ? 'Đang tải...' : 'Tài khoản')}
          </h1>
          <button
            type="button"
            className="profile-logout-btn"
            onClick={handleLogout}
          >
            Đăng xuất
          </button>
        </div>

        <div className="profile-tabs" role="tablist" aria-label="Quản lý tài khoản">
          {TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.id}
              className={`profile-tab-btn ${
                activeTab === tab.id ? 'is-active' : ''
              }`}
              onClick={() => handleSelectTab(tab.id)}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {activeTab === 'orders' && (
          <div className="profile-orders-empty">
            <p>Chức năng quản lý đơn hàng đang được phát triển.</p>
          </div>
        )}

        {activeTab === 'info' && (
          <form className="profile-form" onSubmit={handleSaveInfo}>
            <div className="profile-email-block">
              <span className="profile-field-label">Email</span>
              <p className="profile-email-value">
                {displayUser?.email || '—'}
                {displayUser?.email
                  ? displayUser.email_verified_at
                    ? ', đã xác thực'
                    : ', chưa xác thực'
                  : ''}
              </p>
            </div>

            <div className="profile-field">
              <label htmlFor="profile-name" className="profile-field-label">
                Họ và tên
              </label>
              <input
                id="profile-name"
                type="text"
                className="profile-input"
                value={name}
                onChange={(event) => setName(event.target.value)}
                required
              />
            </div>

            <div className="profile-field">
              <label htmlFor="profile-phone" className="profile-field-label">
                Số điện thoại
              </label>
              <input
                id="profile-phone"
                type="tel"
                className="profile-input"
                value={phone}
                onChange={(event) => setPhone(event.target.value)}
              />
            </div>

            <div className="profile-field">
              <label htmlFor="profile-address" className="profile-field-label">
                Địa chỉ
              </label>
              <input
                id="profile-address"
                type="text"
                className="profile-input"
                value={address}
                onChange={(event) => setAddress(event.target.value)}
              />
            </div>

            {infoAlert.text && (
              <div
                className={`profile-alert ${
                  infoAlert.type === 'error'
                    ? 'profile-alert--error'
                    : 'profile-alert--success'
                }`}
              >
                {infoAlert.text}
              </div>
            )}

            <button
              type="submit"
              className="profile-submit-btn"
              disabled={infoSaving}
            >
              {infoSaving ? 'Đang lưu...' : 'Lưu thông tin'}
            </button>
          </form>
        )}

        {activeTab === 'password' && (
          <form className="profile-form" onSubmit={handleChangePassword}>
            <div className="profile-field">
              <label
                htmlFor="profile-current-password"
                className="profile-field-label"
              >
                Mật khẩu hiện tại
              </label>
              <input
                id="profile-current-password"
                type="password"
                className="profile-input"
                value={currentPassword}
                onChange={(event) => setCurrentPassword(event.target.value)}
                required
              />
            </div>

            <div className="profile-field">
              <label
                htmlFor="profile-new-password"
                className="profile-field-label"
              >
                Mật khẩu mới
              </label>
              <input
                id="profile-new-password"
                type="password"
                className="profile-input"
                value={newPassword}
                onChange={(event) => setNewPassword(event.target.value)}
                minLength={8}
                required
              />
              <p className="profile-hint">Ít nhất 8 ký tự</p>
            </div>

            <div className="profile-field">
              <label
                htmlFor="profile-confirm-password"
                className="profile-field-label"
              >
                Nhập lại mật khẩu mới
              </label>
              <input
                id="profile-confirm-password"
                type="password"
                className="profile-input"
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                minLength={8}
                required
              />
            </div>

            {pwdAlert.text && (
              <div
                className={`profile-alert ${
                  pwdAlert.type === 'error'
                    ? 'profile-alert--error'
                    : 'profile-alert--success'
                }`}
              >
                {pwdAlert.text}
              </div>
            )}

            <button
              type="submit"
              className="profile-submit-btn profile-submit-btn--full"
              disabled={pwdSaving}
            >
              {pwdSaving ? 'Đang cập nhật...' : 'Đổi mật khẩu'}
            </button>
          </form>
        )}
      </div>
    </section>
  );
}

export default ProfilePage;
