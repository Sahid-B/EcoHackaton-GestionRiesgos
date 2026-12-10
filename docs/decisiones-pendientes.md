# Decisiones que necesitan revisión del equipo

Los issues #1 y #2 no fijaban todo lo necesario para que cada servicio se
implemente por separado. Para no bloquear a nadie, **adopté una propuesta
razonable en cada caso y la dejé documentada aquí**. Todas están ya aplicadas
en `openapi.yaml`, `ia.proto`, `eventos.md` y `convenciones.md`.

## Cómo se cierra una decisión

**Ninguna de estas decisiones queda firme por falta de respuesta.** No hay
aprobación por silencio ni plazo tras el cual se dé por aceptada.

Cada fila sigue abierta hasta que la persona de la columna «A quién afecta»
diga explícitamente que le sirve, en el issue correspondiente o en el PR de
ARC-001/002. Lo que está escrito en `openapi.yaml`, `ia.proto`, `eventos.md` y
`convenciones.md` es **una propuesta ya implementada para no bloquear a
nadie**, no un acuerdo cerrado: sirve para empezar a programar hoy y se cambia
si alguien lo pide.

Si una decisión te parece mal, basta con decirlo; no hace falta proponer la
alternativa completa ni justificarla por escrito.

Leyenda de impacto: 🔴 cambiar esto después obliga a tocar código de varios
servicios · 🟡 afecta a un servicio · 🟢 cosmético.

| # | Decisión adoptada | Alternativa | Impacto | A quién afecta |
|---|---|---|---|---|
| D1 | **Idioma de los campos: español en `snake_case` sin tildes** (`punto_seguro`, `lluvia_mm_24h`) | Inglés (`safe_point`), que es más habitual en APIs | 🔴 | Todos |
| D2 | **Coordenadas como `{lat, lon}` en JSON** y `[lon, lat]` solo en GeoJSON | Usar GeoJSON en todas partes | 🔴 | Esteban, Andy, Sahid |
| D3 | **Un solo exchange `alertabarrio.eventos` (tipo `topic`)**, routing key `{destinatario}.{evento}` | Un exchange `fanout` por evento | 🔴 | Esteban, Sahid, Andy |
| D4 | **Sobre común obligatorio** (`evento_id`, `tipo`, `version`, `ocurrido_en`, `origen`, `datos`) | JSON plano sin sobre, más corto de escribir | 🔴 | Esteban, Sahid, Andy |
| D5 | **Conservar los prefijos públicos de #4 y las rutas internas de cada servicio**, con filtros por ruta documentados en `api.md` §1 | Una única regla `StripPrefix=1` obligaría a cambiar los prefijos públicos pedidos en #4 | 🔴 | Jhonny, Esteban, Andy |
| D6 | **Confianza como fracción `0.0–1.0`** en REST, gRPC y eventos | Porcentaje `0–100` | 🟡 | Sahid, Jhonny |
| D7 | **Reportes envía bytes crudos de imagen a IA por gRPC**, no base64 | base64 (más fácil de depurar, ~33 % más tráfico) | 🟡 | Sahid, Jhonny |
| D8 | **Si la IA falla, el reporte se guarda `pendiente` y la respuesta sigue siendo `201`** | Devolver `503` y pedir al ciudadano que reintente | 🟡 | Jhonny, Andy |
| D8b | **La confirmación automática exige cuatro condiciones**: gRPC `OK`, `supera_umbral`, clase distinta de `otro` y de «no especificada», y al menos una detección. Nada más confirma un peligro ni publica `reporte_confirmado` | Confirmar solo con `supera_umbral`, aceptando `otro` y cero detecciones | 🔴 | Jhonny, Sahid, Esteban, Andy |
| D8c | **El Gateway borra `X-Usuario-Id` y `X-Usuario-Rol` de toda petición entrante** antes de inyectar las suyas | Dejarlas pasar y que cada servicio valide el JWT por su cuenta | 🔴 | Jhonny, Esteban, Sahid, Andy |
| D8d | **`JWT_SECRETO` es Base64 y los dos extremos lo decodifican** antes de firmar o verificar; solo `HS256` | Tratar el secreto como texto UTF-8 crudo | 🔴 | Esteban, Jhonny |
| D9 | **`riesgo_alto` solo se publica cuando el nivel SUBE** a `naranja` o `rojo` | Publicar en cada recálculo | 🟡 | Esteban, Andy |
| D10 | **`marea_m: null` en `santo-domingo` y `babahoyo`** (sin costa) | Enviar `0` | 🟡 | Sahid, Esteban |
| D11 | **Sin *refresh token*; JWT de 120 min y a iniciar sesión de nuevo** | Añadir refresh | 🟡 | Esteban, Andy |
| D12 | **`rol` es un claim único (`string`)**, no una lista | Lista `roles[]`, más extensible | 🟡 | Esteban, Jhonny |
| D13 | **Errores en `application/problem+json`** (RFC 9457) con sus nombres estándar `type`, `title`, `status`, `detail`, `instance`, más las extensiones `codigo`, `ocurrido_en` y `errores` | Un JSON propio en español `{codigo, mensaje, detalle}`, que es lo que tenía la primera versión de este contrato | 🟡 | Todos |
| D14 | **Consulta de riesgo pública, sin token** | Exigir token también ahí | 🟡 | Esteban, Andy |
| D15 | **Las colas tienen DLQ y TTL de 1 h** | Sin DLQ, para ir más rápido | 🟡 | Esteban, Andy, Sahid |
| D16 | **Idempotencia por `evento_id` guardada en Redis con TTL 24 h** | Confiar en que no haya reentregas | 🟡 | Esteban, Andy |

