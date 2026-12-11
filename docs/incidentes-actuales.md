# Incidentes actuales: evidencia, seguimiento y fuentes

## Qué muestra la aplicación

El mapa separa incidentes reportados, observaciones oficiales, susceptibilidad del terreno y meteorología modelada. Susceptibilidad no significa inundación actual. La capa del terreno se dibuja con menor opacidad y la clase roja se presenta como susceptibilidad muy alta.

Cada incidente expone ubicación declarada, lugar, fuente/enlace o foto, fecha de observación, recepción y última revisión humana. El detalle muestra si necesita actualización al superar 24 horas desde la observación. Esto no lo elimina ni lo declara resuelto. No se dibujan áreas inundadas a partir de un punto o de la lluvia.

El mapa consulta los incidentes cada minuto. Ese intervalo no rejuvenece la evidencia. La consulta de seguimiento usa páginas de cien y permite cargar hasta veinte páginas en la PWA; la API permite continuar paginando. El filtro de resueltos permite consultar los cierres. Ningún ejemplo de prueba se carga en las bases públicas.

## Revisión humana

Iniciar sesión con una cuenta cuyo rol ya sea autoridad, abrir un incidente y pulsar Ver evidencia y seguimiento. El editor permite revisar, marcar activo/en reparación/resuelto y aportar lugar, fecha de observación, fuente y nota pública. La evidencia puede ser la foto original del mismo reporte o un enlace público HTTPS. No se acepta como evidencia la foto de otro reporte. Los demás datos son obligatorios en la revisión. Una fotografía clasificada por IA no equivale a confirmación humana ni confirma vigencia.

Cada cambio añade auditoría interna con el responsable autenticado y la evidencia. La actualización compara actualizado_esperado y guarda auditoría y estado atómicamente; devuelve 409 ante otra revisión. La confirmación de un peligro activo reutiliza el evento existente y su bandeja de salida. Marcar resuelto no dispara una nueva alerta de peligro. El reintento de eventos actualiza solo sus propios campos para no sobrescribir revisiones.

Los registros oficiales tienen el botón Registrar para seguimiento para autoridades. Su importación no los confirma: después se debe revisar su estado. La lista referencias_gestionadas impide que una observación externa vuelva a aparecer como pendiente tras resolverse o descartarse localmente. No se crean ni promueven cuentas de autoridad automáticamente.

## INAMHI: medición puntual

Fuente pública comprobada el 10/12/2026: https://inamhi.gob.ec/visor/ y su servicio https://inamhi.gob.ec/api_rest/ . El cliente usa los mismos endpoints públicos de estaciones, parámetros y precipitación que el visor, sin credenciales ni tokens del navegador.

Se consultan hasta ocho estaciones a 25 km del centro urbano, sin duplicar códigos. De las estaciones que el catálogo marca TRANSMITIENDO se consultan como máximo dos: se priorizan la meteorológica y la hidrológica más cercanas. El estado del catálogo no prueba que la lectura sea reciente. El catálogo se conserva seis horas; los parámetros una hora. Las consultas se programan cada diez minutos y caducan a los treinta minutos.

Solo se acepta el parámetro de precipitación en mm, suma de una hora, y la serie PRECIPITACION ACUMULADA HORARIA con timer=h e id de estación coincidente. Se descartan nulos, booleanos, valores negativos/no finitos, fechas sin zona o futuras y lecturas de más de siete días. Una lectura se considera reciente hasta dos horas; las anteriores conservan fecha y etiqueta de lectura antigua. No se mezclan acumulados diarios con horarios y un fallo nunca se transforma en cero.

El 10/12 se comprobó la existencia de M5291 cerca de Santo Domingo y su lluvia horaria. Eso no significa que describa toda la ciudad. Los marcadores de estaciones tienen su ubicación real publicada. No se interpolan barrios, no se deducen inundaciones. También se comprobó el nivel de agua de H0371 cerca de Babahoyo, con parámetro NIVEL DEL AGUA en m y estadístico INSTANTANEA de una hora. Se conserva la referencia local y la unidad m o cm; no se usan máximos/mínimos/promedios como nivel instantáneo ni se interpreta como profundidad de agua en las calles.

