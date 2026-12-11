# Revisión de las referencias y funciones de AlertaBarrio

Revisión del código local y de las referencias públicas compartidas por el equipo.
«Integrado» indica que existe la integración; no acredita precisión científica ni
datos suficientes en una ciudad.

| Referencia | Estado encontrado y decisión |
|---|---|
| [Cesium](https://github.com/CesiumGS/cesium), [Resium](https://github.com/reearth/resium) | Integrados: mapa, ciudades, terreno/edificios con ion y capas GeoJSON. Se añadieron puntos ciudadanos, filtros por categoría, selección del terreno, detalle y lista accesible. |
| [vite-plugin-pwa](https://github.com/vite-pwa/vite-plugin-pwa) | Instalación y caché implementadas. Se aplicó el segundo logo aprobado a encabezado, tarjeta lateral, favicon e iconos de instalación. |
| [GeoLibre](https://github.com/opengeos/GeoLibre) | Referencia de laboratorio GIS; no es una dependencia de la aplicación. No se añadió un segundo visor: Cesium ya cubre el mapa del producto. |
| [geemap](https://github.com/opengeos/geemap) | Notebook de inundaciones presente; el enlace público no se pudo recuperar durante esta revisión. La carpeta de datos procesados no contiene GeoJSON reales en esta copia. No se generaron inundaciones ficticias. |
| [HyP3](https://github.com/ASFHyP3/hyp3-sdk), [MintPy](https://github.com/insarlab/MintPy) | Notebook InSAR presente. Requiere ejecutar el procesamiento con acceso a datos y verificar los resultados antes de publicarlos. |
| [pysheds](https://github.com/pysheds/pysheds), [GeoPandas](https://github.com/geopandas/geopandas) | Notebook de terreno y script de carga presentes. Falta generar, revisar y cargar productos reales. Se conservó el trabajo local existente. |
| [OSMnx](https://github.com/gboeing/osmnx) | FRONT-005 añade descarga de grafos peatonales y cálculo orientativo opcional que excluye zonas rojas y bloqueos confirmados. Requiere descargar y revisar la red de cada ciudad; no garantiza transitabilidad. Sin grafo o fuentes completas, la PWA conserva dirección punteada y enlace a Google Maps. Ver D17 y API. |
| [Ultralytics](https://github.com/ultralytics/ultralytics) | Transporte de clasificación integrado. Faltan pesos especializados y evaluación. Sin modelo los reportes permanecen pendientes. Ayuda y vías bloqueadas siempre requieren revisión aunque una foto resulte clasificable. |
| [FastAPI](https://github.com/fastapi/fastapi), [Gateway](https://github.com/spring-cloud/spring-cloud-gateway) | Integrados. Se añadió la ruta pública de pronóstico con cobertura, vigencia y errores explícitos. El endpoint privado de simulación no se expone por el Gateway. |
| [NetTopologySuite](https://github.com/NetTopologySuite/NetTopologySuite), [PostGIS](https://github.com/postgis/postgis) | Integrados para consultas y capas de riesgo. No se sustituyó el cálculo geoespacial por el pronóstico de una ciudad. |
| [RabbitMQ](https://github.com/rabbitmq/rabbitmq-server) | Integrado con outbox, confirmación y DLQ. Se añadió el aviso preventivo de lluvia previsto en las próximas 24 h. |
| [node-telegram-bot-api](https://github.com/yagop/node-telegram-bot-api) | La función ya está implementada con fetch contra la API de Telegram, verificación del bot, límites y bajas. No se añadió otra biblioteca para duplicarla. |
| [Open-Meteo](https://github.com/open-meteo/open-meteo), [API](https://open-meteo.com/en/docs) | El monitor ya calculaba lluvia reciente y próxima. Se añadió su visualización y el evento preventivo por umbral, separado de un riesgo confirmado. |

## Uso

En **Mapa 3D**, «Marcar un lugar para reportar» permite elegir el terreno. El
formulario conserva esas coordenadas y pide sesión, foto, categoría y tipo de
peligro. Guardar el reporte lo hace visible para otros usuarios. No se publican
puntos al pulsar el mapa sin completar el formulario.

Las categorías son peligro, vía bloqueada y necesidad de ayuda. Los colores
identifican inundación (azul), socavón (ocre), deslave (marrón), vía bloqueada
(rojo) y ayuda (violeta). El detalle indica fecha y estado. La vista pública
devuelve hasta 100 reportes de los últimos siete días, excluye descartados y no
expone autor, texto libre ni foto. Se actualiza cada minuto mientras está abierta.

En **Alertas** y en el mapa se muestra la lluvia prevista para las 24 horas
posteriores al corte, la lluvia reciente modelada, la fuente y la fecha. Datos
de más de tres horas o incompletos no se presentan como vigentes.

El bot envía un aviso preventivo cuando se supera el umbral configurado de
80 mm/24 h, como máximo uno por ciudad y bloque UTC de seis horas. Solo se dirige
a suscripciones activas de esa ciudad con nivel mínimo hasta naranja; el radio
personal se conserva para alertas geoespaciales. Estos avisos no acreditan una
inundación ni cambian el semáforo de riesgo. Ver [contrato de eventos](eventos.md).

## Trabajo externo pendiente

La IA entrenada, los productos satelitales reales y la validación de recorridos de evacuación
no se completan instalando una biblioteca: requieren datos, ejecución y
validación. Esta entrega añade los flujos de pronóstico y reportes ciudadanos
sin presentar esos trabajos pendientes como terminados.

## Verificación de esta entrega

- Compilación TypeScript/Vite y servicios Java completada en Docker.
- 67 pruebas de Reportes, 19 del bot y 4 del pronóstico completadas.
- 431 comprobaciones estructurales del contrato REST/gRPC completadas.
- Guardado y lectura de las tres categorías comprobados con MongoDB en una base
  separada; los tres reportes temporales se retiraron después de la prueba.
- Pronóstico real consultado a través del Gateway. Bot con Telegram activo,
  mensajería conectada y alertas habilitadas.
- Flujo de seleccionar el terreno y trasladar sus coordenadas al formulario
  comprobado en el navegador. Los tests del bot usan envíos simulados.
## Mapa con datos disponibles y tiempo reciente (revisión local)

El mapa activa inundación, deslave y socavón/hundimiento. Cada capa indica cantidad, fuente, alcance y fecha de carga. Se cargaron localmente 69.431 polígonos existentes de DATA-001/DATA-003: inundación en las cinco ciudades y laderas en Guayaquil y Esmeraldas. Las capas grandes se dibujan en lotes GPU, conservando anillos interiores y selección de zona, para evitar una Entity por píxel del DEM. No se agregaron incidentes ciudadanos ficticios.

Las nubes representan el estado reciente **modelado** del centro urbano. Se dibujan cuando hay precipitación positiva o nubosidad de al menos 50%; el agua del simulador sigue siendo un escenario independiente. Altura y tamaño de nube son ilustrativos. La tarjeta muestra intervalo de acumulación, fuente y hora; al caducar o fallar el dato no mantiene la nube como lluvia actual. Una nube no delimita una tormenta por calles.

Los reportes conservan su estado confirmado o pendiente y tienen marcadores de inundación, deslave, socavón, vía bloqueada y ayuda. Los puntos InSAR usan una capa separada y su detalle explica que no confirman socavones. Si faltan productos, se muestra la ausencia de datos, sin inventar ubicaciones.

Para DATA-002 se preparó y envió a HyP3 Basic un lote de siete pares GAMMA 10x2 entre cinco fechas conectadas (22 de octubre a 9 de diciembre de 2026), con coste previsto de 105 créditos de la cuota gratuita. Los IDs se conservan localmente en `data/crudos/insar/plan_santo_domingo.json`, excluido de Git. El envío no completa DATA-002: faltan descarga, MintPy, evaluación de coherencia, validación de unidades/georreferencia y contraste en campo. La ventana de búsqueda de 18 meses no es la duración de esta serie preliminar.

Las credenciales permanecen en `.env` o variables de entorno. No se publican trabajos, resultados ni cambios en GitHub hasta la revisión y autorización del equipo.


## Incidentes actuales y mediciones puntuales

Implementados seguimiento persistente, evidencia, revisión por autoridad y observaciones públicas SNGR CZ4 con límites de cobertura y fecha. INAMHI aporta lluvia horaria puntual de estaciones cercanas. No equivalen a inundaciones activas verificadas automáticamente ni a detección de socavones. [Fuentes y comprobación](incidentes-actuales.md).
