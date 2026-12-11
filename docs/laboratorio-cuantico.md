# Computación cuántica en AlertaBarrio: alcance y presentación

El laboratorio compara un reparto pequeño de grupos a lugares de acogida. El
panel principal ahora usa geografía real de las cinco ciudades y recorridos
peatonales sobre calles. Las personas (40, 35 y 25) y las plazas siguen siendo
supuestos académicos. Funciona separado de las consultas de riesgo y las alertas.
Acceso: enlace **Laboratorio cuántico** en el pie de la PWA o `/#laboratorio`.

## Acceso desde Rutas de emergencia

En `/#rutas`, **Mi recorrido** conserva la ubicación GPS, el origen marcado o por
coordenadas, el cálculo peatonal y sus parámetros. Su mapa permite alternar
**Satélite / Calles**. **Comparar barrios** abre el visor territorial en la misma
sección, con recorridos animados, comparación de asignaciones y **Ver en grande**.
La primera apertura toma la ciudad elegida en Mi recorrido; después cada apartado
conserva su selección y resultado mientras se cambia entre ambos. Solo se mantiene
el visor del apartado visible para no ejecutar dos mapas simultáneamente.

La comparación permite guardar referencias en **Guardados** y recuperarlas sin
conexión; las imágenes satelitales requieren red. Personas y plazas son supuestas.
Explorar los apartados no envía trabajos a IBM. El enlace `/#laboratorio` sigue
disponible para abrir el laboratorio de forma independiente.

## Demostración sugerida con el mapa satelital

1. Abrir **Ver en grande**. La vista inicial es Esmeraldas: Las Palmas, 5 de
   Junio y Propicia 3, con polígonos barriales de la SNGR.
2. En **Más cercano**, los tres grupos eligen el sitio con menor distancia de
   red entre los dos catalogados. En este ensayo, todos llegan a la Unidad
   Educativa Margarita Cortés: 100 participantes para 60 plazas supuestas.
3. Pulsar **Reparto cuántico**. La simulación QAOA guardada asigna Las Palmas
   a la Ex Escuela Guillermina Díaz de Plaza; los otros dos grupos permanecen
   en Margarita Cortés. El mapa cambia el recorrido por calles y las barras
   reflejan 40/60 y 60/60. No se envía un trabajo nuevo a IBM.
4. Pulsar un barrio para acercarse a su recorrido. Alternar **Satélite / Calles**,
   pausar el marcador animado o cambiar entre las cinco ciudades. Los nombres,
   destinos, geometrías y distancias cambian con la ciudad.
5. Explicar: «Usamos territorio y calles reales para ensayar cómo repartir grupos
   cuando las plazas son limitadas. Comparamos un circuito cuántico simulado con
   el cálculo clásico. El mapa permite ver qué cambia; no es un plan de evacuación
   verificado ni demuestra que la computación cuántica sea superior».
6. Salir con **Cerrar** o **Escape**. En **Los lugares y sus fuentes** están los
   registros y sus fechas. **Comprobante del cálculo** identifica el simulador,
   la matriz de distancias, la huella del catálogo y la comparación clásica.
7. Los controles permiten simular otras capacidades o enviar el escenario
   geográfico a IBM con la clave del operador y confirmación. No hay envío
   automático al abrir, cambiar de ciudad o reproducir el mapa.

La imagen satelital de Esri World Imagery no es una captura en vivo. Los tramos
continuos proceden de OSRM/FOSSGIS, perfil peatonal, con datos OpenStreetMap;
los accesos al grafo son discontinuos y aproximados. No se verifican obstáculos,
cierres actuales ni apertura de los destinos. **Más cercano** significa entre
los dos sitios incluidos, por distancia de red; no entre todos los refugios de
la ciudad. Personas y capacidades no representan datos operativos.

Las geometrías y los resultados de simulación están incluidos para que no haya
peticiones repetidas a los servicios de rutas durante la presentación. El
satélite necesita conexión. Si falla el proveedor, se puede reintentar, cambiar
a calles y consultar los lugares en la lista. Se respeta movimiento reducido.

Fuentes, cobertura y límites por ciudad en
[fuentes-laboratorio-territorial.md](fuentes-laboratorio-territorial.md).
La [evidencia geográfica](evidencias/cuantico-territorio-simulador.json) es de
`simulador_local`. No reutiliza los conteos del trabajo IBM original sobre nuevas
distancias. Ese trabajo se conserva en **Prueba anterior en hardware IBM**,
claramente identificado como ejemplo sintético, separado del mapa principal.

## Ejecución real registrada: ejemplo sintético anterior

El 10 de diciembre de 2026 se completó una ejecución con las capacidades 60/60:

| Medida | Resultado |
|---|---|
| QPU de IBM | `ibm_kingston` |
| Job ID | `dcdcle5orb1c738s85cg` |
| Qubits del problema / mediciones | 3 / 1.024 |
| Muestras factibles | 426 / 1.024 (41,60 %) |
| Muestras con la asignación óptima (`110`) | 245 / 1.024 (23,93 %) |
| Mejor costo observado factible | 42.750 personas × metros |
| Óptimo clásico | 42.750 personas × metros |
| Brecha del mejor costo observado | 0 % |

Se descartaron 598 mediciones inviables. El resultado agregado depende de un
posprocesamiento clásico que elige la mejor muestra factible; no significa que
todas las mediciones sean óptimas ni que se haya demostrado aceleración.
La [evidencia JSON](evidencias/cuantico-ibm.json) incluye conteos, parámetros y
versiones, sin credenciales. Para la presentación puede usarse el guion siguiente
con este caso concreto; otras ejecuciones deben verificarse aparte.

## Guion después de obtener evidencia real

Solo usar esta versión cuando el panel muestre `ibm_hardware`, un job completado
y su backend; registrar también la brecha obtenida, aunque sea desfavorable:

«Ejecutamos un circuito de tres qubits en hardware real de IBM Quantum para
explorar una asignación de barrios a refugios con capacidad limitada. Los
parámetros se prepararon con un optimizador clásico. Comparamos las mediciones
cuánticas con las ocho soluciones posibles y descartamos las que incumplían las
capacidades. Este experimento muestra una integración verificable con una
tecnología emergente; no demuestra que supere a los métodos clásicos».

## Qué podemos sostener

- Es un caso concreto de optimización híbrida y tiene una función objetivo medible.
- La interfaz distingue simulador y hardware, y permite guardar evidencia.
- Las computadoras clásicas sí resuelven este ejemplo; son la referencia exacta.
- La cantidad de asignaciones posibles aumenta al añadir barrios y refugios.
  Esta implementación enumera el caso de tres barrios, así que no demuestra que
  escale ni que una QPU resuelva un caso mayor mejor o más rápido.
- La selección final de la mejor muestra factible es posprocesamiento clásico.
- La computación cuántica no corrige ni valida el modelo de inundaciones. La
  coincidencia reportada en DATA-005 requiere su propio análisis territorial.

No afirmar que ya existe una ventaja cuántica, que el sistema hace algo imposible
para computadoras actuales o que determina evacuaciones seguras.

Arranque, API, protección del cupo y pruebas en
[`services/cuantico-python/README.md`](../services/cuantico-python/README.md).
