# Infraestructura local — OPS-001 (#3)

Requisitos: Docker Desktop iniciado con contenedores Linux, Docker Compose
v2.20+ y Python 3.11+. Estos comandos funcionan desde la raíz del repositorio
en PowerShell y en Bash.

## Arranque

```bash
python tools/preparar_entorno.py
docker compose up -d
python tools/comprobar_infra.py
```

El primer comando crea `.env` con claves aleatorias coherentes entre las
variables y las cadenas de conexión. Si `.env` existe, lo conserva y sale con
un mensaje; continúa con el archivo existente si ya está completo. Los tokens
de Cesium, Telegram y satélites no son necesarios para esta infraestructura.

La primera descarga de imágenes puede tardar. El último comando espera hasta
180 segundos por los servicios y realiza consultas reales en cada motor.
`rabbitmq-init`, `postgis-init` y `postgres-init` deben terminar con código `0`:
son tareas de inicialización, no servidores permanentes. Las dos últimas aplican
las migraciones SQL también en volúmenes existentes antes de arrancar Riesgo y
Usuarios. Un error SQL impide el arranque del servicio dependiente.

```bash
docker compose ps --all
docker compose logs rabbitmq-init
docker compose logs --tail 50 postgis postgres mongo redis rabbitmq
```

## Conexiones

Los puertos del host se publican en `127.0.0.1`. Dentro de Docker se usa el
nombre del servicio y su puerto interno. Las claves están en `.env`.

| Motor | Desde el equipo | Desde la red `backend` | Base / usuario |
|---|---|---|---|
| PostGIS | `localhost:5432` | `postgis:5432` | `riesgo` / `riesgo_app` |
| PostgreSQL | `localhost:5433` | `postgres:5432` | `usuarios` / `usuarios_app` |
| MongoDB | `localhost:27017` | `mongo:27017` | `reportes` / `reportes_app`, `authSource=admin` |
| Redis | `localhost:6379` | `redis:6379` | BD 0 monitoreo, BD 1 alertas |
| RabbitMQ AMQP | `localhost:5672` | `rabbitmq:5672` | vhost `/`, usuario `alertabarrio` |
| RabbitMQ panel | <http://localhost:15672> | `rabbitmq:15672` | credenciales de `.env` |

Si un puerto está ocupado, cambia solo `PUERTO_POSTGIS`, `PUERTO_POSTGRES`,
`PUERTO_MONGO`, `PUERTO_REDIS`, `RABBITMQ_PUERTO` o `RABBITMQ_PUERTO_PANEL`
en `.env`. Los destinos internos no cambian.

Si ejecutas un backend desde tu IDE, sustituye los nombres de servicio por
`localhost` y usa el puerto publicado de la tabla. En particular, Usuarios
usa **5433** desde el equipo y **5432** desde un contenedor.

## Qué puede hacer cada integrante

