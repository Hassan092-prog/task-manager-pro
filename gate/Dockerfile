# Unlock gate: Python standard library only, no third-party packages
FROM python:3.12.16-slim

ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1

RUN groupadd --system --gid 10002 gate \
    && useradd --system --uid 10002 --gid gate --no-create-home --shell /usr/sbin/nologin gate

WORKDIR /app
COPY gate.py login.html ./

USER gate
EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=5s --start-period=5s --retries=3 \
    CMD ["python", "-c", "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8080/gate/health', timeout=4)"]

CMD ["python", "gate.py", "serve"]
