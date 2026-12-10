FROM python:3.11-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
WORKDIR /app
ARG IA_INSTALAR_YOLO=0
COPY services/ia-python/requirements.txt services/ia-python/requirements-yolo.in ./
RUN pip install --no-cache-dir -r requirements.txt && \
    if [ "$IA_INSTALAR_YOLO" = "1" ]; then \
      pip install --no-cache-dir torch torchvision --index-url https://download.pytorch.org/whl/cpu && \
      pip install --no-cache-dir -r requirements-yolo.in; \
    fi
COPY proto ./proto
COPY services/ia-python/ia ./ia
RUN python -m ia.generar && useradd --uid 10001 --create-home app && chown -R app:app /app/ia
USER app
EXPOSE 8000 50051
CMD ["uvicorn", "ia.app:app", "--host", "0.0.0.0", "--port", "8000"]
