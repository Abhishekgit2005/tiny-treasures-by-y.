# One image = the whole shop: the React website is built first, then served by the Python backend.
FROM node:22-alpine AS web
WORKDIR /web
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

FROM python:3.12-slim
ENV PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1
WORKDIR /app
COPY backend/requirements.txt .
RUN pip install -r requirements.txt
COPY backend/ .
COPY --from=web /web/dist /app/site
ENV FRONTEND_DIST=/app/site ENVIRONMENT=production COOKIE_SECURE=true
EXPOSE 10000
# --proxy-headers: Render sits in front, so this makes the real visitor address visible (login limits need it).
CMD ["sh", "-c", "uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-10000} --proxy-headers --forwarded-allow-ips='*'"]
