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
Scripts en [`db/`](db/): `01_esquema.sql` (tablas + índices GIST) y
`02_semilla_ciudades.sql` (las 5 ciudades). Ambos son idempotentes.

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
- `lluvia_mm_24h` y `marea_m` salen `null` y `reportes_confirmados_24h` sale `0`
  hasta que BACK-005 (#10) guarde esos datos.

## Capas `GET /capas/{ciudad}/{tipo}` (BACK-004 #9)
- FeatureCollection RFC 7946 (`application/geo+json`, `[lon, lat]`, 6 decimales)
  armada en PostGIS con `json_agg`; filtro opcional `?nivel_minimo=naranja`.
- Ciudad, tipo o nivel fuera de su enum → `422 valor_no_aceptable`. Capa sin
  zonas → `200` con `features: []`.
- Medido con 5000 zonas sintéticas en Guayaquil (6,4 MB): ~0,4–0,65 s.

```bash
cd services/riesgo-net
dotnet test
RIESGO_CONNECTION_STRING="Host=localhost;Port=5432;Database=riesgo;Username=riesgo_app;Password=..." \
  dotnet run --project src/Riesgo.Api   # http://localhost:5001/riesgo?lat=-2.170998&lon=-79.922359
```

## Variables de entorno
`PUERTO_RIESGO`, `RIESGO_CONNECTION_STRING`, `RABBITMQ_URL`, `RABBITMQ_EXCHANGE`.

## Estado
Carpeta creada por ARC-001 con los contratos de ARC-002 ya definidos, para que
DB-001 y BACK-003/004/005 se puedan implementar sin esperar a otros servicios.
