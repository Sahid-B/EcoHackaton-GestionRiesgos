# Computación cuántica en AlertaBarrio: alcance y presentación

El laboratorio investiga una asignación pequeña de barrios a refugios con
capacidades limitadas. Usa datos sintéticos y funciona por separado de las
consultas de riesgo y de las alertas. Acceso: enlace **Laboratorio cuántico** en
el pie de la PWA, o `/#laboratorio`.

## Demostración sugerida

1. Mostrar tres barrios, sus 100 personas en total y las distancias a dos refugios.
2. Mantener capacidades 100/100 y comparar en simulador. El óptimo clásico vale
   35.750 personas × metros: A y B van al refugio A; C va al B.
3. Cambiar capacidades a 60/60. El óptimo cambia a 42.750: A va al refugio A;
   B y C van al B. Explicar cómo una restricción cambia la asignación.
4. Si la cuenta Open Plan está configurada, autorizar un envío a IBM, conservar
   su ID y esperar o recuperar el resultado. Mostrar el backend y job ID reales.
5. Comparar costo, proporción de muestras factibles y brecha con el óptimo clásico.
   Descargar la evidencia JSON. Si IBM sigue en cola o falla, mostrar ese estado;
   el resultado local conserva su etiqueta de simulación.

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
