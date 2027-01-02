import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import axiosClient, { resolveAssetUrl } from '../../api/axiosClient.js';
import useAuthStore from '../../stores/useAuthStore.js';

const WELCOME_MESSAGE = {
  id: 'welcome',
  sender: 'bot',
  text: 'Xin chào! Mình là trợ lý VeloTech. Bạn cần tư vấn chọn xe theo chiều cao, ngân sách hay hỏi về chính sách cửa hàng?',
};

const QUICK_PROMPTS = [
  'Mình cao 1m70, tầm 10 triệu tìm xe địa hình',
  'Gợi ý xe đạp gấp gọn nhẹ',
  'Chính sách bảo hành xe như thế nào?',
];

function formatPrice(amount) {
  if (amount === null || amount === undefined || Number.isNaN(Number(amount))) {
    return 'Liên hệ';
  }
  return `${new Intl.NumberFormat('vi-VN').format(Number(amount))} ₫`;
}

function formatTime(iso) {
  if (!iso) return '';
  try {
    return new Intl.DateTimeFormat('vi-VN', {
      hour: '2-digit',
      minute: '2-digit',
      day: '2-digit',
      month: '2-digit',
    }).format(new Date(iso));
  } catch {
    return '';
  }
}

function ChatbotWidget() {
  const token = useAuthStore((state) => state.token);
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [conversationId, setConversationId] = useState(null);
  const [conversations, setConversations] = useState([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [messages, setMessages] = useState([WELCOME_MESSAGE]);
  const bodyRef = useRef(null);

  useEffect(() => {
    setConversationId(null);
    setConversations([]);
    setShowHistory(false);
    setMessages([WELCOME_MESSAGE]);
  }, [token]);

  useEffect(() => {
    if (open && bodyRef.current) {
      bodyRef.current.scrollTop = bodyRef.current.scrollHeight;
    }
  }, [messages, open, sending]);

  async function fetchConversations() {
    if (!token) return;
    setLoadingHistory(true);
    try {
      const { data } = await axiosClient.get('/chat/conversations');
      setConversations(data.data || []);
    } catch {
      // Bỏ qua lỗi tải lịch sử nếu phiên hết hạn
    } finally {
      setLoadingHistory(false);
    }
  }

  async function handleToggleHistory() {
    const next = !showHistory;
    setShowHistory(next);
    if (next) {
      await fetchConversations();
    }
  }

  async function handleSelectConversation(id) {
    setLoadingHistory(true);
    try {
      const { data } = await axiosClient.get(`/chat/conversations/${id}`);
      const conv = data.data;
      const loaded = (conv.messages || []).map((m) => ({
        id: m.id,
        sender: m.role === 'user' ? 'user' : 'bot',
        text: m.content,
        products: m.metadata?.products || [],
        sources: m.metadata?.sources || [],
      }));
      setConversationId(conv.id);
      setMessages(loaded.length > 0 ? loaded : [WELCOME_MESSAGE]);
      setShowHistory(false);
    } catch {
      // Giữ nguyên trạng thái hiện tại nếu không tải được
    } finally {
      setLoadingHistory(false);
    }
  }

  async function handleDeleteConversation(event, id) {
    event.stopPropagation();
    try {
      await axiosClient.delete(`/chat/conversations/${id}`);
      setConversations((prev) => prev.filter((c) => c.id !== id));
      if (conversationId === id) {
        handleNewChat();
      }
    } catch {
      // Bỏ qua nếu xóa lỗi
    }
  }

  function handleNewChat() {
    setConversationId(null);
    setMessages([WELCOME_MESSAGE]);
    setShowHistory(false);
  }

  async function sendText(rawText) {
    const text = rawText.trim();
    if (!text || sending) return;

    const userId = `u-${Date.now()}`;
    const botId = `b-${Date.now() + 1}`;
    setMessages((prev) => [
      ...prev,
      { id: userId, sender: 'user', text },
      { id: botId, sender: 'bot', pending: true, text: '' },
    ]);
    setInput('');
    setSending(true);

    try {
      const payload = conversationId
        ? { message: text, conversation_id: conversationId }
        : { message: text };
      const { data } = await axiosClient.post('/chat', payload);
      if (data.conversation_id) {
        setConversationId(data.conversation_id);
      }
      setMessages((prev) =>
        prev.map((message) =>
          message.id === botId
            ? {
                ...message,
                pending: false,
                text: data.reply || data.answer || 'Chưa nhận được câu trả lời.',
                sources: data.sources || [],
                products: data.products || [],
              }
            : message
        )
      );
    } catch (error) {
      let errorMessage = error.response?.data?.message || 'Không kết nối được trợ lý. Bạn thử lại sau nhé.';
      if (error.response?.status === 401) {
        errorMessage = 'Bạn cần đăng nhập để trò chuyện và lưu lịch sử tư vấn nhé.';
      } else if (error.response?.status === 429) {
        const retryAfter = error.response?.data?.retry_after;
        errorMessage =
          error.response?.data?.message ||
          `Bạn đã gửi quá nhiều câu hỏi liên tiếp. Vui lòng đợi ${retryAfter ? `${retryAfter} giây` : 'một lát'} rồi thử lại nhé.`;
      }
      setMessages((prev) =>
        prev.map((message) =>
          message.id === botId
            ? { ...message, pending: false, isError: true, text: errorMessage }
            : message
        )
      );
    } finally {
      setSending(false);
    }
  }

  function handleSend(event) {
    event.preventDefault();
    sendText(input);
  }

  const showQuickPrompts = messages.length === 1 && !showHistory;

  return (
    <div className="chatbot-fab-wrap">
      {open && (
        <section
          className={`chatbot-panel ${expanded ? 'chatbot-panel--expanded' : ''}`}
          aria-label="Hộp thoại trợ lý tư vấn xe đạp"
        >
          <div className="chatbot-panel-header">
            <div className="chatbot-header-brand">
              <div className="chatbot-header-avatar" aria-hidden="true">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M12 2a4 4 0 0 1 4 4v1h2a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2h2V6a4 4 0 0 1 4-4z" />
                  <circle cx="9" cy="13" r="1" fill="currentColor" />
                  <circle cx="15" cy="13" r="1" fill="currentColor" />
                </svg>
              </div>
              <div>
                <h2 className="chatbot-panel-title">Trợ lý VeloTech</h2>
                <span className="chatbot-panel-subtitle">
                  <span className="chatbot-status-dot" /> Tư vấn xe, phụ tùng &amp; chính sách
                </span>
              </div>
            </div>

            <div className="chatbot-header-actions">
              {token && (
                <button
                  type="button"
                  className={`chatbot-header-btn ${showHistory ? 'is-active' : ''}`}
                  title="Lịch sử trò chuyện"
                  onClick={handleToggleHistory}
                >
                  Lịch sử
                </button>
              )}
              <button
                type="button"
                className="chatbot-header-btn"
                title="Cuộc trò chuyện mới"
                onClick={handleNewChat}
              >
                + Mới
              </button>
              <button
                type="button"
                className="chatbot-header-icon-btn"
                aria-label={expanded ? 'Thu nhỏ hộp thoại' : 'Phóng to hộp thoại'}
                title={expanded ? 'Thu nhỏ' : 'Phóng to'}
                onClick={() => setExpanded((prev) => !prev)}
              >
                {expanded ? '⤡' : '⤢'}
              </button>
              <button
                type="button"
                className="chatbot-panel-close"
                aria-label="Đóng hộp thoại"
                onClick={() => setOpen(false)}
              >
                ×
              </button>
            </div>
          </div>

          {showHistory ? (
            <div className="chatbot-history-panel">
              <div className="chatbot-history-head">
                <span>Lịch sử hội thoại của bạn</span>
                <button type="button" className="chatbot-history-back" onClick={() => setShowHistory(false)}>
                  Quay lại chat
                </button>
              </div>
              {loadingHistory ? (
                <div className="chatbot-history-empty">Đang tải lịch sử...</div>
              ) : conversations.length === 0 ? (
                <div className="chatbot-history-empty">Bạn chưa có cuộc hội thoại nào được lưu.</div>
              ) : (
                <ul className="chatbot-history-list">
                  {conversations.map((conv) => (
                    <li key={conv.id}>
                      <div
                        role="button"
                        tabIndex={0}
                        className={`chatbot-history-item ${conversationId === conv.id ? 'is-current' : ''}`}
                        onClick={() => handleSelectConversation(conv.id)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            handleSelectConversation(conv.id);
                          }
                        }}
                      >
                        <div className="chatbot-history-item__main">
                          <strong>{conv.title || 'Cuộc trò chuyện'}</strong>
                          <span>{conv.messages_count ?? 0} tin nhắn · {formatTime(conv.updated_at)}</span>
                        </div>
                        <button
                          type="button"
                          className="chatbot-history-delete"
                          title="Xóa hội thoại"
                          aria-label="Xóa hội thoại"
                          onClick={(e) => handleDeleteConversation(e, conv.id)}
                        >
                          ×
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ) : (
            <div className="chatbot-panel-body" ref={bodyRef}>
              {messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`chatbot-msg ${
                    msg.sender === 'user' ? 'chatbot-msg--user' : 'chatbot-msg--bot'
                  } ${msg.isError ? 'chatbot-msg--error' : ''}`}
                >
                  {msg.pending ? (
                    <div className="chatbot-typing" aria-label="Đang trả lời">
                      <span />
                      <span />
                      <span />
                    </div>
                  ) : (
                    <div className="chatbot-msg-text">{msg.text}</div>
                  )}

                  {msg.products && msg.products.length > 0 && (
                    <div className="chatbot-products">
                      {msg.products.map((p) => (
                        <Link
                          key={p.id}
                          to={`/products/${p.slug}`}
                          className="chatbot-product-card"
                        >
                          {p.image && (
                            <img
                              className="chatbot-product-card__image"
                              src={resolveAssetUrl(p.image)}
                              alt={p.name}
                              loading="lazy"
                            />
                          )}
                          <div className="chatbot-product-card__info">
                            <strong className="chatbot-product-card__name">{p.name}</strong>
                            <span className="chatbot-product-card__price">{formatPrice(p.effective_price)}</span>
                            {p.available_sizes?.length > 0 && (
                              <span className="chatbot-product-card__meta">
                                Size còn hàng: {p.available_sizes.join(', ')}
                              </span>
                            )}
                            {p.height_match && (
                              <span className="chatbot-product-card__meta chatbot-product-card__meta--match">
                                Khớp chiều cao {p.requested_height} cm
                                {p.available_variants?.some((variant) => variant.min_height && variant.max_height) && (
                                  <>
                                    {' · '}
                                    {p.available_variants
                                      .filter((variant) => variant.min_height && variant.max_height)
                                      .map((variant) => `${variant.size || 'Size chưa ghi'}: ${variant.min_height}–${variant.max_height} cm`)
                                      .join(', ')}
                                  </>
                                )}
                              </span>
                            )}
                          </div>
                        </Link>
                      ))}
                    </div>
                  )}

                  {msg.sources && msg.sources.length > 0 && (
                    <div className="chatbot-sources">
                      {Array.from(new Set(msg.sources.map((s) => s.filename))).map((filename) => (
                        <span key={filename} className="chatbot-source-pill">
                          Nguồn: {filename}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              ))}

              {showQuickPrompts && (
                <div className="chatbot-quick-prompts">
                  <span className="chatbot-quick-label">Gợi ý câu hỏi:</span>
                  <div className="chatbot-quick-list">
                    {QUICK_PROMPTS.map((q) => (
                      <button
                        key={q}
                        type="button"
                        className="chatbot-quick-chip"
                        disabled={sending}
                        onClick={() => sendText(q)}
                      >
                        {q}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          <form className="chatbot-panel-form" onSubmit={handleSend}>
            <input
              type="text"
              className="chatbot-panel-input"
              placeholder={token ? 'Nhập câu hỏi về xe, phụ tùng hoặc chính sách...' : 'Đăng nhập để chat với trợ lý VeloTech...'}
              value={input}
              disabled={sending}
              onChange={(event) => setInput(event.target.value)}
            />
            <button type="submit" className="chatbot-panel-send" disabled={sending || !input.trim()}>
              {sending ? 'Đang gửi...' : 'Gửi'}
            </button>
          </form>
        </section>
      )}

      <button
        type="button"
        className="chatbot-fab"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
      >
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
        </svg>
        <span>Hỏi trợ lý</span>
      </button>
    </div>
  );
}

export default ChatbotWidget;
