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
                <th scope="col">Họ tên</th>
                <th scope="col">Email</th>
                <th scope="col">SĐT</th>
                <th scope="col">Vai trò</th>
                <th scope="col">Đăng nhập bằng</th>
                <th scope="col">Xác thực email</th>
                <th scope="col">Trạng thái</th>
                <th scope="col" className="admin-data-table__actions">Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {users.map(user => (
                <tr key={user.id}>
                  <td data-label="Họ tên"><strong>{user.name}</strong></td>
                  <td data-label="Email">{user.email}</td>
                  <td data-label="SĐT">{user.phone || '—'}</td>
                  <td data-label="Vai trò">
                    {user.role === 'admin' ? 'Quản trị viên' : user.is_guest ? 'Khách vãng lai' : 'Khách hàng'}
                  </td>
                  <td data-label="Đăng nhập bằng">
                    {user.is_guest ? '—' : user.login_methods.map(method => loginLabels[method]).filter(Boolean).join(', ') || '—'}
                  </td>
                  <td data-label="Xác thực email">{user.email_verified ? 'Đã xác thực' : 'Chưa xác thực'}</td>
                  <td data-label="Trạng thái">
                    <span className={`users-status${user.is_locked ? ' users-status--locked' : ''}`}>
                      {user.is_locked ? 'Đã khóa' : 'Hoạt động'}
                    </span>
                  </td>
                  <td className="admin-data-table__actions">
                    {user.role === 'user' && !user.is_guest && (
                      <button type="button" className="admin-btn admin-btn--secondary"
                        aria-label={`${user.is_locked ? 'Mở khóa' : 'Khóa'} tài khoản ${user.email}`}
                        disabled={busy || saving}
                        onClick={() => { setSaveError(''); setTarget(user); }}>
                        {user.is_locked ? 'Mở khóa' : 'Khóa'}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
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
