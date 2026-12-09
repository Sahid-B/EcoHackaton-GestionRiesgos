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

## Estado
Solo estructura y contratos (ARC-001 / ARC-002). La implementación llega en BACK-006.
