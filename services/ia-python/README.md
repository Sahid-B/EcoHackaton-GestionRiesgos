# ia-python — Clasificación de fotos con YOLO

| | |
|---|---|
| **Tecnología** | Python 3.11 · FastAPI (healthcheck) · grpcio (servidor gRPC) · ultralytics YOLO |
| **Responsabilidad** | Recibe la foto de un reporte por gRPC y devuelve la clase detectada (`grieta`, `hundimiento`, `alcantarilla_tapada`, `agua_estancada`, `otro`) con su confianza. Sin estado y sin base de datos. |
| **Puerto** | `50051` gRPC (contrato principal) · `8000` HTTP solo para `GET /salud` |
| **Base de datos** | Ninguna. Los pesos del modelo se montan como volumen (`IA_MODELO_RUTA`); no se versionan en Git. |
| **Responsable** | Sahid Bosquez ([@Sahid-B](https://github.com/Sahid-B)) · rama `dev-sahid` |
| **Issue** | [IA-001 #15](https://github.com/Sahid-B/EcoHackaton-GestionRiesgos/issues/15) |

## Contrato
Servidor del servicio gRPC `ia.v1.ClasificadorFotos` definido en
[`proto/ia.proto`](../../proto/ia.proto). El cliente es `reportes-spring`.
Para generar el stub de Python ver [`proto/README.md`](../../proto/README.md).

No expone REST de negocio ni publica eventos: todo pasa por gRPC. El único
HTTP es `GET /salud` en el puerto 8000, obligatorio para el healthcheck de
Docker Compose (#3).

### Qué es obligatorio y qué no

| RPC | Alcance | Si no se implementa |
|---|---|---|
| `Clasificar` | **mínimo** (#15) | `reportes-spring` no puede clasificar: bloquea. |
| `ClasificarLote` | **opcional** — propuesta de ARC-002 | Se llama a `Clasificar` una vez por foto. |
| `Salud` (gRPC) | **opcional** — propuesta de ARC-002 | Se usa el `GET /salud` HTTP, que sí es obligatorio. |

Las dos opcionales las añadí yo al redactar el contrato; ningún issue las pide
y no son una obligación nueva. Ver [`docs/api.md`](../../docs/api.md) §5.2.

### Regla sobre la clase `otro`

`CLASE_OTRO` y `CLASE_NO_ESPECIFICADA` **nunca confirman un peligro**. El
servidor debe devolver `supera_umbral = false` en esos dos casos, por alta que
sea la confianza, y también cuando `detecciones` venga vacío. El cliente
comprueba lo mismo por su cuenta: [`docs/api.md`](../../docs/api.md) §3.1.

## Variables de entorno
`PUERTO_IA_GRPC`, `PUERTO_IA_HTTP`, `IA_MODELO_RUTA`, `IA_CONFIANZA_MINIMA`,
`IA_TAMANO_MAXIMO_IMAGEN_MB`.

## Estado
Carpeta y contrato gRPC listos (ARC-001 / ARC-002). La implementación llega en IA-001.
