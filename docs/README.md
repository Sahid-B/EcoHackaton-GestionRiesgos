# docs/ — Arquitectura y contratos

| Documento | Qué contiene | Issue |
|---|---|---|
| [`laboratorio-cuantico.md`](laboratorio-cuantico.md) | Experimento Qiskit/IBM, alcance verificable y guion de presentación | IA-002 |
| [`infraestructura.md`](infraestructura.md) | Arranque de los motores, conexiones por integrante, RabbitMQ y comprobaciones reales | OPS-001 [#3](https://github.com/Sahid-B/EcoHackaton-GestionRiesgos/issues/3) |
| [`arquitectura.md`](arquitectura.md) | Diagramas Mermaid (vista general y 3 flujos), responsables por componente y decisiones de arquitectura | ARC-001 [#1](https://github.com/Sahid-B/EcoHackaton-GestionRiesgos/issues/1) |
| [`convenciones.md`](convenciones.md) | **Leer primero.** Coordenadas, unidades, fechas, identificadores, enumeraciones y campos obligatorios | ARC-002 [#2](https://github.com/Sahid-B/EcoHackaton-GestionRiesgos/issues/2) |
| [`api.md`](api.md) | Endpoints REST por servicio, autenticación JWT, errores y CORS | ARC-002 [#2](https://github.com/Sahid-B/EcoHackaton-GestionRiesgos/issues/2) |
| [`openapi.yaml`](openapi.yaml) | Especificación OpenAPI 3.0.3: **fuente de verdad** de la API | ARC-002 [#2](https://github.com/Sahid-B/EcoHackaton-GestionRiesgos/issues/2) |
| [`eventos.md`](eventos.md) | Exchange, routing keys, colas por consumidor y JSON de los 3 eventos | ARC-002 [#2](https://github.com/Sahid-B/EcoHackaton-GestionRiesgos/issues/2) |
| [`ejemplos/eventos/`](ejemplos/eventos/) | JSON reales de cada evento, incluidos los casos límite | ARC-002 |
| [`ejemplos/rest/`](ejemplos/rest/) | JSON reales de las respuestas REST | ARC-002 |
| [`decisiones-pendientes.md`](decisiones-pendientes.md) | **Lo que hay que revisar en equipo**: decisiones que tomé por mi cuenta y preguntas abiertas | ARC-001 / ARC-002 |

El contrato gRPC está fuera de esta carpeta, en
[`../proto/ia.proto`](../proto/ia.proto), junto con las instrucciones para
generar los clientes Java y Python ([`../proto/README.md`](../proto/README.md)).

## Orden de lectura según lo que vayas a implementar

| Si implementas… | Lee |
|---|---|
| `riesgo-net` (Esteban) | `convenciones.md` → `api.md` §1 y §3 → `eventos.md` §3, §4 y §5 |
| `usuarios-net` (Esteban) | `convenciones.md` → `api.md` §1, §2 y `openapi.yaml` (tag usuarios) |
| `reportes-spring` (Jhonny) | `convenciones.md` → `api.md` §3.1 → `../proto/ia.proto` → `eventos.md` §4 |
| `ia-python` (Sahid) | `convenciones.md` §6 → `../proto/ia.proto` → `../proto/README.md` |
| `monitoreo-python` (Sahid) | `convenciones.md` → `eventos.md` §3 |
| `alertas-node` (Andy) | `convenciones.md` → `eventos.md` §5 → `api.md` §1 y `openapi.yaml` (tag alertas) |
| `frontend` (Andy) | `convenciones.md` → `api.md` completo → `ejemplos/rest/` |

## Regla de oro

Un contrato no se cambia en solitario. Si necesitas tocar `openapi.yaml`,
`ia.proto` o `eventos.md`:

1. Avisa en el issue del servicio afectado.
2. Actualiza el documento **y** su ejemplo JSON en el mismo PR.
3. Ejecuta las validaciones de [`../tools/`](../tools/) antes de abrir el PR.
