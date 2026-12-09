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
`REPORTES_TIMEOUT_IA_MS`, `REPORTES_REINTENTO_EVENTOS_MS`.

No necesita `JWT_SECRETO`: la firma y el control de acceso público corresponden
al Gateway. Solo se confía en cabeceras internas de ese Gateway. El puerto
publicado por Compose está limitado a `127.0.0.1` para desarrollo local.

## Estado
Implementado en BACK-002 (#5). No incluye los endpoints opcionales de consulta
individual o moderación. La clasificación usa el servidor real de Sahid cuando
esté disponible; no se incluye un modelo de IA simulado en producción.

## Ejecutar con Docker

Desde la raíz del repositorio, con `.env` preparado:

```bash
docker compose up -d --build reportes-spring
docker compose ps --all
curl http://localhost:8081/salud
```

Compose espera a MongoDB y a la inicialización de RabbitMQ, monta un volumen
persistente de fotos y limita el contenedor a 768 MiB. No depende del arranque
de IA: si no está disponible, el reporte se conserva como `pendiente`.
`GET /salud` es una comprobación de que el proceso responde, no una prueba
completa de disponibilidad de sus dependencias; para datos y mensajería se
usan las comprobaciones de integración descritas abajo.

Ejemplo local de un POST interno (Bash o PowerShell usando `curl.exe`):

```bash
curl -X POST http://localhost:8081/reportes -F foto=@hueco.jpg -F ciudad=santo-domingo -F tipo_riesgo=socavon -F lat=-0.253040 -F lon=-79.175290
curl "http://localhost:8081/reportes?ciudad=santo-domingo&pagina=1&por_pagina=20"
```

La API pública futura está en `/api/reportes` del Gateway. `foto_url` y
`Location` usan ese prefijo; en una prueba directa al puerto 8081 se omite
`/api`. No uses el formulario para enviar identidad: `usuario_id` o `rol` del
cuerpo se ignoran. Un POST directo sin cabecera interna se guarda anónimo;
el Gateway debe exigir JWT antes de permitir el POST público.

Las fotos se verifican por firma y por decodificación JPEG/PNG, hasta 8 MiB y
100 megapíxeles. La lectura de validación utiliza muestreo para no reservar
el mapa completo de una imagen grande. Los nombres de archivo son UUID del
servidor. La clasificación solo confirma si cumple todas las reglas de
`docs/api.md` y su `reporte_id` coincide con el solicitado.

## Entrega de eventos

El estado confirmado y el sobre con `evento_id` estable se guardan juntos en
el mismo documento MongoDB antes de publicar. Solo se retira `evento_pendiente`
después de recibir ACK y comprobar que RabbitMQ no devolvió el mensaje.
Si el broker falla, falta el exchange o no hay binding, una tarea periódica
reintenta el mismo sobre. Puede haber reentregas con el mismo identificador;
el consumidor aplica la idempotencia acordada en `docs/eventos.md`.

## Pruebas

Requiere JDK 21 y Maven. Desde esta carpeta:

```bash
mvn -B verify
```

Para pruebas reales, inicia MongoDB y RabbitMQ con Compose y define `MONGO_URI`
y `RABBITMQ_URL` en el entorno del proceso. Para cargarlas desde la configuración
de Compose en PowerShell, sin imprimir las claves (desde la raíz):

```powershell
$configReportes = docker compose config --format json | ConvertFrom-Json
$env:MONGO_URI = $configReportes.services.'reportes-spring'.environment.MONGO_URI
$env:RABBITMQ_URL = $configReportes.services.'reportes-spring'.environment.RABBITMQ_URL
mvn -B -f services/reportes-spring/pom.xml verify -Preal
```

Las pruebas reales usan HTTP, MongoDB y RabbitMQ reales y un doble gRPC de IA.
Crean una base `reportes_it_<uuid>`, un exchange, una cola y una carpeta de
fotos exclusivos, y los retiran al terminar. Nunca purgan la cola de Riesgo ni
la colección del servicio. Desde el equipo convierten los nombres `mongo` y
`rabbitmq` a `127.0.0.1`; si cambias sus puertos publicados, proporciona URI de
prueba con esos puertos. `-Preal` requiere las credenciales, no omite la prueba
silenciosamente si faltan.

Cubren creación y fotos, filtros, validación, IA no disponible, respuestas no
confirmables, timeout, publicación fallida y recuperación de un evento sin
ruta conservando su identificador. Los stubs de gRPC se generan en Maven;
no hay archivos generados ni claves que deban subirse a Git.
