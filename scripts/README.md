# scripts/ — Herramientas de datos

## `cargar_postgis.py` — carga de capas a PostGIS (DATA-003 [#14](https://github.com/Sahid-B/EcoHackaton-GestionRiesgos/issues/14))

Lee los GeoJSON de `data/procesados/` y los inserta en la tabla `zonas_riesgo` de
la base `riesgo` (la que usa `riesgo-net` para `GET /api/riesgo/capas/{ciudad}/{tipo}`).

| Archivo | Lo genera | `tipo_riesgo` en la tabla |
|---|---|---|
| `acumulacion_<ciudad>.geojson` | `data/notebooks/terreno_pysheds.ipynb` (DATA-003) | `inundacion` |
| `deslave_<ciudad>.geojson` | `data/notebooks/terreno_pysheds.ipynb` (DATA-003) | `deslave` |
| `inundacion_<ciudad>.geojson` | `data/notebooks/inundaciones.ipynb` (DATA-001), si existe | `inundacion` |

### 1. Instalar
```bash
pip install -r scripts/requirements.txt
```

### 2. Conexión (`DATABASE_URL`)
La contraseña **nunca** va en el código: se lee de la variable `DATABASE_URL`.
Usa `POSTGIS_PASSWORD` y `PUERTO_POSTGIS` de tu `.env` (lo crea `python tools/preparar_entorno.py`).

```bash
# Linux / macOS / Git Bash
export DATABASE_URL="postgresql://riesgo_app:<POSTGIS_PASSWORD>@localhost:5432/riesgo"
```
```powershell
# Windows PowerShell
$env:DATABASE_URL = "postgresql://riesgo_app:<POSTGIS_PASSWORD>@localhost:5432/riesgo"
```
Si la clave tiene caracteres como `@`, `/` o `:`, escríbelos codificados (`%40`, `%2F`, `%3A`).

### 3. Cargar
```bash
docker compose up -d postgis                       # crea tablas y ciudades (DB-001)
python scripts/cargar_postgis.py --probar          # valida los archivos sin tocar la base
python scripts/cargar_postgis.py --reemplazar      # carga (o recarga sin duplicar)
```

| Opción | Qué hace |
|---|---|
| `--reemplazar` | Antes de insertar borra las filas de la **misma ciudad, tipo y fuente**. Se filtra también por fuente para no borrar las zonas de DATA-001 al recargar las de DATA-003 (las dos son `inundacion`). |
| `--probar` | Solo lee y valida los GeoJSON; muestra cuántos polígonos hay por ciudad, tipo y nivel. |
| `--carpeta RUTA` | Otra carpeta de GeoJSON (por defecto `data/procesados`). |
| `--tabla NOMBRE` | Otra tabla (por defecto `zonas_riesgo`). |

Todo va en **una transacción**: si algo falla, no queda nada a medias. Al final imprime un resumen:

```
Resumen (zonas_riesgo):
                       insertadas  borradas
ciudad     tipo
esmeraldas deslave              3         3
           inundacion         239       239
guayaquil  deslave              1         1
           inundacion         880       880
Total insertadas: 1123
```

### Cómo se adapta a la tabla
La tabla final es la de DB-001 (`services/riesgo-net/db/01_esquema.sql`). El script mira qué
columnas tiene y llena solo esas. Los nombres están en el diccionario `COLUMNAS` al inicio
del script, para cambiarlos si la tabla cambia.

- `nivel` 1-2-3 se guarda como `amarillo` / `naranja` / `rojo` cuando la columna es de texto (así lo
  piden `GET /capas` y el mapa de la PWA). La equivalencia está en `NIVEL_TEXTO`.
- `ciudad` se guarda como el *slug* de `docs/convenciones.md` (`santo_domingo` → `santo-domingo`).
- `nombre` (obligatorio en DB-001) se genera, p. ej. `Acumulación de agua · nivel 3 · 0001`.
- `area_m2` solo se guarda si la tabla tiene esa columna (la API la calcula con `ST_Area`).
- Polygon → MultiPolygon y las geometrías inválidas se arreglan (`make_valid`), porque la tabla exige `ST_IsValid`.
- Las zonas nuevas entran con `nivel_base = NULL`, como pide BACK-005: el recálculo parte de `nivel`.
- Si la tabla **no existe** (una base vacía fuera de Docker), se crea la versión simple del issue:
  `id SERIAL`, `ciudad`, `tipo_riesgo`, `nivel INT`, `fuente`, `area_m2`, `geom geometry(MultiPolygon, 4326)`,
  `creado_en` y un índice GIST.

## `verificar.sql` — comprobar la carga

