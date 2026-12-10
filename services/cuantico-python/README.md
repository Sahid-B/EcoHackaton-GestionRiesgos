# Laboratorio cuántico · IA-002

Experimento académico con tres barrios sintéticos (40, 35 y 25 personas) y dos
refugios. Cada barrio se asigna completo a un refugio: tres variables binarias,
tres qubits y ocho combinaciones. Se minimiza la suma de personas × distancia
respetando las capacidades. Las distancias son inventadas para la demostración;
no se consultan ni cambian las capas de riesgo, las rutas ni las alertas reales.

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
El simulador funciona sin una cuenta IBM. Si el servicio opcional no está
encendido, el panel informa de su indisponibilidad.

La demostración visual pública incorpora una copia de la evidencia real de
`docs/evidencias/cuantico-ibm.json`: permite reproducir la historia y ver la
asignación guardada sin consultar este servicio ni gastar cupo IBM. Los controles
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
docker compose --profile cuantico up -d --build cuantico-python gateway-spring frontend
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
| POST | `/laboratorio-api/simulaciones` | Capacidades A/B enteras entre 0 y 300; respuesta local |
| POST | `/laboratorio-api/trabajos` | Igual cuerpo; `X-Cuantico-Operador: <clave operador>` y `X-Solicitud-Id: <UUID>`; devuelve 202 e ID local |
| GET | `/laboratorio-api/trabajos/{id}` | Estado y resultado; no crea trabajos; limita consultas remotas a una cada cinco segundos |

Proteger el servicio detrás de la infraestructura apropiada antes de exponerlo
fuera del entorno de demostración local. Los datos del experimento son sintéticos.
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
