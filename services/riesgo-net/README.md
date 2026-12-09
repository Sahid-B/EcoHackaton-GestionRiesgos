# riesgo-net — Semáforo de riesgo y capas geográficas

| | |
|---|---|
| **Tecnología** | C# · ASP.NET Core 8 · EF Core · NetTopologySuite · Npgsql · MassTransit (RabbitMQ) |
| **Responsabilidad** | Calcula el nivel de riesgo (verde/amarillo/naranja/rojo) de una coordenada, devuelve el punto seguro más cercano y publica las capas de inundación, socavón y deslave en GeoJSON. Recalcula zonas al recibir eventos de lluvia y reportes. |
| **Puerto** | `5001` (host y contenedor) |
| **Base de datos** | PostgreSQL + PostGIS — base `riesgo` (tablas `ciudades`, `zonas_riesgo`, `hundimientos`, `puntos_seguros`) |
| **Responsable** | Esteban Larco ([@EMLarco](https://github.com/EMLarco)) · rama `dev-esteban` |
| **Issues** | [DB-001 #7](https://github.com/Sahid-B/EcoHackaton-GestionRiesgos/issues/7) · [BACK-003 #8](https://github.com/Sahid-B/EcoHackaton-GestionRiesgos/issues/8) · [BACK-004 #9](https://github.com/Sahid-B/EcoHackaton-GestionRiesgos/issues/9) · [BACK-005 #10](https://github.com/Sahid-B/EcoHackaton-GestionRiesgos/issues/10) |

## Contratos que consume y produce
- **REST que expone** (ruta interna → ruta pública por el Gateway, según la tabla de traducción de `docs/api.md`):

  | Ruta interna | Ruta pública | Alcance |
  |---|---|---|
  | `GET /riesgo?lat=&lon=` | `GET /api/riesgo?lat=&lon=` | mínimo (#8) |
  | `GET /capas/{ciudad}/{tipo}` | `GET /api/riesgo/capas/{ciudad}/{tipo}` | mínimo (#9) |
  | `POST /riesgo/simulacion` | `POST /api/riesgo/simulacion` | **opcional** — propuesta de ARC-002, no obligatoria |
  | `GET /salud` | — (no se publica) | mínimo (#3) |

  La ruta de capas es **literalmente** la del issue #9: sin prefijo `/riesgo`
  y sin `/api`. Detalle en [`docs/api.md`](../../docs/api.md) §1.3.
- **Eventos que consume:** `lluvia_extrema`, `reporte_confirmado`
- **Evento que publica:** `riesgo_alto`
- Colas, routing keys y JSON en [`docs/eventos.md`](../../docs/eventos.md).

## Base de datos (DB-001 #7)
Scripts en [`db/`](db/): `01_esquema.sql` (tablas + índices GIST),
`02_semilla_ciudades.sql` (las 5 ciudades) y `03_recalculo.sql` (BACK-005:
`nivel_base`, `lluvias`, `reportes_confirmados`, `eventos_procesados`).
Todos son idempotentes; en un volumen existente ejecuta también el `03`.

- Volumen nuevo: `docker compose up postgis` los ejecuta solo.
- Volumen ya existente (no vuelve a inicializar), ejecútalos a mano:
  ```bash
  docker compose exec -T postgis psql -U riesgo_app -d riesgo -v ON_ERROR_STOP=1 < services/riesgo-net/db/01_esquema.sql
  docker compose exec -T postgis psql -U riesgo_app -d riesgo -v ON_ERROR_STOP=1 < services/riesgo-net/db/02_semilla_ciudades.sql
  ```

## Semáforo `GET /riesgo` (BACK-003 #8)
- Código: `src/Riesgo.Api` (API mínima + Npgsql/NetTopologySuite). El cálculo
  está en `Semaforo.cs`, sin base de datos; sus pruebas en `tests/Riesgo.Tests`.
- Regla: gana la zona de mayor nivel que contiene el punto; una medición InSAR
  a ≤ 100 m con ≤ −10 mm/año sube a `amarillo` y con ≤ −20 mm/año a `naranja`
  (tipo `socavon`). El punto seguro es el más cercano a ≤ 15 km, si no `null`.
- `factores`: lluvia y marea vigentes de la ciudad (o `null`) y reportes
  confirmados en 24 h dentro de la zona, que guarda BACK-005.

## Capas `GET /capas/{ciudad}/{tipo}` (BACK-004 #9)
- FeatureCollection RFC 7946 (`application/geo+json`, `[lon, lat]`, 6 decimales)
  armada en PostGIS con `json_agg`; filtro opcional `?nivel_minimo=naranja`.
- Ciudad, tipo o nivel fuera de su enum → `422 valor_no_aceptable`. Capa sin
  zonas → `200` con `features: []`.
- Medido con 5000 zonas sintéticas en Guayaquil (6,4 MB): ~0,4–0,65 s.

## Eventos (BACK-005 #10)
- Consume `riesgo.lluvia_extrema` y `riesgo.reporte_confirmado` con
  RabbitMQ.Client (ack manual, prefetch 10, fallo → `nack` sin reencolar → DLQ).
  Publica `riesgo_alto` en `alertas.riesgo_alto` con *publisher confirms*.
- Cada evento se procesa en **una transacción**: `evento_id` (idempotencia, 24 h),
  dato guardado, niveles de `zonas_riesgo` y publicación antes del commit.
- Regla (`Recalculo.cs`): nivel = `nivel_base` + lluvia + reportes, tope `rojo`.
  - Lluvia (solo inundación y deslave): supera umbral 24 h o 1 h → +1;
    ≥ 1,5 × umbral 24 h, o umbral + marea alta en inundación → +2. Solo marea
    alta en inundación → +1. Una medición vale 6 h.
  - Reportes confirmados del mismo tipo en la zona en 24 h: 1 → +1, ≥ 3 → +2.
  - `riesgo_alto` solo cuando el nivel **sube** a `naranja` o `rojo` (D9).
- Cada 15 min se recalcula todo (`disparado_por: recalculo_programado`), para que
  las zonas bajen cuando la lluvia o los reportes caducan.
- Sin `RABBITMQ_URL` el servicio arranca solo con la API (avisa en el log).
- Quien recargue capas debe poner `nivel_base = NULL` en las zonas cambiadas.

```bash
cd services/riesgo-net
dotnet test
RIESGO_CONNECTION_STRING="Host=localhost;Port=5432;Database=riesgo;Username=riesgo_app;Password=..." \
  dotnet run --project src/Riesgo.Api   # http://localhost:5001/riesgo?lat=-2.170998&lon=-79.922359
```

## Variables de entorno
`PUERTO_RIESGO`, `RIESGO_CONNECTION_STRING`, `RABBITMQ_URL`, `RABBITMQ_EXCHANGE`.

## Estado
DB-001, BACK-003, BACK-004 y BACK-005 implementados. Dockerfile y Compose incorporados.

```sh
docker compose up -d --build riesgo-net
```

Espera PostGIS saludable, `postgis-init` con las tres migraciones aplicadas y
`rabbitmq-init` terminado. Las migraciones funcionan con volúmenes existentes;
la semilla no reemplaza ciudades ya cargadas. Contenedor sin privilegios, límite
de memoria 256 MB y salud HTTP en el puerto 5001. El Gateway ya apunta a este servicio.
Prueba reproducible: [integración Docker](../../docs/integracion.md).
