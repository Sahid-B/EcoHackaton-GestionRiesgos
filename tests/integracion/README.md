# Verificación de los servicios Python

Se implementaron las pruebas parciales de integración de MON-001 y del transporte
IA-001. Esto **no cierra QA-001**: falta un modelo IA especializado y todavía debe
verificarse el flujo completo de reportes con clasificación real.

## Resultado local — 9 de diciembre de 2026

| Comprobación | Resultado |
|---|---|
| Pruebas Monitoreo (incluye Redis y RabbitMQ reales) | 16 aprobadas |
| Pruebas IA (incluye canal gRPC real, modelo doble en casos positivos) | 22 aprobadas |
| Validación estructural de contratos | 407 comprobaciones aprobadas |
| Ejemplos contra esquemas | 46 comprobaciones aprobadas |
| Reglas y ejemplos de eventos/REST | 342 comprobaciones aprobadas |
| Consulta real a Open-Meteo, Guayaquil | Respuesta procesada, sin marea inventada |
| Docker: IA, Monitoreo, Riesgo y Usuarios | Imágenes construidas y servicios saludables |
| Monitoreo → RabbitMQ → Riesgo → riesgo_alto | Evento correlacionado recibido |
| Nivel en PostGIS y consulta REST posterior | Rojo, usando una zona sintética de prueba |
| IA sin pesos en contenedor, por gRPC | otro, sin detecciones ni confirmación |

Las zonas sintéticas no son datos geográficos oficiales y se eliminan al finalizar.
No se envió ningún mensaje real por Telegram durante estas pruebas.
La precisión de YOLO no está evaluada: el usuario todavía no dispone de fotos
etiquetadas ni pesos especializados.

## Redis y RabbitMQ aislados

`compose.python.yml` crea recursos separados sin usar los volúmenes normales:
```bash
docker compose -p sahid-python-pruebas -f tests/integracion/compose.python.yml up -d --wait
```
Configurar `TEST_REDIS_URL=redis://localhost:16379/15` y
`TEST_RABBITMQ_URL=amqp://ci:solo-pruebas@localhost:15673`, luego ejecutar:
```bash
python -m pytest services/monitoreo-python -v
python -m pytest services/ia-python -v
```
La base Redis de pruebas se vacía. No apuntar estas variables a servicios del equipo
ni a producción. El workflow `python-integracion.yml` crea sus propios contenedores.

## Monitoreo y Riesgo completos en Compose

Usar una copia de trabajo y un `.env` exclusivos para pruebas, sin token Telegram:
```bash
python tools/preparar_entorno.py
```
En PowerShell:
```powershell
$env:PUERTO_POSTGIS = "15432" # alternativa al 5432 reservado en este equipo
$env:MONITOREO_TOKEN_SIMULACION = "solo-verificacion-local"
docker compose -p sahid-verificacion up -d --build --wait ia-python monitoreo-python riesgo-net usuarios-net
$env:PERMITIR_PRUEBA_LOCAL_AISLADA = "1"
python tests/integracion/comprobar_python_compose.py
```
El script abre una cola exclusiva, crea una zona sintética, pide una simulación,
verifica el evento correlacionado y el cambio persistido, consulta REST y llama
a IA por gRPC. Limpia su zona al terminar. No inicia ni contacta con Telegram.
El proyecto es exclusivamente `sahid-verificacion`; requiere los valores por
defecto de los usuarios/bases locales y puertos HTTP de la plantilla.

Al terminar:
```bash
docker compose -p sahid-verificacion down
docker compose -p sahid-python-pruebas -f tests/integracion/compose.python.yml down
```
Se conservan los volúmenes para inspección; no eliminar volúmenes del equipo.
