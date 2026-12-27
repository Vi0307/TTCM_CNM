# Bicycle Shop

Hệ thống thương mại điện tử bán xe đạp & phụ kiện tích hợp Chatbot AI tư vấn (RAG + pgvector), thanh toán Stripe và quản trị đơn hàng.

## Tech Stack

- **Frontend:** ReactJS + Vite
- **Backend:** Laravel (REST API, Queue Jobs, AI Agents & Tools)
- **Database:** PostgreSQL + `pgvector`
- **Infrastructure:** Docker, Nginx, GitHub Actions

## Cấu trúc thư mục

- `frontend/` — Ứng dụng ReactJS + Vite
- `backend/` — Ứng dụng Laravel (nghiệp vụ + AI chatbot)
- `docker/` — Cấu hình Nginx, PHP-FPM (`pdo_pgsql`), PostgreSQL (`vector` extension)
- `docs/` — Tài liệu kiến trúc, API, ERD, triển khai
- `.github/workflows/` — CI/CD pipelines

## Khởi chạy nhanh với Docker

```bash
cp .env.example .env
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env
docker compose up -d --build
```
