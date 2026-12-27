# System Architecture

- **Frontend (`frontend/`)**: ReactJS + Vite SPA, phân quyền route (`User`, `Admin`, `Auth`), giao tiếp REST API và Chatbot UI.
- **Backend (`backend/`)**: Laravel API, nghiệp vụ bán hàng (Product, Cart, Order, Stripe Webhook), Queue Jobs (gửi mail, tạo embedding), và AI Chatbot (Agents + Tools).
- **Database (`postgres`)**: PostgreSQL + `pgvector` lưu trữ dữ liệu quan hệ và vector embeddings phục vụ tìm kiếm tài liệu/sản phẩm ngữ nghĩa.
