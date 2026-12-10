# IA — servidor de clasificación de fotos (#15)

Implementa `ia.v1.ClasificadorFotos/Clasificar` del [proto compartido](../../proto/ia.proto).
Reportes conserva su cliente actual. Se generan los stubs al construir o importar
el servicio; no se modifica el contrato. Puertos internos: gRPC 50051 y HTTP 8000.

## Estado y limitación actual

**El transporte y la integración están implementados; falta un modelo entrenado
y evaluado con fotografías del proyecto.** No se dispone de dataset.
Sin pesos el servicio responde `CLASE_OTRO`, confianza 0, sin detecciones y
`supera_umbral=false`. Los reportes permanecen pendientes. No descarga modelos
automáticamente ni usa clases ImageNet como si identificaran peligros.

`GET /salud` devuelve estado degradado y `confirma_peligros=false` cuando no
hay pesos; HTTP 200 indica que el servicio puede responder de forma segura.
Si existen pesos pero no se pueden cargar, devuelve 503 y gRPC UNAVAILABLE.
No presentar estas respuestas como validación de precisión de una IA real.

## Ejecutar

Desde la raíz:
```bash
python tools/preparar_entorno.py
docker compose up -d --build ia-python
```
Docker monta `services/ia-python/modelos/` de solo lectura.
La construcción por defecto omite Torch/Ultralytics porque todavía no hay pesos;
el servicio queda en modo degradado. Para usar pesos especializados:
1. Preparar y evaluar el modelo con las cinco clases indicadas abajo.
2. Guardar `yolo-alertabarrio.pt` en `services/ia-python/modelos/` (ignorado por Git).
3. Configurar `IA_INSTALAR_YOLO=1` y reconstruir/recrear `ia-python`.
4. Verificar `modelo_cargado=true` antes de probar confirmaciones automáticas.

Variables: `IA_MODELO_RUTA=/app/modelos/yolo-alertabarrio.pt`,
`IA_CONFIANZA_MINIMA=0.55`, `IA_TAMANO_MAXIMO_IMAGEN_MB=8`,
`PUERTO_IA_GRPC=50051`. El límite de mensajes gRPC añade 1 MB para el sobre.

Para desarrollo local (Python 3.11+), desde esta carpeta:
```bash
pip install -r requirements.txt
python -m uvicorn ia.app:app --host 127.0.0.1 --port 8000
```
También permite `POST /clasificar` con multipart, campo `imagen`, para diagnóstico
local; la API ciudadana sigue entrando por Reportes, que llama por gRPC.

## Reglas

Admite JPEG, PNG y WEBP comprobando los bytes reales; rechaza imágenes vacías,
corruptas, formatos distintos al declarado, tamaño excesivo y bombas de
descompresión. UUID v4 y coordenadas deben ser válidos.
La solicitud no puede rebajar el umbral configurado por el servidor.

Solo una clase concreta que supere el umbral genera detección. Como el modelo
es de clasificación, la caja corresponde a la imagen completa, no a una
localización del daño. `otro` nunca confirma un peligro. El modelo acepta
exactamente estas clases:
`grieta`, `hundimiento`, `alcantarilla_tapada`, `agua_estancada`, `otro`.
Las RPC opcionales no bloquean la entrega: Salud está implementada y
ClasificarLote mantiene UNIMPLEMENTED.

## Entrenar y evaluar

Preparar imágenes independientes por clase en:
```text
dataset/
  train/{clase}/foto.jpg
  val/{clase}/foto.jpg
```
Evitar compartir fotografías de la misma escena entre entrenamiento y validación.
Instalar `requirements-yolo.in` en un entorno para entrenamiento, con Torch
apropiado para CPU/GPU. Obtener pesos base YOLO de clasificación de una fuente
oficial y guardarlos localmente. No hay descarga de pesos durante el arranque.
```bash
python entrenar.py --datos /ruta/dataset --base /ruta/yolov8n-cls.pt --epocas 30
```
Conservar métricas por clase, matriz de confusión y evaluación con imágenes
independientes antes de desplegar `best.pt`. No basta con que el script termine.
Pesos, fotos y resultados de entrenamiento no se versionan.

## Pruebas y cierre de la tarea

`pip install -r requirements.txt pytest`; `python -m pytest -v`.
Las pruebas incluyen un canal gRPC real, errores, formatos de imagen, límites
y la regla de no confirmar con `otro`. Para respuestas positivas usan un doble
identificado como tal; no acreditan precisión de YOLO.

**#15 debe permanecer abierto** hasta disponer de un modelo entrenado y validado.
La incorporación del servidor desbloquea la integración del transporte; la
confirmación automática de peligros sigue pendiente de ese modelo.
