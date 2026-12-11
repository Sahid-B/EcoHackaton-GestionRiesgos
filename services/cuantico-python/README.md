# Laboratorio cuántico · IA-002

Experimento académico con tres grupos (40, 35 y 25 participantes supuestos) y
dos sitios. Acepta el ejemplo sintético original o una de las cinco ciudades:
`guayaquil`, `santo-domingo`, `esmeraldas`, `san-vicente`, `babahoyo`.
En un escenario geográfico, `catalogo_geografico.json` aporta nombres y distancias
de recorridos peatonales OSRM/OSM. No se inventan distancias ni se aplican los
conteos antiguos de IBM a esos recorridos. Personas y capacidades siempre son
supuestos; no se comprueba apertura ni disponibilidad de los alojamientos.
En `/#rutas`, Vylo ofrece un reparto con QAOA desde el origen elegido y dos
sectores de referencia. El navegador envía al simulador local solo la matriz
de distancias, el tamaño de los grupos y los cupos supuestos. A continuación
dibuja el recorrido peatonal al alojamiento asignado al primer grupo.

## Qué calcula

1. Enumera ocho asignaciones y obtiene el óptimo clásico factible.
2. Construye un Hamiltoniano diagonal con penalización de sobrecapacidad. El
   costo se normaliza para la optimización y se conserva en personas × metros
   al presentar resultados. No se afirma que sea un QUBO escalable.
3. Prepara QAOA con una repetición y optimiza sus dos parámetros localmente
   con tres arranques COBYLA deterministas.
4. Ejecuta el circuito con 1.024 mediciones en `StatevectorSampler` o envía ese
   mismo circuito parametrizado a IBM con `SamplerV2`, en job mode.
5. Descarta las muestras inviables y compara el mejor costo observado con el
   óptimo clásico. Si ninguna muestra es factible, lo indica sin sustituirla
   por una solución clásica presentada como cuántica.

La optimización local y la enumeración no son aceleración cuántica. No se
demuestra ventaja de velocidad o calidad. El hardware puede producir resultados
distintos del simulador por ruido y muestreo; igualar el óptimo no prueba ventaja.

## Arranque local (PowerShell, desde la raíz)

```powershell
uv venv services/cuantico-python/.venv --python 3.11
uv pip install --python services/cuantico-python/.venv/Scripts/python.exe -r services/cuantico-python/requirements.txt
services/cuantico-python/.venv/Scripts/python.exe -m uvicorn cuantico.app:app --app-dir services/cuantico-python --host 127.0.0.1 --port 8010
```

Arrancar también el gateway con `URL_CUANTICO=http://localhost:8010` y su
configuración JWT habitual. En otra terminal: `cd frontend`, `npm ci`, `npm run dev`. Abrir
`http://127.0.0.1:5173/#laboratorio`, también enlazado desde el pie de la PWA.
Docker Compose incluye el simulador en el arranque estándar. El cálculo de
rutas funciona con Qiskit local sin una cuenta IBM.

La demostración pública usa mapas satelitales y cinco resultados geográficos de
simulador incluidos en `docs/evidencias/cuantico-territorio-simulador.json`.
La evidencia hardware anterior de `cuantico-ibm.json` se conserva por separado
como ejemplo sintético. Explorar los mapas no consulta IBM ni consume cupo. Los controles
de simulación, recuperación y nuevos envíos sí requieren el servicio encendido.

## IBM Quantum real

Guardar exclusivamente en el `.env` local de la raíz y reiniciar el servicio:

```dotenv
IBM_QUANTUM_API_KEY=
IBM_QUANTUM_INSTANCE=
IBM_QUANTUM_BACKEND=
CUANTICO_TOKEN_OPERADOR=
```

La API key se obtiene en IBM Quantum Platform. La instancia (CRN) y el backend
son opcionales. El adaptador descubre las instancias, exige `plan == open` y
fija el CRN verificado antes de seleccionar el backend. Si se especifica un CRN
que no pertenece a Open Plan, se rechaza. No se habilita facturación.

Generar una clave independiente para `CUANTICO_TOKEN_OPERADOR` con
`python -c "import secrets; print(secrets.token_urlsafe(32))"` y guardarla en el
`.env`; introducirla en el campo de operador del panel. La API key de IBM nunca
se introduce en la PWA. La clave del operador permite consumir cupo, por lo que
debe compartirse solo con quien ejecuta la demo. Se mantiene en memoria del
componente y no se guarda en almacenamiento del navegador.

Cada envío requiere confirmación en pantalla, usa 1.024 shots y limita a 60 s
el tiempo de ejecución QPU (no el tiempo en cola ni una garantía de consumo).
La preparación es local; no hay bucle de optimización remoto ni `Session`.
El cupo gratuito vigente debe comprobarse en IBM. No se ejecuta ningún circuito
al arrancar el servidor o abrir el panel.

