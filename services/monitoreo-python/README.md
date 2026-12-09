# monitoreo-python — Lluvia y marea → eventos

| | |
|---|---|
| **Tecnología** | Python 3.11 · FastAPI · APScheduler · httpx · pika (RabbitMQ) · redis-py |
| **Responsabilidad** | Cada hora consulta la lluvia pronosticada (Open-Meteo) y la marea de las 5 ciudades, guarda la última medición en Redis y publica `lluvia_extrema` cuando se supera un umbral. |
| **Puerto** | `8001` (host y contenedor) — solo `GET /salud` y `GET /mediciones/{ciudad}` para diagnóstico |
| **Base de datos** | Redis, base `0` (`REDIS_BD_MONITOREO`). Claves `monitoreo:medicion:{ciudad}`, TTL 3 h. |
| **Responsable** | Sahid Bosquez ([@Sahid-B](https://github.com/Sahid-B)) · rama `dev-sahid` |
| **Issue** | [MON-001 #16](https://github.com/Sahid-B/EcoHackaton-GestionRiesgos/issues/16) |

## Contratos
- **Evento que publica:** `lluvia_extrema` → [`docs/eventos.md`](../../docs/eventos.md). Lo consume `riesgo-net`.
- No consume eventos ni expone API pública a través del Gateway.

## Umbrales
Valores por defecto en `UMBRAL_LLUVIA_MM_24H`, `UMBRAL_LLUVIA_MM_1H` y
`UMBRAL_MAREA_M`. Se pueden sobrescribir por ciudad con variables
`UMBRAL_LLUVIA_MM_24H_<CIUDAD>` (ej. `UMBRAL_LLUVIA_MM_24H_GUAYAQUIL=60`).
Los identificadores de ciudad están en
[`docs/convenciones.md`](../../docs/convenciones.md).

## Variables de entorno
`PUERTO_MONITOREO`, `REDIS_HOST`, `REDIS_PASSWORD`, `REDIS_BD_MONITOREO`,
`RABBITMQ_URL`, `RABBITMQ_EXCHANGE`, `OPEN_METEO_URL`, `MONITOREO_CRON_MINUTOS`,
umbrales.

## Estado
Carpeta y contrato de eventos listos (ARC-001 / ARC-002). La implementación llega en MON-001.
