# Computación cuántica en AlertaBarrio: alcance y presentación

El laboratorio investiga una asignación pequeña de barrios a refugios con
capacidades limitadas. Usa datos sintéticos y funciona por separado de las
consultas de riesgo y de las alertas. Acceso: enlace **Laboratorio cuántico** en
el pie de la PWA, o `/#laboratorio`.

## Demostración sugerida

El panel público presenta una ciudad ilustrada con recorridos animados. **Ver la
demostración** cuenta el reto, muestra ocho posibles repartos y termina en la
mejor muestra válida de la ejecución real guardada. **Mostrar la prueba de IBM**
lleva directamente al resultado. Ninguno de esos botones envía circuitos ni
consume cupo. Funciona con la evidencia incluida aunque el servicio esté apagado.
**Ver en grande** abre un modo presentación con la escena ampliada, útil para
proyectar; se sale con **Cerrar** o con la tecla **Escape**.

Las rutas dibujadas explican la asignación; no son recorridos geográficos ni una
visualización del interior de la QPU. Con movimiento reducido, se muestra el
resultado sin reproducir las animaciones. La comparación clásica y los límites
del experimento siguen visibles; los conteos, identificadores y tiempos quedan
en **Ver el comprobante del experimento**. Los formularios, las claves y los
envíos nuevos están en **Controles para el presentador**.

1. Abrir el laboratorio y pulsar **Ver en grande**. Se inicia una historia de
   tres pasos con la prueba guardada de capacidades 60/60.
2. Explicar el reto visible: concentrar a las 100 personas en un refugio de 60
   plazas no cumple la restricción. Ese reparto inicial es ilustrativo.
3. Seguir la animación de posibilidades hasta la propuesta de la ejecución IBM:
   A va al refugio A; B y C van al B. Las barras indican que ambos tienen espacio.
4. Mostrar que el cálculo clásico también encuentra ese mismo mejor reparto.
   Si preguntan por la evidencia, salir del modo presentación y abrir el
   comprobante: backend, job ID, conteos y descarga JSON.
5. Opcionalmente, en controles del presentador, seleccionar **Espacio amplio**
   y comparar en simulador. Con 100/100, A y B van a A; C va a B. Así se ve cómo
   una restricción cambia la asignación, sin solicitar otro circuito real.
6. Una nueva ejecución IBM se envía únicamente desde los controles autorizados;
   conservar su ID y mostrar el estado real mientras espera, sin confundirlo con
   la reproducción guardada o con una simulación.

## Guion antes de disponer de hardware confirmado

«AlertaBarrio incluye un laboratorio académico de optimización con Qiskit.
Comparamos un circuito QAOA simulado con el óptimo clásico de una asignación de
barrios a refugios. La integración está preparada para enviar ese circuito a
IBM Quantum Open Plan; todavía no presentamos una ejecución real confirmada».

## Ejecución real registrada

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
