# Convenciones de datos (ARC-002)

Reglas obligatorias para **REST, gRPC y eventos RabbitMQ**. Si un servicio
necesita apartarse de algo de aquí, se discute en el issue antes de
implementarlo. Un cambio aquí obliga a actualizar `api.md`, `openapi.yaml`,
`proto/ia.proto` y `eventos.md` en el mismo PR.

## 1. Coordenadas

- Sistema de referencia único: **WGS84, EPSG:4326**. Nunca se envían metros ni UTM.
- En **JSON de la API y de los eventos** la coordenada es un objeto explícito,
  para que nadie dude del orden:
  ```json
  { "lat": -2.170998, "lon": -79.922359 }
  ```
  `lat` ∈ [-90, 90], `lon` ∈ [-180, 180], en **grados decimales**, tipo `number`.
- En **GeoJSON** (solo `GET /capas/...` y los archivos de `data/procesados/`) se
  respeta la especificación: `[lon, lat]`, es decir **longitud primero**.
  Es la única excepción y está así porque GeoJSON lo exige.
- Precisión: **6 decimales** (~0,11 m). Más decimales se truncan, no se rechazan.
- Rango válido del proyecto (Ecuador continental): `lat` entre `-5.2` y `1.5`,
  `lon` entre `-81.2` y `-75.0`. Fuera de ese rango la API responde `422`
  con `codigo: "fuera_de_cobertura"`.

## 2. Unidades

| Magnitud | Unidad | Campo tipo | Ejemplo |
|---|---|---|---|
| Lluvia acumulada | milímetros (mm) | `number` | `lluvia_mm_24h: 96.4` |
| Intensidad de lluvia | mm por hora (mm/h) | `number` | `lluvia_mm_1h: 31.2` |
| Altura de marea | metros sobre el nivel medio del mar (m) | `number` | `marea_m: 2.63` |
| Velocidad de hundimiento | milímetros por año (mm/año), **negativo = se hunde** | `number` | `velocidad_mm_ano: -18.5` |
| Distancia | metros (m), entero | `integer` | `distancia_m: 480` |
| Área | metros cuadrados (m²) | `number` | `area_m2: 15200` |
| Confianza / probabilidad | fracción `0.0`–`1.0` (**no** porcentaje) | `number` | `confianza: 0.87` |
| Tamaño de archivo | bytes | `integer` | `tamano_bytes: 2458112` |

Nunca se usa `null` para «cero»: `0` es un valor y `null` significa «no se midió».

## 3. Fechas y horas

- Formato **ISO-8601 en UTC con sufijo `Z`** y milisegundos:
  `2026-12-08T14:35:02.418Z`.
- Todo instante se guarda y se transmite en **UTC**. La conversión a
  `America/Guayaquil` (UTC−5) es responsabilidad del frontend y del bot de Telegram.
- Nombres de campo: `creado_en`, `actualizado_en`, `ocurrido_en`,
  `medido_en`, `expira_en`. Siempre en pasado y acabados en `_en`.
- Solo fecha (sin hora), p. ej. en nombres de archivo: `YYYY-MM-DD` o `YYYYMMDD`.

## 4. Identificadores

| Entidad | Tipo | Formato | Ejemplo |
|---|---|---|---|
| Reporte | `string` | UUID v4 | `7c9e6679-7425-40de-944b-e07fc1f90ae7` |
| Usuario | `string` | UUID v4 | `3f1a2b4c-5d6e-4f70-8a91-b2c3d4e5f607` |
| Zona de riesgo | `string` | UUID v4 | `b1e4d2a0-9f3c-4a7e-8d51-6c0f9a2b3d41` |
| Punto seguro | `string` | UUID v4 | `d4c3b2a1-8e7f-4d6c-9b5a-1f2e3d4c5b6a` |
| Evento | `string` | UUID v4, en `evento_id` | `0f8fad5b-d9cb-469f-a165-70867728950e` |
| Suscripción a alertas | `string` | UUID v4 | `a3bb189e-8bf9-4888-9912-ace4e6543002` |
| Chat de Telegram | `string` | número que da Telegram, **como texto** (supera 2^53) | `"123456789"` |
| Ciudad | `string` | *slug* de la tabla de abajo | `santo-domingo` |

