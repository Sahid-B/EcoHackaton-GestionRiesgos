# Eventos RabbitMQ (ARC-002)

Contrato de la mensajería asíncrona. Afecta a `monitoreo-python` (MON-001 #16),
`riesgo-net` (BACK-005 #10), `reportes-spring` (BACK-002 #5) y `alertas-node`
(ALERT-001 #21).

Tipos, unidades, fechas e identificadores: [`convenciones.md`](convenciones.md).

## 1. Topología

Un **único exchange** para todo el proyecto:

| | |
|---|---|
| **Nombre** | `alertabarrio.eventos` (variable `RABBITMQ_EXCHANGE`) |
| **Tipo** | `topic` |
| **Durable** | `true` |
| **Auto-delete** | `false` |

Un exchange `topic` permite añadir consumidores sin tocar a los productores.
Cada consumidor declara **su propia cola** y la enlaza con la routing key que
le interesa. Nadie comparte cola con nadie.

```mermaid
flowchart LR
    MON["monitoreo-python"] -->|"riesgo.lluvia_extrema"| EX{{"alertabarrio.eventos<br/>(topic)"}}
    REP["reportes-spring"] -->|"riesgo.reporte_confirmado"| EX
    RIE2["riesgo-net"] -->|"alertas.riesgo_alto"| EX

    EX -->|"riesgo.lluvia_extrema"| Q1["riesgo.lluvia_extrema"]
    EX -->|"riesgo.reporte_confirmado"| Q2["riesgo.reporte_confirmado"]
    EX -->|"alertas.riesgo_alto"| Q3["alertas.riesgo_alto"]

    Q1 --> RIE["riesgo-net"]
    Q2 --> RIE
    Q3 --> ALE["alertas-node"]
```

### Routing keys y colas

| Evento | Routing key | Publica | Cola del consumidor | Consume |
|---|---|---|---|---|
| `lluvia_extrema` | `riesgo.lluvia_extrema` | `monitoreo-python` | `riesgo.lluvia_extrema` | `riesgo-net` |
| `reporte_confirmado` | `riesgo.reporte_confirmado` | `reportes-spring` | `riesgo.reporte_confirmado` | `riesgo-net` |
| `riesgo_alto` | `alertas.riesgo_alto` | `riesgo-net` | `alertas.riesgo_alto` | `alertas-node` |

La routing key se forma como **`{destinatario}.{nombre_del_evento}`**: el
primer segmento indica quién es el consumidor previsto. Si mañana el frontend
también quiere `riesgo_alto`, crea su propia cola enlazada a
`alertas.riesgo_alto` o se añade un binding con el patrón `*.riesgo_alto`;
el productor no cambia.

### Configuración obligatoria de cada cola

| Opción | Valor | Por qué |
|---|---|---|
| `durable` | `true` | Los eventos sobreviven a un reinicio de RabbitMQ |
| `auto_delete` | `false` | La cola existe aunque el consumidor esté caído |
| `x-dead-letter-exchange` | `alertabarrio.eventos.dlx` | Lo que falla no se pierde ni bloquea la cola |
| `x-dead-letter-routing-key` | `dlq.{nombre_de_la_cola}` | Permite ver qué evento falló |
| `x-message-ttl` | `3600000` (1 h) | Una alerta de hace horas ya no sirve |
| `prefetch` (QoS) | `10` | Evita que un consumidor acapare la cola |

Además se declara el exchange `alertabarrio.eventos.dlx` (tipo `topic`,
durable) y una cola `dlq.todos` enlazada a `dlq.#` para inspeccionar fallos
desde el panel de RabbitMQ (http://localhost:15672).

### Propiedades AMQP del mensaje

| Propiedad | Valor |
|---|---|
| `content_type` | `application/json` |
| `content_encoding` | `utf-8` |
| `delivery_mode` | `2` (persistente) |
| `message_id` | el mismo UUID que `evento_id` |
| `timestamp` | epoch en segundos de `ocurrido_en` |
| `type` | nombre del evento (`lluvia_extrema`, …) |
| `app_id` | nombre del servicio productor (`monitoreo-python`, …) |

## 2. Sobre común

**Todo** mensaje del sistema usa el mismo sobre. Los campos propios de cada
evento van dentro de `datos`; nunca en la raíz.

```json
{
  "evento_id": "0f8fad5b-d9cb-469f-a165-70867728950e",
  "tipo": "lluvia_extrema",
  "version": 1,
  "ocurrido_en": "2026-12-08T14:35:02.418Z",
  "origen": "monitoreo-python",
  "datos": {}
}
```

| Campo | Tipo | Obligatorio | Descripción |
|---|---|---|---|
| `evento_id` | `string` (UUID v4) | ✅ | Identificador único del mensaje. Sirve para **idempotencia**. |
| `tipo` | `string` | ✅ | `lluvia_extrema` \| `reporte_confirmado` \| `riesgo_alto` |
| `version` | `integer` | ✅ | Versión del contrato de ese evento. Hoy `1` en los tres. |
| `ocurrido_en` | `string` (ISO-8601 UTC, ms, sufijo `Z`) | ✅ | Cuándo ocurrió el hecho, **no** cuándo se publicó. |
| `origen` | `string` | ✅ | Servicio productor: `monitoreo-python`, `reportes-spring`, `riesgo-net`. |
| `correlacion_id` | `string` (UUID v4) | ❌ | Encadena eventos: `riesgo_alto` copia aquí el `evento_id` que lo disparó. |
| `datos` | `object` | ✅ | Carga útil del evento. Nunca `null`; como mínimo `{}`. |

### Reglas para todos los consumidores

1. **Idempotencia obligatoria.** RabbitMQ garantiza *al menos una* entrega: un
   mismo `evento_id` puede llegar dos veces. Guarda los `evento_id` procesados
   (en Redis, con TTL de 24 h) y descarta los repetidos.
2. **Tolerancia a campos nuevos.** Un campo desconocido se ignora, no se
   rechaza el mensaje.
3. **`version` mayor a la conocida:** registra un aviso y procesa los campos
   que entiendas. No falles.
4. **`ack` manual**, después de procesar. Si falla el procesamiento,
   `nack` con `requeue=false` para que el mensaje vaya a la DLQ (si se
   reencola, la cola entra en bucle infinito).
5. Un campo opcional puede llegar como `null` o estar ausente: ambas formas
   significan lo mismo.

## 3. `lluvia_extrema`

| | |
|---|---|
| **Produce** | `monitoreo-python` (MON-001 #16) |
| **Consume** | `riesgo-net` en la cola `riesgo.lluvia_extrema` (BACK-005 #10) |
| **Routing key** | `riesgo.lluvia_extrema` |
| **Cuándo** | En la revisión horaria, cuando `lluvia_mm_24h ≥ UMBRAL_LLUVIA_MM_24H` **o** `lluvia_mm_1h ≥ UMBRAL_LLUVIA_MM_1H` **o** `marea_m ≥ UMBRAL_MAREA_M` |
| **Frecuencia** | Como máximo 1 por ciudad por hora (5/h en total) |
| **Efecto** | `riesgo-net` recalcula las zonas de esa ciudad y, si alguna sube a `naranja` o `rojo`, publica `riesgo_alto` |

### Campos de `datos`

| Campo | Tipo | Obligatorio | Unidad / notas |
|---|---|---|---|
| `ciudad` | `string` | ✅ | Slug cerrado (ver convenciones) |
| `medido_en` | `string` date-time | ✅ | Instante de la medición (puede ser anterior a `ocurrido_en`) |
| `lluvia_mm_1h` | `number` | ✅ | mm en la última hora |
| `lluvia_mm_24h` | `number` | ✅ | mm acumulados en 24 h |
| `lluvia_pronostico_mm_24h` | `number` | ❌ | mm pronosticados para las próximas 24 h |
| `marea_m` | `number` \| `null` | ✅ | m sobre el nivel medio. **`null` en `santo-domingo` y `babahoyo`** (sin costa) |
| `marea_alta_en` | `string` date-time \| `null` | ❌ | Próxima pleamar. `null` sin costa |
| `umbral_superado` | `string` | ✅ | `lluvia_1h` \| `lluvia_24h` \| `marea` \| `combinado` |
| `umbrales` | `object` | ✅ | Valores vigentes al evaluar: `lluvia_mm_1h`, `lluvia_mm_24h`, `marea_m` |
| `fuente` | `string` | ✅ | `open-meteo` \| `inocar` \| `combinado` |
| `centroide` | `object` | ❌ | `{lat, lon}` del centro de la ciudad, para consumidores sin catálogo propio |

### Ejemplo (fichero: [`ejemplos/eventos/lluvia_extrema.json`](ejemplos/eventos/lluvia_extrema.json))

```json
{
  "evento_id": "0f8fad5b-d9cb-469f-a165-70867728950e",
  "tipo": "lluvia_extrema",
  "version": 1,
  "ocurrido_en": "2026-12-08T14:35:02.418Z",
  "origen": "monitoreo-python",
  "datos": {
    "ciudad": "guayaquil",
    "medido_en": "2026-12-08T14:00:00.000Z",
    "lluvia_mm_1h": 31.2,
    "lluvia_mm_24h": 96.4,
    "lluvia_pronostico_mm_24h": 120.0,
    "marea_m": 2.63,
    "marea_alta_en": "2026-12-08T19:42:00.000Z",
    "umbral_superado": "combinado",
    "umbrales": {
      "lluvia_mm_1h": 25,
      "lluvia_mm_24h": 80,
      "marea_m": 2.4
    },
    "fuente": "combinado",
    "centroide": { "lat": -2.170998, "lon": -79.922359 }
  }
}
```

Ciudad sin costa — [`ejemplos/eventos/lluvia_extrema_sin_costa.json`](ejemplos/eventos/lluvia_extrema_sin_costa.json):
`marea_m` y `marea_alta_en` van en `null` y `umbral_superado` nunca vale `marea`.

## 4. `reporte_confirmado`

| | |
|---|---|
| **Produce** | `reportes-spring` (BACK-002 #5) |
| **Consume** | `riesgo-net` en la cola `riesgo.reporte_confirmado` (BACK-005 #10) |
| **Routing key** | `riesgo.reporte_confirmado` |
| **Cuándo** | Solo cuando un reporte pasa a `estado: "confirmado"`. Ver las condiciones exactas abajo. |
| **Efecto** | `riesgo-net` suma el reporte a `reportes_confirmados_24h` de la zona y recalcula su nivel |

### Cuándo se publica, exactamente

Este evento eleva el nivel de riesgo de una zona y puede acabar en un mensaje
de Telegram a todo un barrio. Por eso las condiciones son estrictas y
**cerradas**: solo hay dos formas de que se publique.

**A) Confirmación automática por la IA** (`confirmado_por: "ia"`) — requiere
las **cuatro** condiciones:

1. La llamada gRPC a `ia-python` terminó con estado `OK`.
2. `supera_umbral == true`, es decir `confianza >= IA_CONFIANZA_MINIMA`.
3. La clase **no** es `otro` (`CLASE_OTRO`) **ni** no especificada
   (`CLASE_NO_ESPECIFICADA`).
4. `detecciones` **no está vacío**.

**B) Confirmación manual por una autoridad** (`confirmado_por: "autoridad"`),
vía `PATCH /reportes/{id}/estado`, que es un endpoint **opcional**: si no se
implementa, esta vía simplemente no existe.

**No se publica nada en ningún otro caso.** Un reporte `pendiente` no genera
evento:

| Situación | ¿Evento? |
|---|---|
| IA caída, timeout o cualquier error gRPC | **no** |
| `supera_umbral == false` (confianza insuficiente) | **no** |
| clase `otro`, con cualquier confianza | **no** |
| clase no especificada | **no** |
| `detecciones` vacío | **no** |

El consumidor (`riesgo-net`) puede dar por hecho que **todo mensaje que recibe
en esta cola corresponde a un peligro confirmado**, y que
`clasificacion.clase` nunca vale `otro`. No tiene que volver a filtrar por
umbral ni por clase.

Si un reporte queda `pendiente` y más tarde una autoridad lo confirma, se
publica entonces, con un `evento_id` nuevo y `confirmado_por: "autoridad"`.

### Campos de `datos`

| Campo | Tipo | Obligatorio | Unidad / notas |
|---|---|---|---|
| `reporte_id` | `string` UUID v4 | ✅ | El mismo que devuelve `POST /reportes` |
| `usuario_id` | `string` UUID v4 \| `null` | ❌ | `null` si el reporte fue anónimo |
| `ciudad` | `string` | ✅ | Slug cerrado |
| `tipo_riesgo` | `string` | ✅ | `inundacion` \| `socavon` \| `deslave` (lo declarado por el ciudadano) |
| `lat` | `number` | ✅ | Grados decimales WGS84 |
| `lon` | `number` | ✅ | Grados decimales WGS84 |
| `clasificacion` | `object` \| `null` | ✅ | `null` **solo** con `confirmado_por: "autoridad"`. Con `confirmado_por: "ia"` siempre es un objeto. |
| `clasificacion.clase` | `string` | ✅ (si hay objeto) | `grieta` \| `hundimiento` \| `alcantarilla_tapada` \| `agua_estancada`. **Nunca `otro`**: si la IA devolvió `otro`, no hay evento. |
| `clasificacion.confianza` | `number` | ✅ (si hay objeto) | Fracción 0.0–1.0, **no** porcentaje |
| `clasificacion.modelo` | `string` | ✅ (si hay objeto) | Ej. `yolo-alertabarrio-v1` |
| `clasificacion.clasificado_en` | `string` date-time | ✅ (si hay objeto) | UTC |
| `confirmado_por` | `string` | ✅ | `ia` \| `autoridad` |
| `descripcion` | `string` \| `null` | ❌ | Texto del ciudadano, máx. 500 caracteres |
| `foto_url` | `string` | ❌ | Ruta relativa en el Gateway |
| `creado_en` | `string` date-time | ✅ | Cuándo se envió el reporte |

### Ejemplo ([`ejemplos/eventos/reporte_confirmado.json`](ejemplos/eventos/reporte_confirmado.json))

```json
{
  "evento_id": "1b4e28ba-2fa1-4d3b-a2e1-3f5a6b7c8d90",
  "tipo": "reporte_confirmado",
  "version": 1,
  "ocurrido_en": "2026-12-08T14:35:02.418Z",
  "origen": "reportes-spring",
  "datos": {
    "reporte_id": "7c9e6679-7425-40de-944b-e07fc1f90ae7",
    "usuario_id": "3f1a2b4c-5d6e-4f70-8a91-b2c3d4e5f607",
    "ciudad": "santo-domingo",
    "tipo_riesgo": "socavon",
    "lat": -0.253040,
    "lon": -79.175290,
    "clasificacion": {
      "clase": "hundimiento",
      "confianza": 0.87,
      "modelo": "yolo-alertabarrio-v1",
      "clasificado_en": "2026-12-08T14:35:02.418Z"
    },
    "confirmado_por": "ia",
    "descripcion": "Se abrió un hueco junto a la alcantarilla.",
    "foto_url": "/api/reportes/7c9e6679-7425-40de-944b-e07fc1f90ae7/foto",
    "creado_en": "2026-12-08T14:35:01.902Z"
  }
}
```

## 5. `riesgo_alto`

| | |
|---|---|
| **Produce** | `riesgo-net` (BACK-005 #10) |
| **Consume** | `alertas-node` en la cola `alertas.riesgo_alto` (ALERT-001 #21) |
| **Routing key** | `alertas.riesgo_alto` |
| **Cuándo** | Cuando una zona **sube** a `naranja` o `rojo` tras recalcular. Un nivel que no cambia no genera evento (evita inundar a los suscriptores). |
| **Efecto** | `alertas-node` busca en Redis los suscriptores dentro de `radio_m` del centroide cuyo `nivel_minimo` sea igual o inferior al nivel del evento, y les envía el mensaje de Telegram |

### Campos de `datos`

| Campo | Tipo | Obligatorio | Unidad / notas |
|---|---|---|---|
| `zona_id` | `string` UUID v4 | ✅ | Zona afectada |
| `zona_nombre` | `string` | ✅ | Nombre legible, va en el mensaje de Telegram |
| `ciudad` | `string` | ✅ | Slug cerrado |
| `nivel` | `string` | ✅ | `naranja` \| `rojo`. **Nunca** `verde` ni `amarillo` en este evento |
| `nivel_anterior` | `string` | ✅ | Nivel previo: permite a `alertas-node` detectar el escalamiento |
| `tipo_riesgo` | `string` | ✅ | `inundacion` \| `socavon` \| `deslave` |
| `mensaje` | `string` | ✅ | Texto para el ciudadano, listo para enviar. Español, sin tecnicismos |
| `centroide` | `object` | ✅ | `{lat, lon}` del centro de la zona |
| `punto_seguro` | `object` \| `null` | ✅ | `null` si la zona no tiene punto seguro cargado |
| `punto_seguro.punto_seguro_id` | `string` UUID v4 | ✅ (si hay objeto) | |
| `punto_seguro.nombre` | `string` | ✅ (si hay objeto) | |
| `punto_seguro.tipo` | `string` | ✅ (si hay objeto) | `albergue` \| `loma` \| `escuela` \| `cancha` \| `otro` |
| `punto_seguro.lat` / `.lon` | `number` | ✅ (si hay objeto) | Grados decimales WGS84 |
| `punto_seguro.distancia_m` | `integer` | ✅ (si hay objeto) | Metros desde el centroide |
| `factores` | `object` | ✅ | Por qué subió el nivel. Mismas claves y unidades que `FactoresRiesgo` de `openapi.yaml` |
| `disparado_por` | `string` | ✅ | `lluvia_extrema` \| `reporte_confirmado` \| `recalculo_programado` |
| `expira_en` | `string` date-time | ✅ | Hasta cuándo vale la alerta (por defecto `ocurrido_en` + 6 h). `alertas-node` no envía una alerta ya expirada |
| `personas_estimadas` | `integer` \| `null` | ❌ | Población estimada en la zona, para el panel de autoridades |

### Ejemplo ([`ejemplos/eventos/riesgo_alto.json`](ejemplos/eventos/riesgo_alto.json))

```json
{
  "evento_id": "2c6f3f7a-5b8d-4e1a-9c2b-7d8e9f0a1b2c",
  "tipo": "riesgo_alto",
  "version": 1,
  "ocurrido_en": "2026-12-08T14:36:10.004Z",
  "origen": "riesgo-net",
  "correlacion_id": "0f8fad5b-d9cb-469f-a165-70867728950e",
  "datos": {
    "zona_id": "b1e4d2a0-9f3c-4a7e-8d51-6c0f9a2b3d41",
    "zona_nombre": "Isla Trinitaria — sector 4",
    "ciudad": "guayaquil",
    "nivel": "rojo",
    "nivel_anterior": "amarillo",
    "tipo_riesgo": "inundacion",
    "mensaje": "Tu calle se inunda con lluvia fuerte y marea alta. Evita transitar esta noche y ubica tu punto seguro.",
    "centroide": { "lat": -2.170998, "lon": -79.922359 },
    "punto_seguro": {
      "punto_seguro_id": "d4c3b2a1-8e7f-4d6c-9b5a-1f2e3d4c5b6a",
      "nombre": "Escuela Fiscal 24 de Mayo",
      "tipo": "albergue",
      "lat": -2.166120,
      "lon": -79.918740,
      "distancia_m": 480
    },
    "factores": {
      "lluvia_mm_24h": 96.4,
      "marea_m": 2.63,
      "velocidad_mm_ano": null,
      "reportes_confirmados_24h": 3
    },
    "disparado_por": "lluvia_extrema",
    "expira_en": "2026-12-08T20:36:10.004Z",
    "personas_estimadas": 1800
  }
}
```

Zona sin punto seguro y disparada por un reporte —
[`ejemplos/eventos/riesgo_alto_sin_punto_seguro.json`](ejemplos/eventos/riesgo_alto_sin_punto_seguro.json).

## 6. Cadena completa de un escenario

```
monitoreo-python  publica lluvia_extrema        evento_id = A
   └─ riesgo-net  consume A, recalcula, publica riesgo_alto
                                                 evento_id = B, correlacion_id = A
        └─ alertas-node consume B → Telegram
```

`correlacion_id` encadena los eventos: con un `evento_id` se puede reconstruir
la cadena entera en los logs, que es justo lo que necesita QA-001 (#22).

## 7. Consistencia entre productores y consumidores

Los ejemplos de [`ejemplos/eventos/`](ejemplos/eventos/) son **la fuente de
verdad**: productor y consumidor deben poder serializar y deserializar
exactamente esos ficheros. Antes de cerrar su issue, cada integrante verifica
que:

| Quién | Qué verifica |
|---|---|
| Sahid (MON-001) | Su mensaje publicado es idéntico en forma a `lluvia_extrema.json` y cubre el caso `_sin_costa` |
| Jhonny (BACK-002) | Su mensaje publicado coincide con `reporte_confirmado.json` |
| Esteban (BACK-005) | Deserializa los dos anteriores **y** publica según `riesgo_alto.json` |
| Andy (ALERT-001) | Deserializa `riesgo_alto.json` y el caso `_sin_punto_seguro` sin fallar |

Validar un ejemplo contra el esquema del sobre, desde la raíz del repositorio:

```bash
python tools/validar_ejemplos.py
```

Ningún cambio en estos JSON se hace en solitario: se avisa en el issue y se
actualiza este documento en el mismo PR.


## Aviso preventivo de pronostico (version 1)

`monitoreo-python` publica `pronostico_lluvia` con routing key
`alertas.pronostico_lluvia`, enlazada a `alertas.riesgo_alto`. Mantiene outbox en Redis,
confirmacion AMQP, mismo ID al reintentar y deduplicacion por ciudad y bloque UTC de seis
horas. Se requiere un pronostico completo y vigente (<3 h), mayor o igual al umbral
`UMBRAL_PRONOSTICO_MM_24H` (80 mm por defecto; admite sufijo de ciudad).

Sobre: `evento_id` UUID, `tipo=pronostico_lluvia`, `version=1`, `ocurrido_en` UTC,
`origen=monitoreo-python`. Datos: `ciudad`, `lluvia_pronostico_mm_24h`, `umbral_mm_24h`,
`medido_en`, `expira_en` (emision +3 h), `fuente=open-meteo`, `alcance=ciudad`,
`nivel=naranja` (prioridad de aviso, NO un nivel geoespacial calculado).

El texto dice AVISO PREVENTIVO y no confirma inundaciones ni envia puntos seguros.
Llega a suscriptores activos de la misma ciudad con nivel minimo hasta naranja;
quienes eligieron solo rojo no reciben pronosticos. El radio personal se aplica a
alertas geoespaciales; el pronostico es por ciudad. Respeta bajas, vencimiento y
control de duplicados por destinatario del consumidor existente. No pasa por Riesgo
ni modifica los eventos de lluvia medida o peligro confirmado.
