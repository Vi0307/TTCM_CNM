import { useCallback, useEffect, useRef, useState } from 'react';
import {
  deleteAdminDocument,
  getAdminDocument,
  getAdminDocuments,
  uploadAdminDocument,
} from '../../api/adminDocumentApi.js';
import AdminPageHeader from '../../components/admin/AdminPageHeader.jsx';
import AdminTableCard from '../../components/admin/AdminTableCard.jsx';
import AdminToast from '../../components/admin/AdminToast.jsx';
import ConfirmDeleteModal from '../../components/admin/ConfirmDeleteModal.jsx';
import './DocumentsPage.css';

const MAX_FILE_SIZE = 10 * 1024 * 1024;

function formatDate(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('vi-VN', {
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(date);
}

function getErrorMessage(error, fallback) {
  if (!error?.response) return 'Không thể kết nối tới máy chủ. Vui lòng thử lại.';
  if (error.response.status === 401) return 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.';
  if (error.response.status === 403) return 'Bạn không có quyền thực hiện thao tác này.';
  const errors = error.response.data?.errors;
  const validationMessage = errors && Object.values(errors).flat()?.[0];
  return error.response.data?.error || error.response.data?.message || validationMessage || fallback;
}

function statusLabel(status) {
  if (status === 'ready') return 'Sẵn sàng';
  if (status === 'failed') return 'Lỗi xử lý';
  return 'Đang xử lý';
}

function DocumentsPage() {
  const fileInputRef = useRef(null);
  const [documents, setDocuments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [pageError, setPageError] = useState('');
  const [toast, setToast] = useState({ message: '', type: 'success' });
  const [selectedDocument, setSelectedDocument] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState('');
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const loadDocuments = useCallback(async ({ quiet = false } = {}) => {
    if (!quiet) setLoading(true);
    setPageError('');
    try {
      const result = await getAdminDocuments();
      setDocuments(result);
    } catch (error) {
      setPageError(getErrorMessage(error, 'Không thể tải danh sách tài liệu.'));
    } finally {
      if (!quiet) setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDocuments();
  }, [loadDocuments]);

  useEffect(() => {
    if (!documents.some((document) => document.status === 'processing')) return undefined;
    const timer = window.setInterval(() => loadDocuments({ quiet: true }), 4000);
    return () => window.clearInterval(timer);
  }, [documents, loadDocuments]);

  const handleUpload = async (event) => {
    event.preventDefault();
    const file = fileInputRef.current?.files?.[0];
    if (!file || uploading) return;

    const extension = file.name.split('.').pop()?.toLowerCase();
    if (!['txt', 'md'].includes(extension)) {
      setToast({ message: 'Chỉ hỗ trợ tệp .txt và .md.', type: 'error' });
      return;
    }
    if (file.size > MAX_FILE_SIZE) {
      setToast({ message: 'Tệp tải lên không được vượt quá 10 MB.', type: 'error' });
      return;
    }

    setUploading(true);
    try {
      const result = await uploadAdminDocument(file);
      setToast({ message: result.message || 'Đã tải tài liệu lên. Đang xử lý embedding.', type: 'success' });
      if (fileInputRef.current) fileInputRef.current.value = '';
      await loadDocuments({ quiet: true });
    } catch (error) {
      setToast({
        message: getErrorMessage(error, 'Không thể tải tài liệu lên.'),
        type: 'error',
      });
    } finally {
      setUploading(false);
    }
  };

  const handleOpenDetail = async (document) => {
    setSelectedDocument({ ...document, chunks: [] });
    setDetailLoading(true);
    setDetailError('');
    try {
      const result = await getAdminDocument(document.id);
      setSelectedDocument(result);
    } catch (error) {
      setDetailError(getErrorMessage(error, 'Không thể tải chi tiết tài liệu.'));
    } finally {
      setDetailLoading(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    try {
      const result = await deleteAdminDocument(deleteTarget.id);
      setDocuments((current) => current.filter((item) => item.id !== deleteTarget.id));
      if (selectedDocument?.id === deleteTarget.id) setSelectedDocument(null);
      setDeleteTarget(null);
      setToast({ message: result.message || 'Đã xóa tài liệu.', type: 'success' });
    } catch (error) {
      setToast({ message: getErrorMessage(error, 'Không thể xóa tài liệu.'), type: 'error' });
    } finally {
      setDeleting(false);
    }
  };

  return (
    <section className="documents-page">
      <AdminPageHeader
        title="Tài liệu chatbot"
        subtitle="Tải lên và quản lý tài liệu dùng làm ngữ cảnh trả lời chính sách."
      />

      <AdminTableCard
        toolbar={(
          <form className="documents-upload" onSubmit={handleUpload}>
            <input
              ref={fileInputRef}
              className="documents-upload__input"
              type="file"
              accept=".txt,.md,text/plain,text/markdown"
              aria-label="Chọn tài liệu .txt hoặc .md"
            />
            <button type="submit" className="admin-btn admin-btn--primary" disabled={uploading}>
              {uploading ? 'Đang tải lên...' : 'Tải tài liệu lên'}
            </button>
            <button
              type="button"
              className="admin-btn admin-btn--secondary"
              onClick={() => loadDocuments()}
              disabled={loading}
            >
              Làm mới
            </button>
          </form>
        )}
        meta={`${documents.length} tài liệu`}
        loading={loading}
        loadingText="Đang tải danh sách tài liệu..."
        isEmpty={!loading && !pageError && documents.length === 0}
        emptyTitle="Chưa có tài liệu chatbot"
        emptyDescription="Tải lên tệp .txt hoặc .md, tối đa 10 MB."
      >
        {pageError && (
          <div className="documents-error" role="alert">
            <span>{pageError}</span>
            <button type="button" onClick={() => loadDocuments()}>Thử lại</button>
          </div>
        )}
        <table className="admin-data-table documents-table">
          <thead>
            <tr>
              <th>Tên tệp</th>
              <th>Trạng thái</th>
              <th>Số đoạn</th>
              <th>Tải lên lúc</th>
              <th className="admin-data-table__th-right">Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {documents.map((document) => (
              <tr key={document.id}>
                <td>
                  <div className="documents-name">{document.filename}</div>
                  {document.error_message && (
                    <div className="documents-row-error">{document.error_message}</div>
                  )}
                </td>
                <td>
                  <span className={`documents-status documents-status--${document.status}`}>
                    {statusLabel(document.status)}
                  </span>
                </td>
                <td>{document.chunk_count ?? 0}</td>
                <td>{formatDate(document.created_at)}</td>
                <td>
                  <div className="documents-actions">
                    <button
                      type="button"
                      className="admin-btn admin-btn--secondary documents-action-btn"
                      onClick={() => handleOpenDetail(document)}
                    >
                      Xem chunks
                    </button>
                    <button
                      type="button"
                      className="admin-btn admin-btn--danger documents-action-btn"
                      onClick={() => setDeleteTarget(document)}
                    >
                      Xóa
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </AdminTableCard>

      {selectedDocument && (
        <div className="documents-detail-backdrop" role="presentation" onMouseDown={(event) => {
          if (event.target === event.currentTarget) setSelectedDocument(null);
        }}>
          <section className="documents-detail" role="dialog" aria-modal="true" aria-labelledby="documents-detail-title">
            <header className="documents-detail__header">
              <div>
                <h2 id="documents-detail-title">Chi tiết tài liệu</h2>
                <p>{selectedDocument.filename}</p>
              </div>
              <button type="button" className="documents-detail__close" onClick={() => setSelectedDocument(null)} aria-label="Đóng chi tiết">×</button>
            </header>
            <div className="documents-detail__body">
              {detailLoading ? (
                <p className="documents-detail__state">Đang tải nội dung...</p>
              ) : detailError ? (
                <p className="documents-detail__error" role="alert">{detailError}</p>
              ) : selectedDocument.chunks?.length ? (
                <div className="documents-chunks">
                  {selectedDocument.chunks.map((chunk) => (
                    <article className="documents-chunk" key={chunk.id}>
                      <header className="documents-chunk__header">
                        <strong>Đoạn {Number(chunk.chunk_index) + 1}</strong>
                        {chunk.page_number && <span>Trang {chunk.page_number}</span>}
                        {chunk.section_title && <span>{chunk.section_title}</span>}
                      </header>
                      <pre>{chunk.content}</pre>
                    </article>
                  ))}
                </div>
              ) : (
                <p className="documents-detail__state">Tài liệu chưa có chunks.</p>
              )}
            </div>
          </section>
        </div>
      )}

      <AdminToast
        message={toast.message}
        type={toast.type}
        onClose={() => setToast({ message: '', type: 'success' })}
      />

      <ConfirmDeleteModal
        open={Boolean(deleteTarget)}
        title="Xóa tài liệu?"
        message={deleteTarget ? `Tài liệu “${deleteTarget.filename}” và toàn bộ chunks sẽ bị xóa.` : ''}
        warning="Hành động này không thể hoàn tác."
        isDeleting={deleting}
        confirmBusyLabel="Đang xóa..."
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
      />
    </section>
  );
}

export default DocumentsPage;
