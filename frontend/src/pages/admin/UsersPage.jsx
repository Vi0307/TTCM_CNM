// Danh sách người dùng và xác nhận khóa, mở khóa tài khoản khách hàng.
import { useEffect, useState } from 'react';
import axiosClient from '../../api/axiosClient.js';
import AdminPageHeader from '../../components/admin/AdminPageHeader.jsx';
import AdminPagination from '../../components/admin/AdminPagination.jsx';
import AdminTableCard from '../../components/admin/AdminTableCard.jsx';
import AdminToast from '../../components/admin/AdminToast.jsx';
import ConfirmDeleteModal from '../../components/admin/ConfirmDeleteModal.jsx';
import './UsersPage.css';

const loginLabels = { email: 'Email', google: 'Google', facebook: 'Facebook' };

// Laravel lưu UTC; ngày đăng ký hiển thị dd/mm/yyyy theo giờ Việt Nam (UTC+7).
const vietnamDate = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Ho_Chi_Minh',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
});

function formatRegisterDate(value) {
  if (!value) return '—';
  const stamp = String(value).replace(' ', 'T');
  const date = new Date(/(Z|[+-]\d{2}:?\d{2})$/i.test(stamp) ? stamp : `${stamp}Z`);
  return Number.isNaN(date.getTime()) ? String(value) : vietnamDate.format(date);
}

function errorMessage(error, fallback) {
  if (!error.response) return 'Không kết nối được máy chủ. Vui lòng kiểm tra mạng và thử lại.';
  if (error.response.status >= 500) return fallback;
  return error.response.data?.message || fallback;
}

