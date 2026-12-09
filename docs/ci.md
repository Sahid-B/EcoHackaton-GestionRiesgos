# Integración continua — OPS-002 (#6)

El workflow [CI · Compilar servicios](https://github.com/Sahid-B/EcoHackaton-GestionRiesgos/actions/workflows/ci.yml)
se ejecuta en cada PR hacia `revision-pruebas` o `main`, en cada push a `dev-*`
y manualmente desde Actions. Solo usa permisos de lectura y no necesita `.env`
ni secretos. Cancela ejecuciones anteriores de la misma referencia y evento;
cada job tiene un límite de 20 minutos.

## Cobertura de los cinco stacks

| Stack | Carpetas | Comprobaciones |
|---|---|---|
| Java 21 | Gateway y Reportes | `mvn -B -ntp verify`; también admite Gradle con wrapper versionado. Caché Maven según los `pom.xml`. |
| .NET 8 | Riesgo y Usuarios | Detecta soluciones o proyectos anidados; `dotnet restore`, `build --no-restore` y `test --no-build --no-restore`. |
| Python 3.11 | IA y Monitoreo | Instala dependencias, compila `.py`, comprueba errores con Ruff y ejecuta pytest si hay pruebas. |
| Node 20 | Alertas | `npm ci`, sintaxis JavaScript, pruebas y build si está definido. TypeScript requiere script `build`. |
| Frontend / PWA | `frontend` | `npm ci`, pruebas si están definidas y `npm run build` obligatorio. |

Se conservan los nombres de los cuatro checks existentes. Node y frontend
tienen pasos separados dentro del mismo job: si cualquiera falla, ese check
falla. Un error al instalar, compilar o probar devuelve un código distinto de
cero y detiene ese job; el siguiente servicio no puede ocultarlo.

Java, .NET, PWA, Alertas, Monitoreo e IA ya tienen código implementado.
IA aún requiere pesos especializados y evaluación para confirmar peligros.
`OMITIDO (sin código)` significa que todavía no hay una aplicación que
compilar; no significa que sus funcionalidades estén probadas. Una carpeta
inexistente o código Java/C#/JavaScript sin manifiesto producen un error.

## Al incorporar un servicio

- Java: versionar `pom.xml` o el build de Gradle junto a su wrapper.
- .NET: versionar `.sln` o `.csproj`; se buscan también en subcarpetas y se
  ignoran `bin` y `obj`. Si hay solución, debe incluir los proyectos de pruebas.
- Python: `requirements.txt` o un `pyproject.toml` instalable cuando haya
  dependencias; también se valida Python sin dependencias. Un `pyproject.toml`
  que solo configure herramientas no se instala como paquete. Las pruebas
  pueden estar en `tests/` o en archivos `test_*.py` / `*_test.py`.
- Node/PWA: versionar `package.json` y `package-lock.json` o `npm-shrinkwrap.json`.
  Si [`npm ci`](https://docs.npmjs.com/cli/v10/commands/npm-ci/) falla no se
  sustituye por `npm install`. Las pruebas deben terminar
  sin modo interactivo; todos los comandos reciben `CI=true`. La PWA necesita
  un script `build` que genere su entrega de producción.

Las pruebas de cada aplicación deben usar dobles o dependencias declaradas
para CI. Este workflow no levanta motores de datos, IA ni Telegram; las pruebas
con esos servicios pertenecen a la integración de QA-001.

## Integración de Alertas

`alertas-integracion.yml` ejecuta el servicio HTTP, los scripts Lua/GEO de Redis y RabbitMQ
reales, con un servidor Telegram simulado. Incluye confirmación del chat, propiedad,
selección geográfica, deduplicación, vencimiento, DLQ y comandos del bot. No necesita
secrets ni contacta con Telegram real. Consulta los comandos en el
[README de Alertas](../services/alertas-node/README.md#pruebas).

## Reproducir desde la raíz del repositorio

Además de los checks por stack, `integracion-servicios.yml` construye las imágenes y
ejecuta `python tools/probar_integracion.py` con los cinco motores reales y Telegram
simulado. Alcance y dependencias pendientes de QA-001 en [integracion.md](integracion.md).

Python 3.11+ ejecuta el coordinador; cada stack también necesita su SDK o runtime:

```bash
python -m unittest discover -s tools/tests -v
python tools/ejecutar_ci.py java services/gateway-spring services/reportes-spring
python tools/ejecutar_ci.py dotnet services/riesgo-net services/usuarios-net
python -m pip install ruff pytest
python tools/ejecutar_ci.py python services/ia-python services/monitoreo-python
python tools/ejecutar_ci.py node services/alertas-node
python tools/ejecutar_ci.py frontend frontend
```

Los tests del coordinador comprueban detección de proyectos .NET, rutas con
espacios, carpetas sin código, manifiestos ausentes y propagación de fallos de
los cinco stacks. Incluyen un proceso Python con sintaxis rota y regresiones
para impedir que un fallo de `npm ci`, build o tests se convierta en un éxito.

Un workflow verde acredita sus comprobaciones ejecutadas. La aprobación humana
del PR y el flujo `dev-*` → `revision-pruebas` → `main` siguen vigentes.

El frontend también tiene un check específico en `.github/workflows/pwa.yml`:
comprueba en Chromium de escritorio y Android emulado los criterios de instalación,
el service worker y la recarga offline con respuestas del contrato.

La integración Python se valida en `.github/workflows/python-integracion.yml`:
Monitoreo publica y reintenta contra Redis/RabbitMQ reales; IA abre un canal gRPC
real. Sus pruebas positivas usan un doble del modelo, sin acreditar precisión
de YOLO. El modo sin pesos devuelve otro y conserva los reportes pendientes.
