FROM python:3.11-slim-bookworm
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1
WORKDIR /app
COPY requirements.txt ./
RUN pip install --require-hashes -r requirements.txt && useradd --uid 10001 --create-home appuser
COPY main.py ./
COPY backend ./backend
COPY agent ./agent
COPY config ./config
COPY prompt_library ./prompt_library
COPY tools ./tools
COPY utils ./utils
USER appuser
EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=12s --start-period=20s CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/ready', timeout=10)"
CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8000", "--no-access-log", "--timeout-keep-alive", "5", "--limit-concurrency", "64", "--timeout-graceful-shutdown", "130"]
