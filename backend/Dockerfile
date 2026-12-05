# Build stage: install Python dependencies into an isolated virtualenv
FROM python:3.12.16-slim AS build

ENV PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1

RUN python -m venv /opt/venv
ENV PATH=/opt/venv/bin:$PATH

COPY requirements.txt .
RUN pip install -r requirements.txt

# Runtime stage: non-root user, no build tooling
FROM python:3.12.16-slim

ENV PATH=/opt/venv/bin:$PATH \
    PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    PORT=5001

RUN groupadd --system --gid 10001 app \
    && useradd --system --uid 10001 --gid app --no-create-home --shell /usr/sbin/nologin app

WORKDIR /app
COPY --from=build /opt/venv /opt/venv
COPY . .

# SQLite lives in /app/instance (mounted as a named volume)
RUN mkdir -p /app/instance && chown app:app /app/instance

USER app
EXPOSE 5001

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
    CMD ["python", "-c", "import urllib.request; urllib.request.urlopen('http://127.0.0.1:5001/api/health', timeout=4)"]

# Initialise/migrate the schema once, then hand PID 1 to gunicorn
CMD ["sh", "-c", "python -c 'from app import create_app; create_app()' && exec gunicorn --workers 2 --bind 0.0.0.0:5001 --worker-tmp-dir /dev/shm --no-control-socket --access-logfile - --error-logfile - wsgi:app"]
