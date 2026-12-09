# alertas-node — Alertas por Telegram

| | |
|---|---|
| **Tecnología** | Node.js 20 · Express · node-telegram-bot-api · amqplib · redis |
| **Responsabilidad** | Consume `riesgo_alto` y envía la alerta por Telegram a los suscriptores de la zona afectada. Gestiona la suscripción (`/start` + ubicación) y expone la consulta de suscripciones a la PWA. |
| **Puerto** | `3000` (host y contenedor) |
| **Base de datos** | Redis, base `1` (`REDIS_BD_ALERTAS`). Suscriptores en `alertas:suscriptor:{id}` y el índice por ciudad en `alertas:ciudad:{ciudad}`. |
| **Responsable** | Andy Laglaguano ([@andylaglaguano9-max](https://github.com/andylaglaguano9-max)) · rama `dev-andy` |
| **Issue** | [ALERT-001 #21](https://github.com/Sahid-B/EcoHackaton-GestionRiesgos/issues/21) |

## Contratos
- **Evento que consume:** `riesgo_alto` (cola `alertas.riesgo_alto`) → [`docs/eventos.md`](../../docs/eventos.md)
- **REST que expone** (ruta interna → ruta pública por el Gateway, según la tabla de traducción de `docs/api.md`):

  | Ruta interna | Ruta pública | Alcance |
  |---|---|---|
  | `POST /suscripciones` | `POST /api/alertas/suscripciones` | mínimo (#21) |
  | `GET /suscripciones/yo` | `GET /api/alertas/suscripciones/yo` | **opcional** |
  | `DELETE /suscripciones/{id}` | `DELETE /api/alertas/suscripciones/{id}` | **opcional** — la baja también se hace desde el bot |
  | `GET /salud` | — (no se publica) | mínimo (#3) |

  Detalle en [`docs/api.md`](../../docs/api.md) §1.2 y §5.
- No publica eventos.

## Variables de entorno
`PUERTO_ALERTAS`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_NOMBRE_BOT`, `RABBITMQ_URL`,
`RABBITMQ_EXCHANGE`, `REDIS_HOST`, `REDIS_PASSWORD`, `REDIS_BD_ALERTAS`, `JWT_SECRETO`.
El token del bot es un secreto: va en `.env`, nunca en el repositorio.

## Funcionamiento

- `POST /suscripciones` exige `X-Usuario-Id`, guarda la suscripción en Redis
  BD 1 e indexa por ciudad, usuario y chat.
- `GET /suscripciones/yo` y `DELETE /suscripciones/{id}` completan el flujo de
  la PWA y validan la propiedad de la suscripción.
- El consumidor declara de forma idempotente la cola `alertas.riesgo_alto`,
  descarta alertas expiradas, calcula distancia geográfica y respeta el nivel
  mínimo de cada suscriptor. La clave de idempotencia dura 24 horas.
- `/start` muestra el chat ID y solicita ubicación; al recibir una ubicación la
  conserva una hora. `/stop` elimina las suscripciones de ese chat.
- Si `TELEGRAM_BOT_TOKEN` está vacío, el servicio mantiene REST y RabbitMQ
  activos para desarrollo, pero no intenta enviar mensajes.

## Probar localmente

```bash
npm ci
npm test
```

En Docker, el servicio se incorpora con `docker compose up -d --build
alertas-node gateway-spring`; necesita Redis, RabbitMQ y las credenciales de
`.env` preparadas por `python tools/preparar_entorno.py`.
