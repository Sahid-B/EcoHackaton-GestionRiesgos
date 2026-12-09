# gateway-spring — API Gateway

| | |
|---|---|
| **Tecnología** | Java 21 · Spring Boot 3 · Spring Cloud Gateway |
| **Responsabilidad** | Puerta única de entrada de la PWA: enruta a los servicios internos, valida el JWT y aplica CORS. No tiene lógica de negocio. |
| **Puerto** | `8080` (host y contenedor) |
| **Base de datos** | Ninguna (sin estado) |
| **Responsable** | Jhonny Romero ([@joel1251](https://github.com/joel1251)) · rama `dev-jhonny` |
| **Issue** | [BACK-001 #4](https://github.com/Sahid-B/EcoHackaton-GestionRiesgos/issues/4) |

## Rutas que publica

Conserva los prefijos de BACK-001 (#4) y las rutas internas de los servicios:

| Ruta pública | Ruta interna | Filtro | Destino |
|---|---|---|---|
| `/api/usuarios/auth/**` | `/auth/**` | `StripPrefix=2` | `usuarios-net:5002` |
| `/api/riesgo/capas/**` | `/capas/**` | `StripPrefix=2` | `riesgo-net:5001` |
| `/api/riesgo`, `/api/riesgo/simulacion` | `/riesgo`, `/riesgo/simulacion` | `StripPrefix=1` | `riesgo-net:5001` |
| `/api/reportes/**` y `/api/reportes` | `/reportes/**` y `/reportes` | `StripPrefix=1` | `reportes-spring:8081` |
| `/api/alertas/suscripciones/**` y `/api/alertas/suscripciones` | `/suscripciones/**` y `/suscripciones` | `StripPrefix=2` | `alertas-node:3000` |

La ruta de capas precede a la ruta general de riesgo. Los parámetros de consulta
se conservan. Registro, login, riesgo, capas y GET de reportes son públicos;
las operaciones protegidas se indican en OpenAPI. Ver la tabla y configuración
completas en [`docs/api.md`](../../docs/api.md) §1 y
[`docs/openapi.yaml`](../../docs/openapi.yaml).

## Dos obligaciones de seguridad

1. **Limpiar las cabeceras de identidad.** El Gateway elimina
   `X-Usuario-Id` y `X-Usuario-Rol` de **toda** petición entrante, antes de
   decidir si la ruta es pública y antes de inyectar las suyas. Solo las
   escribe a partir de un JWT validado. Los servicios internos no verifican
   la firma, así que sin esto cualquiera se haría pasar por `autoridad`.
2. **El secreto JWT es Base64 y se decodifica.** `Decoders.BASE64.decode(...)`,
   nunca `getBytes(UTF_8)`. Debe coincidir con `Convert.FromBase64String` de
   `usuarios-net`. Solo `HS256`.

Detalle y código de referencia en [`docs/api.md`](../../docs/api.md) §2.

## Variables de entorno
`PUERTO_GATEWAY`, `URL_RIESGO`, `URL_USUARIOS`, `URL_REPORTES`, `URL_ALERTAS`,
`JWT_SECRETO`, `JWT_EMISOR`, `JWT_AUDIENCIA`, `CORS_ORIGENES_PERMITIDOS`.
Ver [`.env.example`](../../.env.example).

## Estado
Solo estructura y contratos (ARC-001 / ARC-002). La implementación llega en BACK-001.