```bash
docker compose exec -T postgis psql -U riesgo_app -d riesgo < scripts/verificar.sql
# con otra coordenada:
docker compose exec -T postgis psql -U riesgo_app -d riesgo -v lon=-79.70 -v lat=0.95 < scripts/verificar.sql
```
```powershell
Get-Content scripts/verificar.sql | docker compose exec -T postgis psql -U riesgo_app -d riesgo
```

Muestra: (1) zonas y hectáreas por ciudad, tipo y nivel; (2) conteo por fuente; (3) **si una coordenada cae
en una zona de riesgo** (`ST_Contains`); (4) un punto que seguro cae dentro de cada capa, para probar;
(5) control de calidad (geometrías inválidas, SRID y zonas fuera de su ciudad: todo debe dar 0).

La consulta de la coordenada, sola:
```sql
SELECT ciudad, tipo_riesgo, nivel, nombre
FROM zonas_riesgo
WHERE ST_Contains(geom, ST_SetSRID(ST_MakePoint(-79.922359, -2.170998), 4326));  -- (lon, lat)
```

## Comprobar el endpoint `GET /api/riesgo/capas/{ciudad}/{tipo}` (BACK-004)

```bash
docker compose up -d postgis riesgo-net gateway-spring
# Por el Gateway (ruta pública, no pide token):
curl -s "http://localhost:8080/api/riesgo/capas/guayaquil/inundacion" | python -c "import json,sys; d=json.load(sys.stdin); print(len(d['features']), 'zonas')"
curl -s "http://localhost:8080/api/riesgo/capas/esmeraldas/deslave?nivel_minimo=naranja" | head -c 600
# Directo al servicio (sin Gateway):
curl -s "http://localhost:5001/capas/santo-domingo/deslave" | head -c 600
```
```powershell
$capa = Invoke-RestMethod "http://localhost:8080/api/riesgo/capas/guayaquil/inundacion"
$capa.features.Count
$capa.features[0].properties
```

Qué esperar:
- `200` con `{"type": "FeatureCollection", "features": [...]}`; cada zona con `nombre`, `ciudad`,
  `tipo_riesgo`, `nivel` (`amarillo`/`naranja`/`rojo`), `area_m2` y `fuente`.
- El número de zonas debe coincidir con la consulta 1 de `verificar.sql`.
- La ciudad va **con guion** (`santo-domingo`, `san-vicente`). `santo_domingo` o un tipo como
  `acumulacion` responden `422 valor_no_aceptable`. La acumulación se publica como `inundacion`.
- Una capa sin zonas responde `200` con `features: []`.
- En la PWA (`http://localhost:5173/#mapa`) las capas se ven en el mapa 3D al marcar la ciudad y el tipo.
## InSAR: preparar, enviar y revisar sin duplicar trabajos

Instala `hyp3-sdk`, `asf_search`, `python-dotenv` y `shapely` en tu entorno de datos. Configura `EARTHDATA_USUARIO` y `EARTHDATA_PASSWORD` localmente en `.env`. La cuenta debe autorizar la aplicación ASF en Earthdata; no incluyas credenciales en el notebook o en Git.

```bash
python scripts/preparar_insar.py          # búsqueda y plan; no envía
python scripts/preparar_insar.py --enviar # envía el plan, hasta ocho pares, sin compras
python scripts/preparar_insar.py --estado # consulta sin volver a enviar
```

El plan se guarda en `data/crudos/insar/plan_santo_domingo.json` (ignorado). Usa nombres derivados de los dos gránulos y consulta trabajos existentes antes del envío. Un corte con respuesta incierta detiene los reenvíos automáticos. La selección usa la misma órbita y marco, cobertura de toda el área y fechas conectadas recientes; no distribuye ocho pares aislados entre dieciocho meses. Esta selección prioriza una prueba procesable, sin afirmar una tendencia anual validada. HyP3 Basic es la cuota gratuita; el script consulta saldo y nunca compra créditos. [Cuota y coste de productos](https://hyp3-docs.asf.alaska.edu/using/credits/).

Después de descargar y procesar **productos reales** con el notebook:

```bash
python scripts/cargar_hundimientos.py data/procesados/hundimiento_santo_domingo.geojson --probar
# DATABASE_URL se configura en el entorno; no escribirla en el código.
python scripts/cargar_hundimientos.py data/procesados/hundimiento_santo_domingo.geojson --reemplazar
```

El importador exige coordenadas válidas de Ecuador, coherencia >= 0,7, velocidad negativa significativa, fuente y fecha con zona horaria. La recarga reemplaza únicamente ciudad y fuente del producto dentro de una transacción; una colección vacía no borra datos. El mapa lee estos puntos desde `/api/riesgo/hundimientos/{ciudad}`, separados de los incidentes confirmados. El notebook rechaza unidades o georreferencia desconocidas y requiere incidencia real: no inventa un CRS o un ángulo para obtener coordenadas.
