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
2. **El secreto JWT es Base64 y se decodifica.** `Base64.getDecoder().decode(...)`,
   nunca `getBytes(UTF_8)`. Debe coincidir con `Convert.FromBase64String` de
   `usuarios-net`. Solo `HS256`.

Detalle y código de referencia en [`docs/api.md`](../../docs/api.md) §2.

## Variables de entorno
`PUERTO_GATEWAY`, `URL_RIESGO`, `URL_USUARIOS`, `URL_REPORTES`, `URL_ALERTAS`,
`JWT_SECRETO`, `JWT_EMISOR`, `JWT_AUDIENCIA`, `CORS_ORIGENES_PERMITIDOS`,
`GATEWAY_CONEXION_TIMEOUT_MS` (2000), `GATEWAY_RESPUESTA_TIMEOUT_MS` (15000).
Ver [`.env.example`](../../.env.example).

## Ejecución y pruebas

Desde la raíz del repositorio:

```bash
python tools/preparar_entorno.py
docker compose up -d --build gateway-spring reportes-spring
curl http://localhost:8080/salud
curl http://localhost:8080/api/reportes
```

Para ejecutar las pruebas con Java 21 y Maven, sin Docker ni servicios externos:

```bash
cd services/gateway-spring
mvn -B verify
```

Las pruebas levantan backends HTTP locales temporales y verifican las rutas,
claims y algoritmos JWT, roles, limpieza de cabeceras, CORS, correlación,
conservación de los bytes del cuerpo y parámetros de consulta, errores y timeout.
Otra prueba contrasta la política con las 14 operaciones de `docs/openapi.yaml`.

Para ejecutar desde el IDE configura las variables de entorno explícitamente:
Spring no carga `.env` por sí mismo. Los destinos predeterminados fuera de
Docker son `localhost:5002`, `:5001`, `:8081` y `:3000`. Compose configura los
nombres de servicios internos. `/salud` verifica la vida del Gateway, sin
comprobar la disponibilidad de sus dependencias.

## Seguridad y límites de integración

El JWT debe incluir `sub` UUID v4, `rol` (`ciudadano` o `autoridad`), `iss`,
`aud`, `iat` y `exp`, con firma HS256 y clave decodificada de al menos 32 bytes.
Se permite un desfase de reloj de 30 segundos. Solo `autoridad` puede acceder
a la ruta opcional `PATCH /api/reportes/{id}/estado`; el Gateway no implementa
esa operación de negocio en Reportes. Los tokens inválidos en rutas públicas
no impiden la consulta ni generan identidad interna.

La limpieza de identidad, CORS y validación de rutas son `WebFilter` anteriores
a Spring Security. Tras validar el JWT, un `GlobalFilter` inyecta la identidad
y retira `Authorization` antes de reenviar la petición. No hay sesión ni
validación remota contra Usuarios.

CORS permite los orígenes configurados exactamente (por defecto
`http://localhost:5173` y `http://127.0.0.1:5173`), sin cookies. Preflight no
requiere token. La PWA puede leer `Location` y `X-Correlacion-Id`, también en
errores de autenticación. Se rechazan cabeceras internas en el preflight.

Las rutas y métodos ajenos al contrato no se publican. Los servicios internos
deben seguir aislados en la red `backend`; sus puertos locales son únicamente
para desarrollo. Un `503` de dependencia no revela host, excepción ni credenciales.

BACK-001 implementado. La comprobación con un JWT emitido por el servicio real
`usuarios-net` queda pendiente de BACK-006; las pruebas locales firman tokens
HS256 con el mismo contrato Base64, emisor y audiencia.
