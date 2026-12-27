# Deployment Guide

1. Cấu hình biến môi trường từ `.env.example`, `backend/.env.example`, `frontend/.env.example`.
2. Build và chạy production stack:

```bash
docker compose -f docker-compose.prod.yml up -d --build
docker compose -f docker-compose.prod.yml exec php php artisan migrate --force
```