export default function UsersPage() {
  const [query, setQuery] = useState({ search: '', page: 1 });
  const [result, setResult] = useState(null);
  const [target, setTarget] = useState(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [notice, setNotice] = useState('');

  // Chỉ cho thao tác khi bảng khớp với từ khóa và trang đang chọn.
  const busy = result?.query !== query;
  const users = result?.users ?? [];
  const meta = result?.meta;
  const unlocking = target?.is_locked;
  const action = unlocking ? 'Mở khóa' : 'Khóa';

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const search = query.search.trim();
    const timer = setTimeout(async () => {
      try {
        const { data } = await axiosClient.get('/admin/users', {
          params: { search, page: query.page }, signal,
        });
        if (signal.aborted) return;
        if (query.page > data.meta.last_page) {
          setQuery({ ...query, page: data.meta.last_page });
          return;
        }
        setResult({ query, users: data.data, meta: data.meta });
      } catch (error) {
        if (!signal.aborted) {
          setResult({ query, error: errorMessage(error, 'Không tải được danh sách người dùng.') });
        }
      }
    }, search && query.page === 1 ? 350 : 0);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  async function changeLock() {
    if (!target || saving || busy) return;
    setSaving(true);
    setSaveError('');
    try {
      const { data } = await axiosClient.patch(`/admin/users/${target.id}/lock`, {
        is_locked: !target.is_locked,
      });
      // Chỉ cập nhật dòng đã được máy chủ xác nhận, giữ nguyên trang và từ khóa.
      setResult(current => ({
        ...current,
        users: current.users.map(user => user.id === data.data.id ? { ...user, ...data.data } : user),
      }));
      setTarget(null);
      setNotice(data.message);
    } catch (error) {
      setSaveError(errorMessage(error, 'Không cập nhật được trạng thái tài khoản. Vui lòng thử lại.'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="admin-users">
      <AdminPageHeader
        title="Người dùng"
        actions={
          <button type="button" className="admin-btn admin-btn--secondary"
            disabled={busy || Boolean(target)} onClick={() => setQuery({ ...query })}>
            Tải lại
          </button>
        }
      />
      <AdminTableCard
        toolbar={
          <div className="admin-search-box">
            <svg className="admin-search-box__icon" viewBox="0 0 24 24" fill="none"
              stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <circle cx="11" cy="11" r="8" />
              <path d="m21 21-4.3-4.3" />
            </svg>
            <input type="search" className="admin-search-box__input" maxLength={255}
              aria-label="Tìm theo họ tên hoặc email" placeholder="Tìm theo họ tên hoặc email..."
              value={query.search} disabled={Boolean(target)}
              onChange={event => setQuery({ search: event.target.value, page: 1 })} />
          </div>
        }
        meta={busy ? 'Đang cập nhật...' : meta && `${meta.total} người dùng`}
        loading={busy && !meta}
        loadingText="Đang tải danh sách người dùng..."
        refreshing={busy && Boolean(meta)}
        isEmpty={!result?.error && users.length === 0}
        emptyTitle={query.search.trim() ? 'Không tìm thấy người dùng phù hợp' : 'Chưa có người dùng'}
        emptyDescription={query.search.trim() ? 'Thử tìm bằng tên hoặc email khác.' : ''}
      >
        {result?.error ? (
          <div className="admin-table-state" role="alert">
            <p className="admin-table-state__title">{result.error}</p>
            <button type="button" className="admin-btn admin-btn--secondary admin-table-state__action"
              onClick={() => setQuery({ ...query })}>Thử lại</button>
          </div>
        ) : (
          <table className="admin-data-table users-table" aria-label="Danh sách người dùng">
            <thead>
              <tr>
                <th scope="col" className="users-col--user">Người dùng</th>
                <th scope="col" className="users-col--phone">SĐT</th>
                <th scope="col" className="users-col--role">Vai trò</th>
                <th scope="col" className="users-col--login">Đăng nhập bằng</th>
                <th scope="col" className="users-col--verify">Xác thực email</th>
                <th scope="col" className="users-col--date">Ngày đăng ký</th>
                <th scope="col" className="users-col--orders users-col--center">Số đơn</th>
                <th scope="col" className="users-col--status users-col--center">Trạng thái</th>
                <th scope="col" className="users-col--actions users-col--center">Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {users.map(user => {
                const loginText = user.is_guest
                  ? '—'
                  : user.login_methods.map(method => loginLabels[method]).filter(Boolean).join(', ') || '—';

                return (
                  <tr key={user.id}>
                    <td className="users-col--user">
                      <div className="users-cell__name" title={user.name}>{user.name}</div>
                      <div className="users-cell__email" title={user.email}>{user.email}</div>
                    </td>
                    <td className="users-col--phone users-cell--tabular" title={user.phone || undefined}>
                      {user.phone || '—'}
                    </td>
                    <td className="users-col--role">
                      {user.role === 'admin' ? 'Quản trị viên' : user.is_guest ? 'Khách vãng lai' : 'Khách hàng'}
                    </td>
                    <td className="users-col--login" title={loginText !== '—' ? loginText : undefined}>
                      {loginText}
                    </td>
                    <td className="users-col--verify">
                      {user.email_verified ? 'Đã xác thực' : 'Chưa xác thực'}
                    </td>
                    <td className="users-col--date users-cell--tabular">
                      {formatRegisterDate(user.created_at)}
                    </td>
                    <td className="users-col--orders users-col--center users-cell--tabular">
                      {user.orders_count}
                    </td>
                    <td className="users-col--status users-col--center">
                      <span className={`users-status${user.is_locked ? ' users-status--locked' : ''}`}>
                        {user.is_locked ? 'Đã khóa' : 'Hoạt động'}
                      </span>
                    </td>
                    <td className="users-col--actions users-col--center">
                      {user.role === 'user' && !user.is_guest && (
                        <button type="button" className="admin-btn admin-btn--secondary users-action-btn"
                          aria-label={`${user.is_locked ? 'Mở khóa' : 'Khóa'} tài khoản ${user.email}`}
                          disabled={busy || saving}
                          onClick={() => { setSaveError(''); setTarget(user); }}>
                          {user.is_locked ? 'Mở khóa' : 'Khóa'}
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </AdminTableCard>
      {meta && (
        <AdminPagination
          currentPage={meta.current_page} lastPage={meta.last_page}
          total={meta.total} from={meta.from} to={meta.to} itemLabel="người dùng"
          disabled={busy || Boolean(target)} onPageChange={page => setQuery({ ...query, page })}
        />
      )}
      <ConfirmDeleteModal
        open={Boolean(target)}
        title={`${action} tài khoản?`}
        message={`${action} tài khoản của ${target?.name} (${target?.email})? ${unlocking
          ? 'Người dùng có thể đăng nhập lại.'
          : 'Tất cả phiên đăng nhập của người dùng sẽ bị thu hồi.'}`}
        warning={saveError && <span role="alert">{saveError}</span>}
        confirmLabel={action} confirmVariant={unlocking ? 'primary' : 'danger'}
        isDeleting={saving} onCancel={() => setTarget(null)} onConfirm={changeLock}
      />
      <AdminToast message={notice} onClose={() => setNotice('')} />
    </section>
  );
}
