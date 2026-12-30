FROM node:22-bookworm-slim AS frontend
WORKDIR /app
COPY smart-dashboard/package.json smart-dashboard/package-lock.json ./
RUN npm ci
COPY smart-dashboard/index.html smart-dashboard/tsconfig.json smart-dashboard/vite.config.js ./
COPY smart-dashboard/src/ ./src/
COPY smart-dashboard/public/ ./public/
RUN npm run build

FROM python:3.12-slim-bookworm
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
WORKDIR /app
COPY backend/requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt
COPY backend/*.py ./backend/
COPY --from=frontend /app/dist ./backend/frontend
RUN install -d -o 10001 -g 10001 /app/data
ENV APP_DATABASE_KEY=/run/secrets/database_key
USER 10001:10001
EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s \
    CMD ["python", "-c", "from urllib.request import urlopen; urlopen('http://127.0.0.1:8000/health', timeout=2).close()"]
CMD ["python", "-m", "backend.storage", "uvicorn", "backend.main:app", "--host", "0.0.0.0", "--port", "8000"]
