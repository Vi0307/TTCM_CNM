// Điểm khởi chạy ứng dụng React: gắn App vào #root và bọc BrowserRouter để hỗ trợ điều hướng không tải lại trang.
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App.jsx';

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </StrictMode>
);
