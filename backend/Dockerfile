# Wright API — FastAPI on uvicorn. Stage B deploy target (consolidated: Render/Railway).
FROM python:3.12-slim

ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    PIP_NO_CACHE_DIR=1

WORKDIR /app

# Install deps first so the layer caches across code-only changes.
COPY requirements.txt .
RUN pip install --upgrade pip && pip install -r requirements.txt

COPY . .

# The host (Render/Railway/Fly) injects $PORT; default to 8000 for local `docker run`.
# Production never auto-creates tables (see app.py lifespan): migrate to head, then serve.
EXPOSE 8000
CMD ["sh", "-c", "alembic upgrade head && uvicorn app:app --host 0.0.0.0 --port ${PORT:-8000}"]
