# usuarios-net — Usuarios, autenticación y roles

| | |
|---|---|
| **Tecnología** | C# · ASP.NET Core 8 · EF Core · Npgsql · JWT (HS256) |
| **Responsabilidad** | Registro e inicio de sesión de ciudadanos y autoridades, hash de contraseñas y emisión del JWT que valida el Gateway. Único servicio que emite tokens. |
| **Puerto** | `5002` (host y contenedor) |
| **Base de datos** | PostgreSQL — base `usuarios` |
| **Responsable** | Esteban Larco ([@EMLarco](https://github.com/EMLarco)) · rama `dev-esteban` |
| **Issue** | [BACK-006 #11](https://github.com/Sahid-B/EcoHackaton-GestionRiesgos/issues/11) |

## Contratos
- **REST que expone** (ruta interna → ruta pública por el Gateway, según la tabla de traducción de `docs/api.md`):

  | Ruta interna | Ruta pública | Alcance |
  |---|---|---|
  | `POST /auth/registro` | `POST /api/usuarios/auth/registro` | mínimo (#11) |
  | `POST /auth/login` | `POST /api/usuarios/auth/login` | mínimo (#11) |
  | `GET /auth/yo` | `GET /api/usuarios/auth/yo` | **opcional** — propuesta de ARC-002, no obligatoria |
  | `GET /salud` | — (no se publica) | mínimo (#3) |

  Detalle en [`docs/api.md`](../../docs/api.md) §1.2 y §5.
- **JWT:** este servicio **emite** el token. `JWT_SECRETO` es Base64 y se
  decodifica con `Convert.FromBase64String` (nunca `Encoding.UTF8.GetBytes`),
  algoritmo `HS256`. Debe coincidir con el Gateway: ver
  [`docs/api.md`](../../docs/api.md) §2.2.
- **Formato del JWT** (claims `sub`, `rol`, `iss`, `aud`, `exp`): sección *Autenticación* de [`docs/api.md`](../../docs/api.md). El Gateway valida con el mismo `JWT_SECRETO`.
- No publica ni consume eventos.

## Variables de entorno
`PUERTO_USUARIOS`, `USUARIOS_CONNECTION_STRING`, `JWT_SECRETO`, `JWT_EMISOR`,
`JWT_AUDIENCIA`, `JWT_MINUTOS_EXPIRACION`.

## Implementación (BACK-006 #11)
- Código en `src/Usuarios.Api` (API mínima + Npgsql); pruebas en `tests/Usuarios.Tests`.
- **Contraseñas:** PBKDF2-SHA256, 600 000 iteraciones, sal aleatoria de 16 bytes
  (`Contrasenas.cs`). Nunca se guardan ni se registran en claro.
- **JWT:** HS256 con `Convert.FromBase64String(JWT_SECRETO)`; el servicio no
  arranca si el secreto no es Base64 o tiene menos de 32 bytes. Una prueba
  verifica la firma con HMAC independiente, igual que el Gateway.
- **Correo:** se guarda en minúsculas y sin espacios; es único.
- **Fuerza bruta:** 5 fallos seguidos de un correo → `429` durante 15 min
  (en memoria). El login tarda lo mismo exista o no el correo.
- Errores: `400 solicitud_invalida`, `401 credenciales_invalidas`,
  `409 correo_duplicado`, `422 valor_no_aceptable` (ciudad o `rol` ≠ `ciudadano`),
  `429 demasiadas_peticiones`.

### Base de datos
`db/01_esquema.sql` (idempotente). Con volumen nuevo, `docker compose up postgres`
lo ejecuta solo; con volumen existente:
```bash
docker compose exec -T postgres psql -U usuarios_app -d usuarios -v ON_ERROR_STOP=1 < services/usuarios-net/db/01_esquema.sql
```

### Cuentas `autoridad`
El registro público solo crea `ciudadano`. Para la demo, registra la cuenta
normalmente y promuévela a mano (no hay contraseñas de demo en el repositorio):
```bash
docker compose exec postgres psql -U usuarios_app -d usuarios -c "UPDATE usuarios SET rol = 'autoridad' WHERE correo = 'autoridad@example.com'"
```

### Ejecutar

Desde la raíz, con `.env` preparado:

```sh
docker compose up -d --build usuarios-net
```

El contenedor espera PostgreSQL saludable y `postgres-init` terminado, incluso con
volúmenes existentes. Ejecuta sin privilegios, limita memoria a 256 MB y expone salud
en el puerto 5002. El JWT usa las mismas variables que el Gateway. Prueba reproducible:
[integración Docker](../../docs/integracion.md).

Para ejecutar desde el IDE:
```bash
cd services/usuarios-net
dotnet test
USUARIOS_CONNECTION_STRING="Host=localhost;Port=5433;Database=usuarios;Username=usuarios_app;Password=..." \
JWT_SECRETO="$(openssl rand -base64 48)" dotnet run --project src/Usuarios.Api   # http://localhost:5002
```
