FROM python:3.11-slim
COPY --from=ghcr.io/astral-sh/uv:0.9.17 /uv /usr/local/bin/uv
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 CUANTICO_DB=/datos/trabajos.sqlite3
WORKDIR /app
COPY services/cuantico-python/requirements.txt .
RUN uv pip install --system --no-cache -r requirements.txt && useradd --uid 10001 --create-home app && mkdir /datos && chown app /datos
COPY services/cuantico-python/cuantico ./cuantico
USER app
EXPOSE 8010
CMD ["uvicorn", "cuantico.app:app", "--host", "0.0.0.0", "--port", "8010", "--workers", "1", "--limit-concurrency", "8"]
