import { useState } from 'react';
import { Link } from 'react-router-dom';
import { resolveAssetUrl } from '../../api/axiosClient.js';
import axiosClient from '../../api/axiosClient.js';

function formatPrice(amount) {
  if (amount === null || amount === undefined || Number.isNaN(Number(amount))) {
    return 'Liên hệ';
  }
  return `${new Intl.NumberFormat('vi-VN').format(Number(amount))} ₫`;
}

function ChatbotWidget() {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [messages, setMessages] = useState([
    {
      id: 1,
      sender: 'bot',
      text: 'Xin chào! Bạn cần tư vấn chọn size xe đạp hay phụ tùng phù hợp?',
    },
  ]);

  async function handleSend(event) {
    event.preventDefault();
    const text = input.trim();
    if (!text || sending) return;

    const userId = Date.now();
    const botId = userId + 1;
    setMessages((prev) => [
      ...prev,
      { id: userId, sender: 'user', text },
      { id: botId, sender: 'bot', text: 'Đang tìm thông tin trong tài liệu...' },
    ]);
    setInput('');
    setSending(true);

    try {
      const { data } = await axiosClient.post('/chat', { message: text });
      setMessages((prev) => prev.map((message) => (
        message.id === botId
          ? {
              ...message,
              text: data.reply || data.answer || 'Chưa nhận được câu trả lời.',
              sources: data.sources || [],
              products: data.products || []
            }
          : message
      )));
    } catch (error) {
      const errorMessage = error.response?.data?.message || 'Không kết nối được trợ lý. Bạn thử lại sau nhé.';
      setMessages((prev) => prev.map((message) => (
        message.id === botId ? { ...message, text: errorMessage } : message
      )));
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="chatbot-fab-wrap">
      {open && (
        <section
          className="chatbot-panel"
          aria-label="Hộp thoại trợ lý tư vấn xe đạp"
        >
          <div className="chatbot-panel-header">
            <h2 className="chatbot-panel-title">Trợ lý VeloTech</h2>
            <button
              type="button"
              className="chatbot-panel-close"
              aria-label="Đóng hộp thoại"
              onClick={() => setOpen(false)}
            >
              ×
            </button>
          </div>

          <div className="chatbot-panel-body">
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`chatbot-msg ${
                  msg.sender === 'user' ? 'chatbot-msg--user' : 'chatbot-msg--bot'
                }`}
              >
                <div>{msg.text}</div>
                {msg.products && msg.products.length > 0 && (
                  <div className="chatbot-products">
                    {msg.products.map((p) => (
                      <Link
                        key={p.id}
                        to={`/products/${p.slug}`}
                        className="chatbot-product-card"
                      >
                        {p.image && <img className="chatbot-product-card__image" src={resolveAssetUrl(p.image)} alt="" loading="lazy" />}
                        <div className="chatbot-product-card__info">
                          <strong className="chatbot-product-card__name">{p.name}</strong>
                          <span className="chatbot-product-card__price">{formatPrice(p.effective_price)}</span>
                          {p.available_sizes?.length > 0 && (
                            <span className="chatbot-product-card__meta">Size còn hàng: {p.available_sizes.join(', ')}</span>
                          )}
                          {p.height_match && (
                            <span className="chatbot-product-card__meta">
                              Khớp chiều cao {p.requested_height} cm
                              {p.available_variants?.some((variant) => variant.min_height && variant.max_height) && (
                                <> · {p.available_variants.filter((variant) => variant.min_height && variant.max_height).map((variant) => `${variant.size || 'Size chưa ghi'}: ${variant.min_height}–${variant.max_height} cm`).join(', ')}</>
                              )}
                            </span>
                          )}
                        </div>
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>

          <form className="chatbot-panel-form" onSubmit={handleSend}>
            <input
              type="text"
              className="chatbot-panel-input"
              placeholder="Nhập câu hỏi của bạn..."
              value={input}
              disabled={sending}
              onChange={(event) => setInput(event.target.value)}
            />
            <button type="submit" className="chatbot-panel-send" disabled={sending || !input.trim()}>
              {sending ? '...' : 'Gửi'}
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