## D17 — Recorridos orientativos con grafo peatonal OSMnx

Propuesta implementada en FRONT-005, pendiente de revisión del equipo. Afecta a
Andy, Esteban, Sahid y Jhonny.

Se elige un grafo GraphML por ciudad, descargado previamente con OSMnx, y un
módulo Python interno con NetworkX, Shapely y PyProj. Riesgo conserva el endpoint
público y reutiliza `PuntoSeguroMasCercanoAsync` con sus 15 km. PostGIS ya tiene
zonas y puntos; no tiene pgRouting ni una red topológica cargada. Añadir esa
extensión requeriría una migración y trabajo de operación. Python evita llevar
el manejo de GraphML geoespacial a C# y no consulta Overpass en cada petición.

`scripts/descargar_red_vial.py` descarga `network_type=walk`, conserva componentes
desconectados y guarda WGS84 y fecha en `data/procesados/red_<ciudad>.graphml`.
Se carga la instantánea local con NetworkX y se convierten explícitamente las
coordenadas y geometrías WKT. Los grafos pesados quedan fuera de Git. Referencias:
[descarga y guardado de OSMnx](https://osmnx.readthedocs.io/en/stable/user-reference.html),
[lector GraphML de NetworkX](https://networkx.org/documentation/stable/reference/readwrite/generated/networkx.readwrite.graphml.read_graphml.html).

Se excluyen aristas que toquen o crucen polígonos `nivel='rojo'` (nivel 3 en el
requerimiento) o círculos de 30 m alrededor de vías bloqueadas confirmadas de
los últimos siete días. Las geometrías se proyectan al huso UTM del origen
antes de medir. Se conservan curvas y aristas paralelas; no se unen saltos con
rectas inventadas. Dijkstra minimiza metros restantes. `tramos_evitados` cuenta
aristas excluidas en toda la red, incluidas direcciones duplicadas; no promete
un número de peligros evitados durante el trayecto.

El origen y el destino se conectan al nodo más cercano solo si está a 100 m o
menos y el acceso recto no cruza obstáculos. Estos accesos siguen sin verificar,
se cuantifican en la respuesta y pueden cruzar una barrera no registrada. No se
valida el estado del albergue, accesibilidad, iluminación, pendientes, escaleras,
agua en tiempo real ni incidentes no reportados. 4,5 km/h es una estimación.

Si falta el grafo, no hay conexión o los reportes están truncados, se responde
422. No se ignora una fuente caída. La PWA vuelve a la línea punteada y al enlace
externo, que no incorpora nuestros obstáculos. Recalcula al abrir y cada minuto;
no conserva un recorrido calculado como vigente sin conexión. No se descarga
ningún grafo automáticamente al arrancar Docker. El operador debe descargarlo,
revisarlo y actualizarlo antes de habilitar cálculos para una ciudad.

Alternativa futura: pgRouting con red importada, índices y fuentes de cierres
oficiales. La revisión operativa y de datos sigue pendiente; esta implementación
no equivale a una ruta segura o verificada.

## Contrato mínimo frente a propuestas opcionales

Esto es lo más importante de este documento: **escribir algo en el contrato no
crea una obligación.**

### Contrato mínimo — obligatorio

Lo pide un issue y otro servicio o el frontend depende de él. En
`openapi.yaml` lleva `x-alcance: minimo`.

| Operación | Issue | Dueño |
|---|---|---|
| `POST /api/usuarios/auth/registro`, `POST /api/usuarios/auth/login` | #11 | Esteban |
| `GET /api/riesgo?lat=&lon=` | #8 | Esteban |
| `GET /api/riesgo/capas/{ciudad}/{tipo}` | #9 | Esteban |
| `POST /api/reportes`, `GET /api/reportes` | #5 | Jhonny |
| `GET /api/reportes/{id}/foto` | #5 (lo exige `foto_url` del listado) | Jhonny |
| `POST /api/alertas/suscripciones` | #21 | Andy |
| `GET /salud` en cada servicio | #3 | Cada responsable |
| `rpc Clasificar` | #15 | Sahid |

### Opcionales — propuestas mías, NO obligaciones nuevas

Las añadí yo al redactar ARC-002. **Ningún issue las pide.** Nadie tiene que
implementarlas por el hecho de que estén escritas, y **no hace falta avisar ni
justificar** la decisión de no hacerlas: basta con no hacerlas. En
`openapi.yaml` llevan `x-alcance: opcional`.

| Operación | Para qué la propuse | Dueño si se hace | Si no se implementa |
|---|---|---|---|
| `POST /api/riesgo/simulacion` | El deslizador de FRONT-003 (#19) no tiene backend | Esteban | Queda como demo visual en el frontend |
| `GET /api/usuarios/auth/yo` | Que la PWA sepa el rol | Esteban | La PWA lee el `rol` del propio JWT |
| `GET /api/reportes/{id}` | Conveniencia para la PWA | Jhonny (**la asumo yo**) | Se usa el listado, que ya trae el reporte completo |
| `PATCH /api/reportes/{id}/estado` | Dar salida a los reportes `pendiente` y justificar el rol `autoridad` | Jhonny (**la asumo yo**) | Los reportes `pendiente` se quedan así |
| `GET /api/alertas/suscripciones/yo` | Mostrar el estado de suscripción | Andy | La PWA no lo muestra |
| `DELETE /api/alertas/suscripciones/{id}` | Baja desde la PWA | Andy | La baja se hace desde el bot de Telegram |
| `rpc ClasificarLote` | Probar un lote en QA-001 | Sahid | Se llama a `Clasificar` una vez por foto |
| `rpc Salud` (gRPC) | Comprobar que el modelo está cargado | Sahid | Se usa el `GET /salud` HTTP de `ia-python` |

Si alguien **sí** implementa una opcional, conviene decirlo, para que el
frontend pueda usarla. Lo contrario no necesita aviso.

Si el equipo prefiere recortar alcance, estas operaciones se borran de
`openapi.yaml` y de `ia.proto` sin romper nada: ningún flujo del contrato
mínimo depende de ellas.

## Decisiones que **no** me corresponden y hay que cerrar

| Tema | Pregunta abierta | Quién decide |
|---|---|---|
| Rol `autoridad` | ¿Cómo se otorga? Hoy el registro público solo acepta `ciudadano`. Propongo un *seed* en la migración de BACK-006 con 2–3 cuentas de demo | Esteban (#11) |
| Fuente de marea | Open-Meteo no da marea. INOCAR no tiene API pública documentada. ¿Se raspan sus tablas o se cargan a mano los datos del 8 al 10 de diciembre? Afecta a `fuente` en `lluvia_extrema` | Sahid (#16) |
| Umbrales por ciudad | Están los valores por defecto (80 mm/24 h, 25 mm/1 h, 2.4 m). Las 5 ciudades necesitan valores propios y alguien que los justifique | Sahid (#16) + Esteban (#8) |
| Fórmula del nivel | El contrato dice **qué** se devuelve (`nivel` + `factores`), no **cómo** se calcula. La fórmula y sus pesos son de BACK-003 | Esteban (#8) |
| Clases del modelo YOLO | `clase_foto` tiene 5 valores. Si el dataset disponible no cubre `alcantarilla_tapada`, hay que avisar antes de que el frontend las muestre | Sahid (#15) |
| Almacenamiento de fotos | Propongo un volumen de Docker (`REPORTES_RUTA_FOTOS`) y servirlas por `GET /reportes/{id}/foto`. GridFS en MongoDB sería más correcto pero más lento de implementar | Jhonny (#5), confirmar con Sahid |
| Límite de mensaje gRPC | Las fotos de celular pasan de 4 MB, el máximo por defecto de gRPC. Hay que subirlo en **los dos** extremos o reescalar la imagen en el cliente | Jhonny (#5) + Sahid (#15) |
| `dev-jhonny` está detrás de `main` | `main` tiene 3 commits (CI, CODEOWNERS, cronograma) que no están en `dev-jhonny` ni en `revision-pruebas`. Alguien debe alinear las ramas; no lo hice porque no debía hacer commits | Sahid (líder) |