Los trabajos y resultados se conservan en SQLite (`target/trabajos.sqlite3`,
ignorado por Git). El endpoint de envío usa un UUID de idempotencia y permite un
solo trabajo activo. Un envío de resultado incierto queda bloqueado para evitar
duplicar consumo: revisar primero Workloads de IBM. Para reiniciar el laboratorio
tras verificar que no hay un trabajo remoto que deba recuperarse, detener el
servicio y mover el SQLite fuera de `target/`; esto inicia un registro local nuevo.
La copia conserva el historial. No hay reenvíos automáticos. Un fallo al consultar
el resultado se informa sin cambiar a simulador ni consumir otra ejecución.

La lectura se realiza con el UUID del laboratorio, que debe conservarse para
recuperar una ejecución después de recargar. El resultado JSON incluye origen,
backend y, únicamente para hardware real, job ID de IBM. Descargar ese JSON como
evidencia; no añadir secretos ni el SQLite al repositorio.

## Docker opcional

```powershell
docker compose up -d --build cuantico-python gateway-spring frontend
```

El perfil está apagado por defecto. Usa el puerto local 8010 y un volumen propio
para el historial. Nginx y Vite redirigen `/laboratorio-api/*` al gateway, que
conserva el prefijo al llamar al servicio. Solo admite las cuatro operaciones
experimentales declaradas; el servicio comprueba la clave del operador para el
envío. Las operaciones ciudadanas existentes conservan su autenticación JWT.

## API experimental

| Método | Ruta | Función |
|---|---|---|
| GET | `/laboratorio-api/salud` | Configuración disponible, sin revelar claves ni consultar IBM |
| POST | `/laboratorio-api/simulaciones` | Capacidades A/B enteras entre 0 y 300 y `ciudad` opcional; respuesta local |
| POST | `/laboratorio-api/trabajos` | Igual cuerpo; `X-Cuantico-Operador: <clave operador>` y `X-Solicitud-Id: <UUID>`; devuelve 202 e ID local |
| GET | `/laboratorio-api/trabajos/{id}` | Estado y resultado; no crea trabajos; limita consultas remotas a una cada cinco segundos |

Proteger el servicio detrás de la infraestructura apropiada antes de exponerlo
fuera del entorno de demostración local. Las personas y capacidades son supuestos; la procedencia geográfica se declara en cada resultado.
El contrato experimental está en
[`docs/laboratorio-cuantico-openapi.json`](../../docs/laboratorio-cuantico-openapi.json).

## Pruebas

```powershell
uv pip install --python services/cuantico-python/.venv/Scripts/python.exe pytest httpx ruff
cd services/cuantico-python
.venv/Scripts/python.exe -m pytest -q
.venv/Scripts/python.exe -m ruff check cuantico tests --select E9,F63,F7,F82
```

Las pruebas de IBM utilizan un adaptador simulado; no consumen cupo ni acreditan
una ejecución real. La evidencia real se obtiene por separado con una cuenta
Open Plan configurada y queda identificada por job ID y backend.

Referencias oficiales: [QAOA](https://quantum.cloud.ibm.com/docs/en/tutorials/quantum-approximate-optimization-algorithm),
[planes](https://quantum.cloud.ibm.com/docs/en/ibm-quantum-platform/plans-overview),
[selección de instancia](https://quantum.cloud.ibm.com/docs/en/api/qiskit-ibm-runtime/qiskit-runtime-service).

## Escenarios geográficos y reproducibilidad

Ejemplo de cuerpo: `{"ciudad":"esmeraldas","capacidad_a":60,"capacidad_b":60}`.
Omitir `ciudad` conserva el ejemplo sintético original. El resultado incluye los
nombres, matriz de distancias, versión y SHA-256 del catálogo. El análisis de un
trabajo terminado usa la matriz capturada al preparar el circuito; no relee el
catálogo actual para reinterpretar mediciones anteriores.

El catálogo curado y sus fuentes se versionan dentro del paquete. Para completar
recorridos que falten, ejecutar `python scripts/preparar_demo_territorial.py`
desde la raíz. Respeta una consulta por segundo y reutiliza los datos existentes.
El servicio y la PWA no consultan OSRM en cada apertura. Los accesos al grafo se
limitan a 300 m desde el punto de sector y 150 m al sitio; se dibujan aparte.
Tras actualizar coordenadas o recorridos, revisar las fuentes, regenerar las
simulaciones geográficas, comprobar las huellas y reiniciar el servicio.

La evidencia pública geográfica es de simulador. La QPU IBM solo se consulta al
enviar y recuperar un trabajo autorizado. La prueba hardware original conserva
sus distancias sintéticas y no se presenta como un resultado de estas ciudades.
