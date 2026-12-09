# tools/ — Validación, infraestructura y CI

## Integración continua

`ejecutar_ci.py` ejecuta instalación, compilación y pruebas de cada stack y
propaga sus fallos al workflow. Uso y requisitos en [docs/ci.md](../docs/ci.md).
Sus regresiones se ejecutan con `python -m unittest discover -s tools/tests -v`.

## Infraestructura local (sin dependencias de Python adicionales)

```bash
python tools/preparar_entorno.py
docker compose up -d
python tools/comprobar_infra.py
```

`preparar_entorno.py` genera claves locales sin sobrescribir `.env`.
`comprobar_infra.py` verifica salud, escritura/lectura, comunicación entre
contenedores y publicación/consumo/dead-letter en RabbitMQ. Admite
`--env-file` y `--project-name` para pruebas aisladas. Instrucciones en
[infraestructura.md](../docs/infraestructura.md).

## Contratos

Tres scripts comprueban la estructura de los contratos y sus ejemplos.
Las herramientas formales validan OpenAPI y compilan el contrato gRPC.
Las dependencias verificadas están en `requirements.txt`.

```bash
# Desde la raíz del repositorio; usar un entorno virtual de Python 3.11+.
python -m pip install -r tools/requirements.txt
python -m openapi_spec_validator docs/openapi.yaml
python tools/validar_contratos.py
python tools/validar_ejemplos.py
python tools/validar_instancias.py
# Crear el directorio de salida sin depender del shell.
python -c "from pathlib import Path; Path('gen').mkdir(exist_ok=True)"
python -m grpc_tools.protoc -I proto --python_out=gen --grpc_python_out=gen proto/ia.proto
```

Devuelven `0` si pasan y un código distinto de cero si fallan. Los stubs de
`gen/` son temporales y están ignorados por Git.

| Script | Qué comprueba |
|---|---|
| `validar_contratos.py` | Referencias, rutas públicas y destinos internos, autenticación, enums, alcance y estructura del proto. |
| `validar_ejemplos.py` | Eventos y respuestas REST: identificadores, unidades, coordenadas y reglas cruzadas. |
| `validar_instancias.py` | Ejemplos contra sus esquemas, casos nulos y casos que deben rechazarse. Aplica las reglas de `nullable` y `enum` de OAS 3.0. |

## Lo que estos scripts **no** hacen

No sustituyen a las herramientas oficiales. Cuando haya red disponible,
conviene ejecutar también:

```bash
# Validación formal de la especificación OpenAPI
npx @redocly/cli lint docs/openapi.yaml

# Compilación real del .proto (es la prueba definitiva de su sintaxis)
pip install grpcio-tools
python -m grpc_tools.protoc -I proto --python_out=. proto/ia.proto
```

Si alguna de las dos contradice a estos scripts, manda la herramienta oficial.
