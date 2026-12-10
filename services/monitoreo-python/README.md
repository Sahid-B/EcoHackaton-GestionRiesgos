# Monitoreo — MON-001 (#16)

Consulta cada hora la precipitación horaria de las cinco ciudades con Open-Meteo,
guarda la medición en Redis y publica `lluvia_extrema` cuando la lluvia o marea
alcanza un umbral. Usa el contrato vigente de [eventos](../../docs/eventos.md):
exchange `alertabarrio.eventos`, routing key `riesgo.lluvia_extrema`,
lluvia de 1 h y 24 h, y sobre común con UUID. El pronóstico de 24 h es informativo;
no se presenta como lluvia ya medida.

## Ejecución

Desde la raíz, con Python 3.11+ y Docker:
```bash
python tools/preparar_entorno.py
docker compose up -d --build
```

El servicio interno escucha en 8001 y se publica solo en 127.0.0.1.
`GET /salud` verifica Redis. `GET /mediciones/{ciudad}` devuelve la última
medición, o 404 si no existe o venció. No pasa por el Gateway.

Variables: `REDIS_HOST`, `REDIS_PUERTO`, `REDIS_PASSWORD`,
`REDIS_BD_MONITOREO=0`, `RABBITMQ_URL`, `RABBITMQ_EXCHANGE`,
`OPEN_METEO_URL`, `MONITOREO_CRON_MINUTOS=60`.
Las ciudades usan guiones: `santo-domingo`, `san-vicente`.

## Umbrales y fuentes

Defaults: `UMBRAL_LLUVIA_MM_1H=25`, `UMBRAL_LLUVIA_MM_24H=80`,
`UMBRAL_MAREA_M=2.4`. Se permite sufijo por ciudad, por ejemplo
`UMBRAL_LLUVIA_MM_1H_SANTO_DOMINGO=30`. Deben ser positivos y finitos.

Las series meteorológicas deben tener todas las horas necesarias. Un dato ausente,
no numérico o negativo no se sustituye por cero; se conserva el último dato válido
hasta su vencimiento. Los valores de Open-Meteo son estimaciones meteorológicas,
no lecturas de un sensor local.

Las mareas se cargan desde `MONITOREO_MAREAS_RUTA=/app/data/mareas.csv`:
```csv
ciudad,fecha_hora,altura_m
guayaquil,2026-12-09T14:00:00Z,2.7
esmeraldas,2026-12-09T14:00:00Z,1.1
```
Usar datos INOCAR comprobados, alturas en metros y fechas con zona horaria.
Solo se toma el dato de esa ciudad a no más de 30 minutos del momento actual.
Sin archivo o dato vigente la marea queda null; siempre null en Santo Domingo
y Babahoyo. No se inventan ni se extrapolan mareas. No se incluye un CSV ficticio
en la ejecución normal.

## Entrega y fallos

Mediciones y outbox tienen TTL de 3 h en Redis. Una reserva atómica limita
la producción real a un evento por ciudad y hora UTC, incluso con varios procesos.
RabbitMQ confirma publicación persistente y exige una cola enlazada.
Los reintentos cada 30 segundos conservan el mismo evento_id; los consumidores
deben aplicar la idempotencia definida en el contrato. Una caída después del ACK
puede duplicar la entrega con ese mismo ID. Los eventos de más de una hora se
descartan con aviso, en consonancia con el TTL de las colas.

La persistencia efectiva depende del Redis con AOF del Compose y de sus volúmenes.
Un scheduler por contenedor, sin `--reload`; los trabajos no se solapan.

## Simular para QA/demo

Deshabilitado si `MONITOREO_TOKEN_SIMULACION` está vacío. Configurar un secreto
local y enviar `POST http://127.0.0.1:8001/simular` con cabecera
`X-Token-Simulacion` y un JSON como:
```json
{"ciudad":"guayaquil","medido_en":"2026-12-09T14:00:00Z","lluvia_mm_1h":31,"lluvia_mm_24h":96,"marea_m":2.7,"fuente":"combinado"}
```
Actualizar la fecha para la prueba. El evento conserva el contrato y añade
`simulado=true`. No sobrescribe mediciones reales ni consume su cuota horaria.
**Se publica en el flujo real y puede terminar en Telegram**: para QA usar
exclusivamente instancias aisladas y un bot de pruebas, o Telegram desactivado.
El endpoint devuelve 202 al aceptar en Redis; los reintentos gestionan fallos AMQP.
No se permiten llamadas que no superen ningún umbral.

## Pruebas

Desde esta carpeta: `pip install -r requirements.txt pytest`; `python -m pytest -v`.
Las pruebas unitarias no hacen llamadas externas. Las tres de integración se
activan solo con `TEST_REDIS_URL` y `TEST_RABBITMQ_URL` apuntando a instancias
exclusivas: **vacían la base Redis de pruebas**.

Desde la raíz:
```bash
docker compose -p sahid-python-pruebas -f tests/integracion/compose.python.yml up -d --wait
# Redis: redis://localhost:16379/15
# RabbitMQ: amqp://ci:solo-pruebas@localhost:15673
# Configurar TEST_REDIS_URL y TEST_RABBITMQ_URL, luego ejecutar pytest.
docker compose -p sahid-python-pruebas -f tests/integracion/compose.python.yml down
```
CI ejecuta estas pruebas con Redis/RabbitMQ reales y una cola efímera.
