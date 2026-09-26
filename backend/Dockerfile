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
# scripts/migrate.py also adopts a pre-Alembic database (tables present, never stamped).
EXPOSE 8000
CMD ["sh", "-c", "python -m scripts.migrate && uvicorn app:app --host 0.0.0.0 --port ${PORT:-8000}"]