Los UUID se escriben en **minúsculas con guiones**. Los IDs los genera siempre
el servicio dueño del dato, nunca el cliente.

## 5. Ciudades (enum cerrado)

| `ciudad` (slug) | Nombre | Provincia | Riesgo principal |
|---|---|---|---|
| `guayaquil` | Guayaquil | Guayas | Inundación por lluvia + aguaje, deslaves |
| `santo-domingo` | Santo Domingo | Santo Domingo de los Tsáchilas | Socavones |
| `esmeraldas` | Esmeraldas | Esmeraldas | Desborde de río, deslaves |
| `san-vicente` | San Vicente | Manabí | Desborde de ríos y esteros |
| `babahoyo` | Babahoyo | Los Ríos | Inundación por desborde |

Solo `guayaquil`, `esmeraldas` y `san-vicente` tienen costa: **`marea_m` es
`null` para `santo-domingo` y `babahoyo`**.

## 6. Enumeraciones compartidas

```
nivel          : verde | amarillo | naranja | rojo
tipo_riesgo    : inundacion | socavon | deslave
clase_foto     : grieta | hundimiento | alcantarilla_tapada | agua_estancada | otro
rol            : ciudadano | autoridad
estado_reporte : pendiente | confirmado | descartado
```

Significado del `nivel`:

| `nivel` | Significado | Acción esperada |
|---|---|---|
| `verde` | Sin riesgo detectado | Informar |
| `amarillo` | Riesgo bajo, vigilar | Informar |
| `naranja` | Riesgo alto probable | Alerta en la PWA |
| `rojo` | Peligro inminente | Alerta en la PWA **y** Telegram |

Todos los valores van **en minúsculas, sin tildes y con `_`** como separador
(por eso `alcantarilla_tapada` y `socavon`, no `Socavón`). Las enumeraciones son
cerradas: un valor desconocido se rechaza con `422`, salvo `clase_foto`, que
usa `otro` como salida segura.

## 7. Campos obligatorios

Reglas que aplican a cualquier mensaje del sistema:

- `evento_id`, `tipo`, `version`, `ocurrido_en`, `origen` y `datos` son
  obligatorios en **todos** los eventos (ver [`eventos.md`](eventos.md)).
- `ciudad`, `lat` y `lon` son obligatorios en todo mensaje que se refiera a un
  lugar. Si solo se conoce la zona, se envía el centroide de la zona.
- Un campo opcional que no se conoce se envía como `null` **o** se omite; las
  dos formas son equivalentes y todo consumidor debe tolerar ambas.
- Nunca se envía una cadena vacía `""` en lugar de `null`.

## 8. Estilo de nombres

- JSON y `.proto`: **`snake_case` en español sin tildes** (`punto_seguro`,
  `lluvia_mm_24h`). Es el idioma del equipo y de los issues.
- Rutas REST en plural y minúsculas (`/reportes`, `/suscripciones`);
  parámetros de ruta en `{llaves}`.
- `.proto`: mensajes y servicios en `PascalCase`, campos en `snake_case`,
  valores de `enum` en `MAYUSCULA_CON_GUION_BAJO` y prefijados con el nombre
  del enum, como pide la guía de estilo de Protobuf.

## 9. Errores

Todas las respuestas de error de la API usan el mismo cuerpo
(`application/problem+json`, RFC 9457). Ver la sección *Errores* de
[`api.md`](api.md).

## 10. Versionado

- REST: prefijo de ruta `/api` en el Gateway; la versión del contrato está en
  `info.version` de `openapi.yaml` (SemVer).
- gRPC: en el nombre del paquete (`ia.v1`).
- Eventos: campo `version` (entero) dentro del mensaje. Un consumidor que
  recibe una `version` mayor a la que conoce debe registrar un aviso y
  procesar los campos que entienda, no fallar.
