# data/ — Datos satelitales y derivados

Trabajo **offline** (Google Colab / local). Nada de esta carpeta se ejecuta
dentro de `docker compose`: su salida son capas que se cargan en PostGIS para
el servicio `riesgo-net`.

| Carpeta | Contenido | Issues |
|---|---|---|
| [`notebooks/`](notebooks/) | Notebooks de Colab: geemap (inundaciones), hyp3-sdk + MintPy (hundimiento InSAR), pysheds (acumulación de flujo y pendientes) | [DATA-001 #12](https://github.com/Sahid-B/EcoHackaton-GestionRiesgos/issues/12) · [DATA-002 #13](https://github.com/Sahid-B/EcoHackaton-GestionRiesgos/issues/13) · [DATA-003 #14](https://github.com/Sahid-B/EcoHackaton-GestionRiesgos/issues/14) |
| [`procesados/`](procesados/) | GeoJSON listos para cargar a PostGIS | DATA-001/002/003 → DB-001 |
| [`../scripts/`](../scripts/) | `cargar_postgis.py`: carga los GeoJSON a `zonas_riesgo` · `verificar.sql`: consultas de comprobación | [DATA-003 #14](https://github.com/Sahid-B/EcoHackaton-GestionRiesgos/issues/14) |

**Responsable:** Sahid Bosquez ([@Sahid-B](https://github.com/Sahid-B)) · rama `dev-sahid`

## Reglas para los archivos procesados
- Formato **GeoJSON**, CRS **EPSG:4326 (WGS84)**, orden de coordenadas `[lon, lat]`
  como exige la especificación GeoJSON.
- Nombre: `{ciudad}_{tipo}_{YYYYMMDD}.geojson`
  (ej. `santo-domingo_socavon_20261208.geojson`).
  Las capas por ciudad de DATA-001 y DATA-003 usan `{capa}_{ciudad}.geojson`
  (`inundacion_guayaquil`, `acumulacion_guayaquil`, `deslave_guayaquil`); su fecha va en `actualizado_en`.
  Los identificadores de ciudad y tipo están en
  [`docs/convenciones.md`](../docs/convenciones.md).
- Propiedades mínimas por *feature*: `ciudad`, `tipo`, `nivel`, `fuente`,
  `actualizado_en` (ISO-8601 UTC). Mismas unidades que la API.
- Los **ráster (`.tif`, `.tiff`) y los `.zip` no se versionan** (los ignora
  `.gitignore`): deja el enlace de descarga en el notebook que los genera.

## Cargar a PostGIS
```bash
pip install -r scripts/requirements.txt
export DATABASE_URL="postgresql://riesgo_app:<POSTGIS_PASSWORD>@localhost:5432/riesgo"
python scripts/cargar_postgis.py --reemplazar
```
Detalles, PowerShell y verificación en [`scripts/README.md`](../scripts/README.md).
