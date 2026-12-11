# API REST — AlertaBarrio EC (ARC-002)

Documento legible de los endpoints. La **fuente de verdad ejecutable** es
[`openapi.yaml`](openapi.yaml): si los dos difieren, manda el YAML y este
documento se corrige. Aquí se explica lo que un YAML no puede expresar: la
traducción del Gateway, la autenticación entre dos lenguajes y las reglas de
negocio.

- Tipos, unidades, fechas, identificadores y enumeraciones: [`convenciones.md`](convenciones.md)
- Eventos asíncronos: [`eventos.md`](eventos.md)
- Contrato gRPC Reportes → IA: [`../proto/ia.proto`](../proto/ia.proto)
- Ejemplos de cuerpos reales: [`ejemplos/rest/`](ejemplos/rest/)
- Decisiones abiertas: [`decisiones-pendientes.md`](decisiones-pendientes.md)

---

## 1. Rutas: públicas e internas

### 1.1 Contrato público y traducción del Gateway

El Gateway (`gateway-spring`, puerto 8080) conserva los cuatro prefijos de
BACK-001 (#4): `/api/usuarios`, `/api/riesgo`, `/api/reportes` y `/api/alertas`.
Cada servicio conserva las rutas internas de sus propios issues. La traducción
se configura por ruta; un prefijo público no obliga a cambiar un controlador.

Base pública: `http://localhost:8080/api`. `openapi.yaml` describe solo esa
API pública; cada operación declara su destino en `x-ruta-interna`.

| Método | Ruta pública (Gateway `:8080`) | Servicio destino | Ruta interna | Token | Issue |
|---|---|---|---|---|---|
| POST | `/api/usuarios/auth/registro` | `usuarios-net:5002` | `/auth/registro` | no | #11 |
| POST | `/api/usuarios/auth/login` | `usuarios-net:5002` | `/auth/login` | no | #11 |
| GET | `/api/usuarios/auth/yo` | `usuarios-net:5002` | `/auth/yo` | sí | opcional |
| GET | `/api/riesgo?lat=&lon=` | `riesgo-net:5001` | `/riesgo?lat=&lon=` | no | #8 |
| GET | `/api/riesgo/capas/{ciudad}/{tipo}` | `riesgo-net:5001` | `/capas/{ciudad}/{tipo}` | no | #9 |
| POST | `/api/riesgo/simulacion` | `riesgo-net:5001` | `/riesgo/simulacion` | no | opcional |
| POST | `/api/reportes` | `reportes-spring:8081` | `/reportes` | sí | #5 |
| GET | `/api/reportes` | `reportes-spring:8081` | `/reportes` | no | #5 |
| GET | `/api/reportes/{id}` | `reportes-spring:8081` | `/reportes/{id}` | no | opcional |
| GET | `/api/reportes/{id}/foto` | `reportes-spring:8081` | `/reportes/{id}/foto` | no | #5 |
| PATCH | `/api/reportes/{id}/estado` | `reportes-spring:8081` | `/reportes/{id}/estado` | sí (autoridad) | opcional |
| POST | `/api/alertas/suscripciones` | `alertas-node:3000` | `/suscripciones` | sí | #21 |
| GET | `/api/alertas/suscripciones/yo` | `alertas-node:3000` | `/suscripciones/yo` | sí | opcional |
| DELETE | `/api/alertas/suscripciones/{id}` | `alertas-node:3000` | `/suscripciones/{id}` | sí | opcional |

### 1.2 Configuración de referencia

`StripPrefix=2` elimina `/api/usuarios`, `/api/alertas` o `/api/riesgo` en la
ruta de capas. `StripPrefix=1` elimina solo `/api` en riesgo y reportes.
**La ruta específica de capas debe preceder a la ruta general de riesgo.**
Los parámetros de consulta se conservan en todos los casos.

```yaml
spring:
  cloud:
    gateway:
      routes:
        - id: usuarios
          uri: http://usuarios-net:5002
          predicates: [ "Path=/api/usuarios/**" ]
          filters: [ "StripPrefix=2" ]
        - id: riesgo-capas
          uri: http://riesgo-net:5001
          predicates: [ "Path=/api/riesgo/capas/**" ]
          filters: [ "StripPrefix=2" ]
        - id: riesgo
          uri: http://riesgo-net:5001
          predicates: [ "Path=/api/riesgo,/api/riesgo/**" ]
          filters: [ "StripPrefix=1" ]
        - id: reportes
          uri: http://reportes-spring:8081
          predicates: [ "Path=/api/reportes,/api/reportes/**" ]
          filters: [ "StripPrefix=1" ]
        - id: alertas
          uri: http://alertas-node:3000
          predicates: [ "Path=/api/alertas/**" ]
          filters: [ "StripPrefix=2" ]
```

### 1.3 Ejemplo de capas (issue #9)

```text
cliente  -> GET /api/riesgo/capas/guayaquil/inundacion?nivel_minimo=naranja
Gateway  -> GET http://riesgo-net:5001/capas/guayaquil/inundacion?nivel_minimo=naranja
```

Esto cumple tanto el prefijo público `/api/riesgo` de #4 como la ruta interna
`GET /capas/{ciudad}/{tipo}` de #9, sin cambiar las rutas de Esteban.

### 1.4 `GET /salud`

Cada servicio expone `GET /salud` en su raíz interna (por ejemplo,
`http://reportes-spring:8081/salud`). El Gateway expone su propia salud en
`http://localhost:8080/salud`, fuera de `/api`. Estos endpoints de operación
se usan en OPS-001 (#3); no forman parte de la API pública de OpenAPI.

```json
{ "estado": "ok", "servicio": "reportes-spring", "version": "1.0.0" }
```

---

## 2. Autenticación

### 2.1 Reparto de responsabilidades

| Pieza | Quién | Qué hace |
|---|---|---|
| `usuarios-net` (.NET 8) | Esteban | **Emite** el JWT en `/auth/registro` y `/auth/login`. |
| `gateway-spring` (Java 21) | Jhonny | **Valida** el JWT en cada petición protegida. |
| Servicios internos | cada autor | **Confían** en las cabeceras que inyecta el Gateway. No vuelven a verificar la firma. |

Por eso los puertos internos **no deben publicarse** fuera de la red de Docker
Compose: un servicio interno acepta `X-Usuario-Id` sin comprobar nada.

### 2.2 El secreto compartido: representación exacta

Éste es el punto donde Java y .NET se desincronizan en silencio, así que queda
fijado sin ambigüedad:

* `JWT_SECRETO` es **una cadena Base64 estándar** (alfabeto RFC 4648, con `+`
  y `/`, con relleno `=`). Lo que viaja en `.env` es texto Base64; no son
  bytes crudos ni hexadecimal ni una frase de paso.
* **Los dos extremos decodifican Base64 antes de firmar o verificar.** La clave
  HMAC son los **bytes decodificados**, nunca los bytes ASCII/UTF-8 de la
  cadena.
* Los bytes decodificados deben ser **≥ 32** (256 bits), mínimo de HS256.
  Generación: `openssl rand -base64 48` → 48 bytes decodificados.
* Algoritmo **`HS256` y solo `HS256`**. El validador rechaza explícitamente
  cualquier otro `alg`, incluido `none`.

.NET (emisor), `usuarios-net`:

```csharp
// Convert.FromBase64String DECODIFICA. No uses Encoding.UTF8.GetBytes.
var clave = new SymmetricSecurityKey(
    Convert.FromBase64String(config["JWT_SECRETO"]!));
var credenciales = new SigningCredentials(clave, SecurityAlgorithms.HmacSha256);
```

Java (validador), `gateway-spring`:

```java
// Decoders.BASE64 DECODIFICA. No uses secreto.getBytes(UTF_8).
SecretKey clave = Keys.hmacShaKeyFor(
        Decoders.BASE64.decode(System.getenv("JWT_SECRETO")));

Jws<Claims> jws = Jwts.parser()
        .verifyWith(clave)
        .sig().clear().add(Jwts.SIG.HS256).and()   // solo HS256
        .requireIssuer(System.getenv("JWT_EMISOR"))
        .requireAudience(System.getenv("JWT_AUDIENCIA"))
        .build()
        .parseSignedClaims(token);
```

**Comprobación cruzada obligatoria antes de integrar** (QA-001, #22): Esteban
emite un token con `usuarios-net` y Jhonny lo valida en el Gateway. Si uno de
los dos aplica `UTF8.GetBytes` / `getBytes()` sobre la cadena Base64, el token
se emite correctamente y se rechaza siempre, sin ningún error de
configuración visible: la firma simplemente no coincide.

### 2.3 Claims

| Claim | Tipo | Contenido |
|---|---|---|
| `sub` | string (UUID v4) | `usuario_id` |
| `correo` | string | correo del usuario |
| `rol` | string | `ciudadano` \| `autoridad` |
| `iss` | string | `JWT_EMISOR` (`alertabarrio-usuarios`) |
| `aud` | string | `JWT_AUDIENCIA` (`alertabarrio-api`) |
| `iat` | number | emisión, segundos Unix |
| `exp` | number | caducidad, `iat + JWT_MINUTOS_EXPIRACION * 60` (120 min) |

No hay *refresh token*: al caducar, se vuelve a iniciar sesión. Decisión
consciente para el hackatón (D11).

### 2.4 Cabeceras internas: el Gateway las reescribe, nunca las reenvía

Tras validar el token, el Gateway añade a la petición interna:

| Cabecera | Valor |
|---|---|
| `X-Usuario-Id` | el claim `sub` del token validado |
| `X-Usuario-Rol` | el claim `rol` del token validado |
| `X-Correlacion-Id` | UUID v4 por petición, para trazar logs y eventos |

**Regla de seguridad, obligatoria:** el Gateway **elimina `X-Usuario-Id` y
`X-Usuario-Rol` de toda petición entrante**, en cualquier combinación de
mayúsculas y minúsculas y aunque lleguen repetidas, **antes** de decidir si la
ruta es pública o protegida y **antes** de inyectar las suyas. Solo las
escribe si el JWT se validó correctamente.

Sin esto, cualquiera podría enviar:

```http
POST /api/reportes HTTP/1.1
X-Usuario-Rol: autoridad
X-Usuario-Id: 00000000-0000-4000-8000-000000000000
```

y los servicios internos lo creerían, porque por diseño no verifican la firma.
Eso convertiría toda la autenticación en decorativa.

Consecuencias concretas:

* En una **ruta pública** (`/api/riesgo`, `/api/riesgo/capas/**`, `GET /api/reportes`)
  las dos cabeceras llegan al servicio **ausentes**, nunca con el valor que
  puso el cliente.
* En una ruta protegida sin token válido, el Gateway responde `401` y no
  reenvía nada.
* `X-Correlacion-Id` **sí** se respeta si el cliente lo envía con formato UUID
  v4 válido; si falta o está mal formado, el Gateway genera uno. No es una
  cabecera de confianza: solo sirve para correlacionar logs.

Implementación en el Gateway, como `WebFilter` que corre **antes** de Spring
Security. Un `GlobalFilter` de Spring Cloud Gateway corre después de la cadena
de seguridad, por lo que la limpieza previa debe hacerse en un `WebFilter`:

```java
@Bean
@Order(Ordered.HIGHEST_PRECEDENCE)   // antes del filtro de autenticacion
WebFilter limpiarCabecerasDeIdentidad() {
    return (intercambio, cadena) -> cadena.filter(
        intercambio.mutate().request(r -> r.headers(h -> {
            h.remove("X-Usuario-Id");    // HttpHeaders ignora mayusculas
            h.remove("X-Usuario-Rol");
        })).build());
}
```

Prueba que debe existir en QA-001 (#22): enviar `GET /api/reportes` con
`X-Usuario-Rol: autoridad` y sin token, y comprobar que `reportes-spring`
recibe la peticion **sin** esa cabecera.

---

## 3. Reglas de negocio que el OpenAPI no expresa

### 3.1 Confirmación de un reporte

Un reporte nace con `estado: "pendiente"` y `clasificacion: null`. Después,
`reportes-spring` llama por gRPC a `ia-python` (ver
[`../proto/ia.proto`](../proto/ia.proto)).

**El reporte pasa a `confirmado` y se publica `reporte_confirmado` solo si se
cumplen las CUATRO condiciones:**

1. La llamada gRPC terminó con estado `OK` (ni `DEADLINE_EXCEEDED`, ni
   `UNAVAILABLE`, ni `INVALID_ARGUMENT`, ni ningún otro).
2. `ClasificarRespuesta.supera_umbral == true`, es decir
   `confianza >= IA_CONFIANZA_MINIMA` (0.55 por defecto).
3. `ClasificarRespuesta.clase` **no** es `CLASE_OTRO` **ni**
   `CLASE_NO_ESPECIFICADA`.
4. `ClasificarRespuesta.detecciones` **no está vacío**.

**En cualquier otro caso el reporte se queda en `pendiente`, con
`clasificacion: null`, y NO se publica ningún evento.** Tabla exhaustiva:

| Resultado de la IA | `estado` | `clasificacion` | ¿Evento `reporte_confirmado`? |
|---|---|---|---|
| `OK`, clase concreta, `supera_umbral=true`, ≥1 detección | `confirmado` | objeto | **sí** |
| `OK`, clase concreta, `supera_umbral=false` | `pendiente` | `null` | **no** |
| `OK`, `clase = CLASE_OTRO` (con cualquier confianza) | `pendiente` | `null` | **no** |
| `OK`, `clase = CLASE_NO_ESPECIFICADA` | `pendiente` | `null` | **no** |
| `OK`, `detecciones` vacío | `pendiente` | `null` | **no** |
| error gRPC, timeout, servicio caído | `pendiente` | `null` | **no** |
| respuesta con campos que no se reconocen | `pendiente` | `null` | **no** |

Fundamento: **un peligro no se da por confirmado por omisión.** `otro` es
precisamente la salida que usa el modelo cuando la foto no muestra ninguna de
las clases conocidas; tratarla como confirmación convertiría cualquier foto
borrosa en una alerta de Telegram a todo un barrio. Lo mismo con «cero
detecciones»: es ausencia de evidencia, no evidencia de peligro.

`supera_umbral == true` **no es suficiente por sí solo**. El servidor de IA
debe poner `supera_umbral = false` cuando la clase es `CLASE_OTRO` o
`CLASE_NO_ESPECIFICADA`, pero `reportes-spring` **no depende de que lo haga** y
comprueba las cuatro condiciones por su cuenta. Es redundancia deliberada, del
lado que toma la decisión.

Un reporte `pendiente` tiene dos salidas: una autoridad lo revisa con
`PATCH /api/reportes/{id}/estado` (opcional, §5.2), o se queda sin confirmar.
Nunca se pierde: la respuesta al ciudadano es `201` en todos los casos y la
foto queda guardada.

### 3.2 Timeout y reintentos de la llamada gRPC

* Deadline: `REPORTES_TIMEOUT_IA_MS` (3000 ms por defecto).
* **Cero reintentos automáticos.** El ciudadano está esperando con el móvil en
  la mano: es mejor un `201` rápido con `estado: "pendiente"` que una espera de
  9 s. El reintento, si se quiere, es trabajo de la autoridad vía `PATCH`.
* El fallo se registra en el log con el `X-Correlacion-Id` de la petición.

### 3.3 Fuera de cobertura

El proyecto cubre cinco ciudades ([`convenciones.md`](convenciones.md) §5). Una
coordenada fuera del rectángulo `lat ∈ [-5.2, 1.5]`, `lon ∈ [-81.2, -75.0]` se
rechaza con `422` y `codigo: "fuera_de_cobertura"`.

### 3.4 `marea_m` en ciudades sin costa

`santo-domingo` y `babahoyo` no tienen costa: `factores.marea_m` es **`null`**,
nunca `0`. Un `0` significaría «marea medida en cero metros». Igual en el
evento `lluvia_extrema`.

---

### 3.5 Confirmación de suscripciones de Telegram (ALERT-001)

El POST mantiene `SuscripcionPeticion` y devuelve 201 con los campos opcionales
`activa` y `enlace_telegram`. Para un chat no vinculado crea una solicitud pendiente
que caduca en 15 minutos. El ciudadano abre el enlace desde ese chat privado y confirma
en el bot; conocer `chat_id` no demuestra su propiedad. La PWA debe mostrar el enlace
y no anunciar alertas activas antes de confirmar. Una vez vinculado, la misma cuenta
puede reemplazar su punto; otra cuenta recibe 403. El usuario procede de las cabeceras
del Gateway y nunca del cuerpo. `/baja` cancela alertas; `/desvincular` elimina también
la asociación con la cuenta. Detalles en el [servicio](../services/alertas-node/README.md).

## 4. Errores: `application/problem+json`

Todo error devuelve `Content-Type: application/problem+json` con el cuerpo del
**RFC 9457**, usando sus **nombres estándar**:

| Campo | Origen | Obligatorio | Contenido |
|---|---|---|---|
| `type` | RFC 9457 | no | URI que identifica el tipo de problema. Por omisión `about:blank`. |
| `title` | RFC 9457 | **sí** | Resumen corto del tipo de problema. |
| `status` | RFC 9457 | **sí** | Código HTTP, repetido en el cuerpo. |
| `detail` | RFC 9457 | **sí** | Explicación de esta ocurrencia. Apta para mostrar al usuario. |
| `instance` | RFC 9457 | no | URI de la petición que falló. |
| `codigo` | **extensión nuestra** | **sí** | Código estable en `snake_case`. |
| `ocurrido_en` | **extensión nuestra** | **sí** | ISO-8601 UTC con milisegundos y `Z`. |
| `errores` | **extensión nuestra** | no | Lista `{campo, mensaje}` de errores de validación. |

El RFC permite miembros de extensión, así que `codigo`, `ocurrido_en` y
`errores` son válidos tal cual. **Los clientes comparan `codigo`, no `detail`:**
`detail` es prosa y puede cambiar de redacción sin aviso.

> **Cambio respecto a la primera versión del contrato:** antes se usaban
> `mensaje` y `detalle` en lugar de `title` y `detail`. Ya no son válidos.
> `tools/validar_instancias.py` incluye un caso negativo que rechaza el cuerpo
> antiguo, para que la regresión no pase inadvertida.

Ejemplo completo
([`ejemplos/rest/error_no_encontrado.json`](ejemplos/rest/error_no_encontrado.json)):

```json
{
  "type": "https://alertabarrio.ec/errores/no_encontrado",
  "title": "No encontrado",
  "status": 404,
  "detail": "No existe un reporte con ese identificador.",
  "instance": "/api/reportes/7c9e6679-7425-40de-944b-e07fc1f90ae7",
  "codigo": "no_encontrado",
  "ocurrido_en": "2026-12-08T14:35:02.418Z"
}
```

Con errores de validación:

```json
{
  "type": "https://alertabarrio.ec/errores/solicitud_invalida",
  "title": "Solicitud inválida",
  "status": 400,
  "detail": "Falta el parámetro obligatorio lat.",
  "instance": "/api/riesgo",
  "codigo": "solicitud_invalida",
  "ocurrido_en": "2026-12-08T14:35:02.418Z",
  "errores": [
    { "campo": "lat", "mensaje": "Es obligatorio." }
  ]
}
```

### 4.1 Catálogo de `codigo`

| `codigo` | `status` | `title` | Cuándo |
|---|---|---|---|
| `solicitud_invalida` | 400 | Solicitud inválida | Falta un campo o el tipo no cuadra. |
| `credenciales_invalidas` | 401 | No autenticado | Correo o contraseña incorrectos. |
| `no_autenticado` | 401 | No autenticado | Falta el token, está mal formado o caducó. |
| `rol_insuficiente` | 403 | Prohibido | El rol no permite la operación. |
| `no_encontrado` | 404 | No encontrado | El recurso no existe. |
| `correo_duplicado` | 409 | Conflicto | El correo ya está registrado. |
| `foto_demasiado_grande` | 413 | Contenido demasiado grande | Supera `REPORTES_TAMANO_MAXIMO_FOTO_MB`. |
| `formato_no_admitido` | 415 | Tipo de contenido no admitido | La foto no es JPEG ni PNG. |
| `fuera_de_cobertura` | 422 | No procesable | Coordenada fuera de las cinco ciudades. |
| `valor_no_aceptable` | 422 | No procesable | Valor fuera de rango o enum desconocido. |
| `demasiadas_peticiones` | 429 | Demasiadas peticiones | Límite de intentos superado. |
| `error_interno` | 500 | Error interno | Cualquier fallo no previsto. |

`type` se forma como `https://alertabarrio.ec/errores/{codigo}`. La URI no
necesita resolver a una página real: el RFC solo pide que identifique el tipo.

### 4.2 Lo que un error nunca debe contener

Ni *stack traces*, ni SQL, ni rutas del sistema de ficheros, ni el valor de
`JWT_SECRETO`, ni el hash de una contraseña. `detail` se escribe pensando en
que lo leerá un ciudadano.

---

## 5. Contrato mínimo y endpoints opcionales

Esta separación existe para que ARC-002 **no cree trabajo nuevo** para nadie.
Cada operación de `openapi.yaml` lleva la extensión `x-alcance` con el valor
`minimo` u `opcional`.

### 5.1 Contrato mínimo — obligatorio

Lo pide un issue y otro servicio o el frontend depende de él:

| Operación | Issue | Dueño |
|---|---|---|
| `POST /api/usuarios/auth/registro` | #11 | Esteban |
| `POST /api/usuarios/auth/login` | #11 | Esteban |
| `GET /api/riesgo?lat=&lon=` | #8 | Esteban |
| `GET /api/riesgo/capas/{ciudad}/{tipo}` | #9 | Esteban |
| `POST /api/reportes` | #5 | Jhonny |
| `GET /api/reportes` | #5 | Jhonny |
| `GET /api/reportes/{id}/foto` | #5 | Jhonny |
| `POST /api/alertas/suscripciones` | #21 | Andy |
| `GET /salud` en cada servicio | #3 | cada autor |
| `rpc Clasificar` | #15 | Sahid |

### 5.2 Opcionales — propuestas, no obligaciones

Estas operaciones **las añadí yo** al redactar el contrato. **Ningún issue las
pide y nadie debe implementarlas por el hecho de que estén escritas aquí.** Si
no existen, el sistema funciona:

| Operación | Dueño si se hace | Si no se implementa |
|---|---|---|
| `GET /api/usuarios/auth/yo` | Esteban | La PWA lee el `rol` del propio JWT. |
| `POST /api/riesgo/simulacion` | Esteban | El deslizador de FRONT-003 (#19) queda como demo visual. |
| `GET /api/reportes/{id}` | Jhonny | Se usa el listado, que ya trae el reporte completo. |
| `PATCH /api/reportes/{id}/estado` | Jhonny | Los reportes `pendiente` se quedan así. |
| `GET /api/alertas/suscripciones/yo` | Andy | La PWA no muestra el estado de suscripción. |
| `DELETE /api/alertas/suscripciones/{id}` | Andy | La baja se hace desde el bot de Telegram. |
| `rpc ClasificarLote` | Sahid | Se clasifica de una en una. |
| `rpc Salud` (gRPC) | Sahid | Se usa el `GET /salud` HTTP de `ia-python`. |

Las dos que caen en mi propio servicio (`GET /reportes/{id}` y
`PATCH /reportes/{id}/estado`) las asumo yo.

Quien decida no implementar una opcional **no tiene que avisar ni
justificarlo**: basta con no hacerla. Lo que sí conviene avisar es lo
contrario: si alguien **sí** la implementa, que lo diga para que el frontend
pueda usarla.

---

## 6. Reglas transversales

1. **El frontend solo habla con el Gateway.** Nunca con `:5001`, `:8081`,
   `:3000` ni `:5002` directamente.
2. **`snake_case` en español** en todos los campos JSON.
3. **Fechas** ISO-8601 UTC con milisegundos y `Z`: `2026-12-08T14:35:02.418Z`.
4. **Coordenadas** `{lat, lon}` en JSON; `[lon, lat]` solo dentro de GeoJSON.
5. **Confianza** como fracción `0.0`–`1.0`, nunca porcentaje.
6. **Identificadores** UUID v4 en minúsculas. `chat_id` de Telegram como
   **cadena** (supera 2^53).
7. **Campos nulos presentes.** Si un campo es obligatorio y no hay valor, se
   envía con `null`; no se omite la clave. Así el cliente distingue «sin
   valor» de «el servidor no implementa ese campo».
8. **CORS** solo en el Gateway, con origen `http://localhost:5173` en
   desarrollo.
9. **Tolerancia a campos desconocidos.** Un cliente ignora las claves que no
   conoce en lugar de fallar; así se puede añadir un campo sin romper nada.

---

## 7. Cómo validar que tu servicio cumple

```bash
# 1. El documento OpenAPI es valido  (pip install openapi-spec-validator)
python -m openapi_spec_validator docs/openapi.yaml

# 2. Los ejemplos cumplen los esquemas de verdad, casos nulos incluidos
#    (pip install pyyaml jsonschema)
python tools/validar_instancias.py

# 3. Estructura y coherencia de openapi.yaml + ia.proto
python tools/validar_contratos.py

# 4. Ejemplos de eventos y reglas del proyecto (solo biblioteca estandar)
python tools/validar_ejemplos.py

# 5. El proto compila de verdad  (pip install grpcio-tools)
mkdir -p gen && python -m grpc_tools.protoc -I proto \
    --python_out=gen --grpc_python_out=gen proto/ia.proto
```

Los pasos 1, 2 y 5 son los que de verdad detectan un contrato roto. Los pasos
3 y 4 solo necesitan Python, para quien no quiera instalar dependencias.


## Orientación de evacuación (FRONT-005, nivel 1)

La consulta existente de riesgo conserva su contrato y el radio de 15 km del
punto seguro. La PWA abre Google Maps a pie con el destino recibido. Solo añade
origen cuando el usuario dio GPS o coordenadas; elegir el centro de una ciudad
no se presenta como ubicación personal. Las consultas antiguas abren solo destino.

Se guardan punto, origen elegido y enlace en IndexedDB junto a la consulta.
La aplicación precacheada muestra el botón incluso después de recargar sin red.
Google Maps necesita su propia aplicación o conexión y mapas descargados.
El enlace externo no incorpora los obstáculos de AlertaBarrio.

La línea punteada representa dirección y distancia geodésica, nunca una ruta
verificada. Se buscan reportes confirmados de vía bloqueada y polígonos rojos
a 300 m del segmento, incluidos extremos. Se revisan las tres capas aunque
estén ocultas, y se informa si falla una fuente o se trunca la lista de reportes.
La ausencia de advertencia no confirma que se pueda pasar.

Las capturas en `docs/capturas/front005/` usan datos de prueba del contrato,
un bloqueo simulado y cartografía esquemática de prueba; no representan un incidente real.

## Ruta calculada opcional (FRONT-005, nivel 2)

GET `/api/riesgo/ruta-evacuacion?lat=&lon=` se traduce a Riesgo
`/riesgo/ruta-evacuacion`, público, solo GET. Devuelve `application/geo+json`:
Feature con LineString `[lon,lat]`, distancia en metros, tiempo a 4,5 km/h,
aristas excluidas, fecha de la red, metros de acceso no verificados, identificador
del punto seguro y advertencia orientativa. La consulta de riesgo original no cambia.
404 `sin_punto_seguro` significa que no existe destino en 15 km. 422
`ruta_no_disponible` significa que falta grafo, recorrido o información suficiente;
400 indica coordenadas inválidas. Todos los errores son problem+json.

Riesgo obtiene las zonas rojas de PostGIS y las vías bloqueadas confirmadas de
la proyección pública de Reportes. Si hay más de 100 registros, rechaza el cálculo
en vez de ignorar bloqueos. No se abre al público el POST interno de `rutas-python`.
La regla general existente del Gateway traduce la ruta y su lista de acceso
autoriza explícitamente el nuevo GET.

Preparación local (consulta [D17](decisiones-pendientes.md#d17--recorridos-orientativos-con-grafo-peatonal-osmnx)):

```bash
python -m pip install -r scripts/requirements-red-vial.txt
python scripts/descargar_red_vial.py --ciudad san-vicente
# Repetir por ciudad, o --ciudad todas. Revisar y renovar la instantánea.
docker compose up -d --build rutas-python riesgo-net gateway-spring frontend
```

Los grafos se montan en solo lectura. La cobertura por defecto es de 16 km
alrededor del centro; no implica cobertura completa de todo el cantón. Ver
`services/rutas-python/README.md` para pruebas, límites y actualización.

## Pronosticos y puntos ciudadanos

- GET `/api/monitoreo/pronosticos/{ciudad}` -> Monitoreo `/pronosticos/{ciudad}`.
  Solo lectura publica; no expone `/simular`. Redis conserva los datos del monitor.
  Si faltan, caducan o la ventana horaria esta incompleta se informa el error; no se
  sustituyen por lluvia cero.
- GET `/api/reportes/mapa?ciudad=...` -> Reportes `/reportes/mapa`. Ultimos 7 dias,
  hasta 100 registros mas recientes, excluye descartados. Proyeccion publica sin
  usuario, descripcion libre ni foto. Incluye categoria, tipo, coordenadas y estado.
- POST `/api/reportes` acepta categoria opcional `peligro` (defecto), `via_bloqueada`
  o `ayuda`. Mantiene foto, sesion y coordenadas obligatorias. Ayuda y vias bloqueadas
  requieren revision; no se confirman automaticamente por una clasificacion de foto.
  Los documentos anteriores se leen con categoria `peligro`.

La interfaz permite marcar el terreno y trasladar las coordenadas al formulario.
El punto solo se publica tras enviar el formulario y guardarse en MongoDB. La lista
se actualiza por ciudad y cada minuto mientras el mapa esta abierto. Una solicitud
de ayuda no confirma un despacho de equipos.
# Laboratorio cuántico experimental (IA-002)

La extensión opcional usa `/laboratorio-api` en el mismo gateway, separado de
`/api`. Su contrato está en
[`laboratorio-cuantico-openapi.json`](laboratorio-cuantico-openapi.json), generado
desde FastAPI y verificado en las pruebas. Solo se exponen salud, simulación,
envío y consulta de trabajos. Las rutas del producto mantienen su contrato y JWT.

El envío requiere `X-Cuantico-Operador` (clave privada del laboratorio) y
`X-Solicitud-Id` (UUID de idempotencia), conservados por el gateway. La API key de
IBM permanece en el servidor. Simulación y consulta no consumen QPU.
Arranque y límites: [`laboratorio-cuantico.md`](laboratorio-cuantico.md).
## Tiempo reciente y deformación satelital en el mapa

- GET `/api/monitoreo/tiempo-actual/{ciudad}` delega en Monitoreo `/tiempo-actual/{ciudad}`. Es público y solo de lectura. Cada diez minutos el monitor consulta `current=precipitation,cloud_cover,weather_code` de Open-Meteo para el centro urbano. Redis conserva el dato durante treinta minutos; se rechazan datos incompletos, de otra ciudad, con más de treinta minutos o adelantados más de cinco minutos. El estado meteorológico no publica eventos ni modifica el semáforo.
- La precipitación se devuelve en `precipitacion_mm` durante el intervalo anterior a `medido_en`, cuya duración está en `intervalo_s`. No equivale a mm/h ni al acumulado de 24 horas. Incluye fuente, fecha de consulta, caducidad y `datos_modelados: true`. Error 422 para ciudad desconocida y 503 si no hay datos utilizables. No se sustituye un error por lluvia cero.
- GET `/api/riesgo/hundimientos/{ciudad}` consulta los indicadores ya cargados en PostGIS. Devuelve GeoJSON Point con ID, ciudad, `velocidad_mm_ano`, fuente y fecha declarada del producto. Los valores son indicadores de deformación, no socavones confirmados. Muestra hasta 2.000 puntos con mayor hundimiento estimado; `total`, `limite` y `truncado` hacen explícito el límite. Sin productos responde 200 con colección vacía; una ciudad desconocida da 422 problem+json.

Las zonas de riesgo, los reportes ciudadanos, el tiempo reciente, el pronóstico y el simulador son fuentes distintas. Una capa DEM indica susceptibilidad; una capa satelital es un análisis de sus imágenes; ninguna prueba por sí misma que esté ocurriendo un desastre. La fecha de carga de capa no es la fecha de un incidente.


## Incidentes con evidencia y estaciones observadas

Entrega local del 10 de diciembre de 2026. Contratos existentes conservados; nuevas rutas opcionales:

| Método y ruta pública | Acceso | Uso |
| --- | --- | --- |
| GET /api/reportes/incidentes?ciudad=...&pagina=1&incluir_resueltos=false | Público | Seguimiento sin ventana de antigüedad; 100 por página, total y hay_mas. |
| POST /api/reportes/incidentes | Autoridad | Registrar fuente, ubicación y observación; nace pendiente. Idempotente por evidencia y ubicación. |
| PATCH /api/reportes/{id}/seguimiento | Autoridad | Revisión humana, situación, nota, evidencia, fecha y actualizado_esperado; 409 si cambió. |
| GET /api/monitoreo/estaciones/{ciudad} | Público | Estaciones INAMHI y lluvia horaria puntual. |
| GET /api/monitoreo/incidentes-oficiales/{ciudad} | Público | Anegamientos/desbordamientos publicados por SNGR CZ4, con fecha y cobertura. |

POST /api/reportes admite además lugar (hasta 160 caracteres) y observado_en (ISO con zona). La PWA pide la fecha de observación. Los registros anteriores sin fecha se conservan como situación sin actualizar; no se inventa una fecha tomando la del servidor.

La nueva proyección pública no devuelve identidad, descripción privada ni responsables de la auditoría. Confirmación de IA, revisión humana y publicación en una fuente oficial se identifican por separado. La ausencia de puntos no confirma ausencia de peligro. Los incidentes resueltos se ocultan por defecto; los descartados no se publican. La revisión no cambia la geometría.

Los boletines y las lecturas meteorológicas no se transforman en extensiones inundadas. Una afectación vial en la fuente tampoco se transforma automáticamente en vía bloqueada. Detalle de fuentes, cobertura, antigüedad, pruebas y operaciones en [incidentes-actuales.md](incidentes-actuales.md).
