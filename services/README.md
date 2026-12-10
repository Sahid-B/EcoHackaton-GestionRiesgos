# services/ — Microservicios

Una carpeta por microservicio. Cada una tiene su propio README con tecnología,
responsabilidad, puerto, base de datos y responsable.

| Carpeta | Servicio | Lenguaje | Puerto | Base de datos | Responsable |
|---|---|---|---|---|---|
| [`gateway-spring/`](gateway-spring/) | API Gateway | Java 21 / Spring Cloud Gateway | 8080 | — | Jhonny |
| [`reportes-spring/`](reportes-spring/) | Reportes ciudadanos | Java 21 / Spring Boot | 8081 | MongoDB `reportes` | Jhonny |
| [`riesgo-net/`](riesgo-net/) | Semáforo y capas | C# / ASP.NET Core 8 | 5001 | PostgreSQL + PostGIS `riesgo` | Esteban |
| [`usuarios-net/`](usuarios-net/) | Usuarios y JWT | C# / ASP.NET Core 8 | 5002 | PostgreSQL `usuarios` | Esteban |
| [`ia-python/`](ia-python/) | Clasificación YOLO | Python 3.11 / gRPC | 50051 (gRPC) · 8000 (salud) | — | Sahid |
| [`monitoreo-python/`](monitoreo-python/) | Lluvia y marea | Python 3.11 / FastAPI | 8001 | Redis BD 0 | Sahid |
| [`alertas-node/`](alertas-node/) | Alertas Telegram | Node.js 20 / Express | 3000 | Redis BD 1 + RabbitMQ | Andy |
| [`cuantico-python/`](cuantico-python/) | Laboratorio Qiskit / IBM (perfil opcional `cuantico`) | Python 3.11 / FastAPI | 8010 | SQLite de trabajos sintéticos | Jhonny |

La PWA está en [`frontend/`](../frontend/) (puerto 5173).

## Infraestructura (puertos reservados, OPS-001)

Ya disponible en `docker-compose.yml`. Arranque, claves y direcciones desde
Docker o desde el IDE en [infraestructura.md](../docs/infraestructura.md).

| Componente | Puerto | Lo usa |
|---|---|---|
| PostgreSQL + PostGIS | 5432 | riesgo |
| PostgreSQL | 5433 en el host → 5432 en el contenedor | usuarios |
| MongoDB | 27017 | reportes |
| Redis | 6379 | monitoreo, alertas |
| RabbitMQ | 5672 (AMQP) · 15672 (panel) | riesgo, reportes, monitoreo, alertas |

## Reglas de integración
1. El **frontend solo habla con el Gateway**; ningún servicio se llama desde el navegador.
2. Entre servicios se usa el nombre del contenedor y el puerto interno (`URL_*`, `IA_GRPC_DESTINO` en `.env`).
3. Antes de cambiar un contrato (REST, `.proto` o evento) se avisa en el issue y se actualiza
   [`docs/api.md`](../docs/api.md), [`docs/openapi.yaml`](../docs/openapi.yaml),
   [`proto/ia.proto`](../proto/ia.proto) o [`docs/eventos.md`](../docs/eventos.md)
   en el mismo PR.
4. Cada servicio expone `GET /salud` que devuelve `{"estado":"ok"}`.