- **Esteban:** ejecutar las migraciones de Riesgo sobre PostGIS y las de
  Usuarios sobre PostgreSQL. La extensión PostGIS ya está creada por la imagen;
  el esquema y los datos de ciudades siguen a cargo de DB-001 (#7).
- **Sahid:** usar Redis BD 0 y publicar `lluvia_extrema` en RabbitMQ; cargar sus
  GeoJSON a PostGIS cuando DB-001 esté integrado.
- **Alertas (Jhonny):** Redis BD 1 y consumo de `riesgo_alto` para Telegram.
- **Jhonny:** guardar los reportes en MongoDB y publicar `reporte_confirmado`.

Reportes, Gateway, Usuarios, Riesgo, Alertas y PWA están incorporados con sus Dockerfiles.
`docker compose up -d --build` levanta los cinco motores, las tres tareas de inicialización,
Reportes con su volumen de fotos, Gateway en `localhost:8080`, Usuarios en `localhost:5002`,
Riesgo en `localhost:5001`, Alertas en `localhost:3000` y PWA en `localhost:5173`.
Los servicios .NET ejecutan como usuario sin privilegios y esperan a que sus migraciones
terminen correctamente. Riesgo espera también a RabbitMQ y consume los eventos reales.
Sin token de Telegram, Alertas arranca en modo desactivado y no consume mensajes como enviados.
El mapa 3D de la PWA funciona en modo demo sin `VITE_CESIUM_ION_TOKEN`; con el token
público de Cesium habilita terreno, edificios OSM y capas GeoJSON.
La PWA sirve sus archivos estáticos y reenvía `/api` al Gateway. El Gateway no necesita
que todos los backends estén implementados para arrancar: una dependencia
ausente o que supera el timeout responde `503` con Problem Details.
IA y Monitoreo siguen pendientes de sus respectivos issues.
Ejecución y pruebas en los README de [Reportes](../services/reportes-spring/README.md)
y [Gateway](../services/gateway-spring/README.md), y en el [frontend](../frontend/README.md).

La [prueba de integración Docker](integracion.md) comprueba Usuarios/Gateway, Reportes,
Riesgo y Alertas con motores reales, eventos sintéticos y Telegram simulado.

### Migraciones sin borrar volúmenes

```bash
docker compose run --rm postgis-init
docker compose run --rm postgres-init
docker compose up -d usuarios-net riesgo-net
```

Los scripts son idempotentes. La semilla agrega ciudades faltantes sin reemplazar sus
datos existentes, incluidos límites oficiales cargados después. No hace falta borrar
volúmenes para añadir las tablas de recálculo de BACK-005.

Para incorporar un servicio, conéctalo a `backend`, pasa únicamente sus
variables y usa `depends_on: {motor: {condition: service_healthy}}`. Si publica
o consume eventos, espera también a `rabbitmq-init` con
`condition: service_completed_successfully`.

## RabbitMQ

`rabbitmq-init` configura por HTTP Management, después del arranque autenticado:

- Exchanges `alertabarrio.eventos` y `alertabarrio.eventos.dlx`, tipo `topic`.
- Colas `riesgo.lluvia_extrema`, `riesgo.reporte_confirmado` y
  `alertas.riesgo_alto`, con sus bindings, TTL de una hora y dead-letter.
- Cola `dlq.todos`, enlazada a `dlq.#` en la DLX.

Las declaraciones son idempotentes y coinciden con [eventos.md](eventos.md).
Cada consumidor puede volver a declarar su cola con los mismos argumentos;
el `prefetch=10` se configura en su cliente AMQP. No se publica ningún evento
del negocio durante las pruebas: la comprobación crea dos colas temporales y
una routing key aleatoria, prueba publicación/consumo/dead-letter y las elimina.

Si cambias `RABBITMQ_EXCHANGE`, la DLX se deriva añadiendo `.dlx`; actualiza a
todos los productores y consumidores. Para repetir la inicialización:

```bash
docker compose run --rm rabbitmq-init
```

## Datos y reinicio

Los cinco motores tienen volúmenes persistentes propios. Para detener y volver
a arrancar conservando los datos:

```bash
docker compose down
docker compose up -d
```

No uses `down --volumes` si quieres conservarlos: elimina las bases y las colas.
Las variables de credenciales de PostgreSQL, MongoDB y RabbitMQ inicializan
volúmenes vacíos; cambiar `.env` no cambia las claves de bases ya existentes.

Para diagnosticar sin mostrar valores de `.env`:

```bash
docker compose config --quiet
python tools/comprobar_infra.py
```

Las imágenes usan versiones explícitas, no `latest`. Referencias:
[Docker Compose: salud y dependencias](https://docs.docker.com/compose/how-tos/startup-order/),
[interpolación de variables](https://docs.docker.com/compose/how-tos/environment-variables/variable-interpolation/)
y [API HTTP de RabbitMQ](https://www.rabbitmq.com/docs/http-api-reference).

## Servicios incorporados en MON-001 / IA-001

Compose incorpora Monitoreo (8001), IA (HTTP 8000 y gRPC 50051) y arranque
de Riesgo (5001) y Usuarios (5002) con sus bases existentes. Los puertos de
backend quedan publicados solo en 127.0.0.1. IA sin pesos responde de forma
degradada y no confirma peligros. Para los contratos y límites consultar los
README de cada servicio. Las pruebas locales reproducibles y sus resultados
están en [tests/integracion](../tests/integracion/README.md).