## SNGR: observaciones oficiales

Se verificó el servicio público:
https://sgrportal.gestionderiesgos.gob.ec/server/rest/services/Hosted/LLUVIAS_CZ4_DASHBOARD/FeatureServer/0

El adaptador pide una lista cerrada de campos: identificador, cantón, sector, fecha del reporte, anegamiento, desbordamiento y fechas técnicas de creación/edición. No solicita teléfonos, nombres ni observaciones libres. Se incluyen solo anegamiento=si o desbordamiento=si. Una afectación vial genérica no se convierte en un bloqueo ni en un deslave.

Esta fuente cubre Santo Domingo y San Vicente (Manabí), no Guayaquil, Babahoyo ni Esmeraldas. Para estas últimas se devuelve sin_cobertura; los reportes ciudadanos siguen disponibles. Hasta cien observaciones de los últimos siete días, con hay_mas explícito. La fecha original corresponde a fecha_reporte y tiene precisión de día: puede diferir de cuándo ocurrió el hecho y no se presenta una hora inventada. La posición es la de la fuente, puede necesitar comprobación en terreno y no delimita extensión de agua.

La publicación no informa la resolución actual. Por eso sus puntos dicen Registro de fuente oficial · vigencia por comprobar y situación sin actualizar. Se pueden registrar para seguimiento humano, que sí conserva el incidente hasta su resolución. La consulta automática cada diez minutos caduca a los treinta; si falla se indica indisponibilidad y no se afirma que no existan incidentes.

La capa EVENTOS_X_LLUVIAS consultada en el mismo geoportal terminaba el 24/04/2025. No se usa como inventario actual. Los boletines de https://www.gestionderiesgos.gob.ec/reportes-de-monitoreo-de-amenazas-y-eventos-peligrosos-2025/ se enlazan para consulta, sin convertir automáticamente sus textos en coordenadas.

## Datos que siguen haciendo falta

Un inventario actualizado y georreferenciado de socavones/deslaves, sus fuentes y sus cierres. No se ubican puntos adivinando el centro de una calle o usando noticias sin posición comprobada. InSAR representa deformación estimada, no sustituye ese inventario. Para interpretar peligro a partir del nivel de río hacen falta umbrales y datum validados por estación; una medición aislada no acredita agua en cada calle.

## Comprobación local

Abrir /#mapa, elegir ciudad y consultar Incidentes actuales reportados. Seleccionar un punto o su fila y abrir Ver evidencia y seguimiento. Revisar observación, fuente, fecha y verificación. Usar los filtros de autoridades, tipos y resueltos. Abrir Mediciones de estaciones INAMHI para consultar valores y su antigüedad.

Las pruebas usan fixtures identificados como prueba y respuestas HTTP simuladas; no insertan sucesos ficticios en el mapa público. Se comprueban permisos de ciudadano/autoridad, conflictos, persistencia de incidentes antiguos, valores ausentes/diarios, fechas antiguas/futuras, cobertura oficial, precisión de día y navegación móvil.


## Cinco referencias aportadas de Santo Domingo

El usuario aportó Los Colonos/Sueño de Bolívar (gravedad indicada: grave), avenida Esmeraldas/Niño de Belén/pasaje La Paz, unidad educativa Hualcopo Duchicela, km 91 de la Alóag–Santo Domingo (05/12/2026) y barrio Los Ángeles detrás de la Prefectura. Se contrastaron con publicaciones de La Hora, El Universo, Zaracay y Primicias. El catálogo data/referencias/socavones_santo_domingo.json conserva la precisión de mes o día recibida, la fuente y coordenadas nulas. Se consulta en el mapa de Santo Domingo, en Cinco referencias de socavones por ubicar. No crea marcadores, no publica alertas ni presenta esas referencias como cinco incidentes activos confirmados. Falta comprobar posición, vigencia y posibles duplicados.
