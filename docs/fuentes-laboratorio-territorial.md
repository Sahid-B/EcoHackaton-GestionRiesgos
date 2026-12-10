# Fuentes del mapa del laboratorio cuántico

Consulta y curación: 10 de diciembre de 2026. Catálogo: `territorio-v1`.
Los registros son reales; no son una certificación de apertura, seguridad ni
capacidad actual. Las personas y plazas se suponen para el experimento.

## Cobertura

| Ciudad | Orígenes mostrados | Sitios comparados y procedencia |
|---|---|---|
| Guayaquil | Sector del centro de salud El Cisne II, Fertisa, Isla Trinitaria (OSM) | Cisne II / parque recreacional y CAMI Fertisa: [capa municipal de albergues](https://services7.arcgis.com/NWWHhu45fOJtCgG3/ArcGIS/rest/services/Albergues/FeatureServer/0), actualizada en 2020. No se convierten las familias publicadas en un aforo supuesto de personas. |
| Santo Domingo | Zaracay, Cooperativa Banco de Fomento, Chigüilpe (OSM) | Coliseo Tsáchila y UE Kasama: [listado nacional de julio de 2016](https://www.gestionderiesgos.gob.ec/wp-content/uploads/downloads/2016/07/LISTADO-NACIONAL-DE-1127-ALBERGUES-Y-REFUGIOS-DISPONIBLES-POR-TODOS-LOS-EVENTOS-ADVERSOS.pdf#page=12). Coordenadas contrastadas con OSM y el inventario educativo publicado por SNGR. Su presencia histórica no acredita apertura hoy. |
| Esmeraldas | Las Palmas, 5 de Junio, Propicia 3: [polígonos barriales SNGR](https://sgrportal.gestionderiesgos.gob.ec/server/rest/services/Hosted/BARRIOS_ESMERALDAS_10042022/FeatureServer/0) | UE Margarita Cortés: [informe SNGR del 8 de diciembre de 2026](https://www.gestionderiesgos.gob.ec/wp-content/uploads/2026/12/Informe_de_Situacion_Provincial_Esmeraldas_Lluvias_El_Nino_No_86_Esmeraldas_08_12_2026_21H00.pdf#page=4) y coordenadas del inventario educativo. Ex Escuela Guillermina Díaz de Plaza: [capa SNGR con corte 6 de mayo de 2025](https://sgrportal.gestionderiesgos.gob.ec/server/rest/services/Hosted/AT_CORTE06052025_1624/FeatureServer/0). Sin comprobación en vivo. |
| San Vicente | Barrio Santa Martha, sector del aeropuerto Los Perales, referencia del centro urbano (OSM) | Estadio Liga Cantonal: [catálogo SNGR](https://sgrportal.gestionderiesgos.gob.ec/server/rest/services/Hosted/ALOJAMIENTOS_TEMPORALES_ACTIVOS/FeatureServer/0/111). Mercado cartografiado: [nodo OSM 3027556073](https://www.openstreetmap.org/node/3027556073). La [Gobernación de Manabí](https://gobernacionmanabi.gob.ec/gobierno-nacional-mantiene-su-despliegue-en-san-vicente-para-atender-a-mas-de-1-500-personas-damnificadas/) informa de un alojamiento en el Mercado Municipal, pero no se confirmó la correspondencia exacta con este punto OSM. La interfaz conserva esa incertidumbre. |
| Babahoyo | Barreiro, El Salto, El Mamey (OSM) | Coliseo Jaime Roldós Aguilera y UE P. Marcos Benetazzo: [listado SNGR de julio de 2016](https://www.gestionderiesgos.gob.ec/wp-content/uploads/downloads/2016/07/LISTADO-NACIONAL-DE-1127-ALBERGUES-Y-REFUGIOS-DISPONIBLES-POR-TODOS-LOS-EVENTOS-ADVERSOS.pdf#page=27), sujetos a recomendaciones. Coordenadas de OSM y del inventario educativo. No se anuncian como abiertos ni aptos actualmente. |

Cada punto conserva `fuente`, `coordenadas_fuente` cuando procede,
`fecha_fuente` y `estado_fuente` en
[`catalogo_geografico.json`](../services/cuantico-python/cuantico/catalogo_geografico.json).
No se incluyen contactos personales de los catálogos. Un sector y una parroquia
son unidades distintas: no se presentan sus referencias como límites de barrios.
Solo Esmeraldas dispone aquí de polígonos barriales publicados.

## Recorridos

Se conservaron seis geometrías por ciudad: cada uno de tres orígenes hacia dos
sitios. Son respuestas de OSRM/FOSSGIS, servidor `routed-foot`; aunque el prefijo
de compatibilidad de la URL es `/route/v1/driving`, el servidor usa el perfil
peatonal. [Documentación y política del operador](https://routing.openstreetmap.de/about.html).
Las consultas se espaciaron más de un segundo y se almacenaron para no generar
tráfico al reproducir la demo. No se enviaron ubicaciones personales.

La descarga usada en este entorno se efectuó por HTTP al endpoint público porque
la conexión HTTPS del proveedor devolvió un certificado caducado. No se desactivó
la validación TLS ni se enviaron credenciales. Las coordenadas consultadas son
públicas. No es una fuente autenticada para uso operativo; el catálogo conserva
las URL de origen. El actualizador usa HTTPS por defecto. La demo sirve las
geometrías incluidas desde su propio origen; no hace peticiones HTTP desde la PWA.

La distancia que optimiza Qiskit es la longitud de la red devuelta, redondeada a
metros. No se agregan los accesos aproximados como si fueran calles verificadas.
Los centros de referencia pueden separarse del nodo de red hasta 300 m; los
destinos, hasta 150 m. Esos accesos figuran como trazos discontinuos y conservan
su distancia y extremos por separado. El marcador animado sigue la geometría
de calles, no una línea recta entre barrio y destino.

Se descartó Camilo Borja para este ensayo porque el motor no encontró conexión
peatonal desde los orígenes seleccionados. No se sustituyó el fallo por una
recta. También se descartó una fila del catálogo SNGR de San Vicente cuyo
nombre hacía referencia a Baños, por inconsistencia de ubicación y nombre.

**Más cercano** significa la menor distancia de red entre los dos sitios de esta
muestra, sin considerar plazas. No afirma cobertura de todos los refugios de la
ciudad. **Reparto cuántico** usa esas mismas seis distancias y capacidades
supuestas. Un sitio desconocido, cerrado o no catalogado puede cambiar cualquier
conclusión; no se presenta el resultado como una instrucción de evacuación.

## Imágenes y evidencia

Esri World Imagery, con atribución conservada por el proveedor Cesium y enlace
a los créditos del área. Alternativa de calles: OpenStreetMap. No se copian
teselas al repositorio ni se presentan como observaciones actuales de lluvia.
No hace falta una API key para la capa pública seleccionada. El código no depende
de Google Maps ni modifica el visor ciudadano de los compañeros.

Los cinco resultados incluidos en
[`cuantico-territorio-simulador.json`](evidencias/cuantico-territorio-simulador.json)
se obtuvieron con Qiskit `StatevectorSampler`, 1.024 mediciones, capacidades
supuestas 60/60 y la matriz territorial correspondiente. Cada resultado guarda
la SHA-256 del catálogo (JSON ordenado y compacto en UTF-8, independiente de LF/CRLF). El análisis de hardware conserva la matriz usada al
preparar el circuito, incluso si el catálogo cambia después. No se envió otra
ejecución a IBM para este cambio. La evidencia sintética hardware anterior se
conserva y se muestra por separado; no se reutilizan sus conteos para los mapas.
