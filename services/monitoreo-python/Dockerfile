FROM python:3.11-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
WORKDIR /app
COPY services/monitoreo-python/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt && useradd --uid 10001 --create-home app
COPY services/monitoreo-python/monitoreo ./monitoreo
USER app
EXPOSE 8001
CMD ["uvicorn", "monitoreo.app:app", "--host", "0.0.0.0", "--port", "8001"]
