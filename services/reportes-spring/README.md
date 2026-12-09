# reportes-spring — Reportes ciudadanos

| | |
|---|---|
| **Tecnología** | Java 21 · Spring Boot 3 · Spring Data MongoDB · Spring AMQP · cliente gRPC |
| **Responsabilidad** | Recibe reportes ciudadanos (foto + tipo + coordenadas), los guarda, pide la clasificación de la foto al servicio IA por gRPC y publica `reporte_confirmado` en RabbitMQ. |
| **Puerto** | `8081` (host y contenedor) |
| **Base de datos** | MongoDB — base `reportes`, colección `reportes` |
| **Responsable** | Jhonny Romero ([@joel1251](https://github.com/joel1251)) · rama `dev-jhonny` |
| **Issue** | [BACK-002 #5](https://github.com/Sahid-B/EcoHackaton-GestionRiesgos/issues/5) |

## Contratos que consume y produce
- **REST que expone** (ruta interna → ruta pública por el Gateway, según la tabla de traducción de `docs/api.md`):

  | Ruta interna | Ruta pública | Alcance |
  |---|---|---|
  | `POST /reportes` | `POST /api/reportes` | mínimo (#5) |
  | `GET /reportes` | `GET /api/reportes` | mínimo (#5) |
  | `GET /reportes/{id}/foto` | `GET /api/reportes/{id}/foto` | mínimo (#5, lo exige `foto_url`) |
  | `GET /reportes/{id}` | `GET /api/reportes/{id}` | **opcional** |
  | `PATCH /reportes/{id}/estado` | `PATCH /api/reportes/{id}/estado` | **opcional** |
  | `GET /salud` | — (no se publica) | mínimo (#3) |

  Detalle en [`docs/api.md`](../../docs/api.md) §1.2 y §5.
- **Confirmación automática:** un reporte solo pasa a `confirmado` y publica
  `reporte_confirmado` si la llamada gRPC fue `OK`, `supera_umbral` es `true`,
  la clase **no** es `otro` ni no especificada, y hay al menos una detección.
  En cualquier otro caso queda `pendiente` con `clasificacion: null` y **sin
  publicar evento**. Tabla exhaustiva en
  [`docs/api.md`](../../docs/api.md) §3.1.
- **gRPC que llama:** `ia.v1.ClasificadorFotos/Clasificar` en `ia-python:50051` → [`proto/ia.proto`](../../proto/ia.proto)
- **Evento que publica:** `reporte_confirmado` → [`docs/eventos.md`](../../docs/eventos.md)

## Dependencias en ejecución
MongoDB · RabbitMQ · `ia-python` (si IA no responde, el reporte se guarda con
`estado: "pendiente"` y `clasificacion: null`; ver `docs/api.md`).

## Variables de entorno
`PUERTO_REPORTES`, `MONGO_URI`, `RABBITMQ_URL`, `RABBITMQ_EXCHANGE`,
`IA_GRPC_DESTINO`, `REPORTES_RUTA_FOTOS`, `REPORTES_TAMANO_MAXIMO_FOTO_MB`,
`JWT_SECRETO`.

## Estado
Solo estructura y contratos (ARC-001 / ARC-002). La implementación llega en BACK-002.
