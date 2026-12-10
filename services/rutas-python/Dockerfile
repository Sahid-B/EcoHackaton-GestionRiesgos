FROM python:3.11-slim
COPY --from=ghcr.io/astral-sh/uv:0.9.17 /uv /usr/local/bin/uv
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 REDES_RUTA=/datos
WORKDIR /app
COPY services/rutas-python/requirements.txt .
RUN uv pip install --system --no-cache -r requirements.txt && useradd --uid 10001 --create-home app
COPY services/rutas-python/rutas ./rutas
USER app
EXPOSE 8003
CMD ["uvicorn", "rutas.app:app", "--host", "0.0.0.0", "--port", "8003", "--workers", "1", "--limit-concurrency", "8"]
