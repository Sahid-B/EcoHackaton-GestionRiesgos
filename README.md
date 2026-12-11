<div align="center">

# Vylo

### Prevención y alerta temprana de inundaciones, socavones y deslaves, calle por calle

*"Información de riesgo, observaciones y reportes con sus fuentes y límites."*

[![CI · Compilar servicios](https://github.com/Sahid-B/EcoHackaton-GestionRiesgos/actions/workflows/ci.yml/badge.svg)](https://github.com/Sahid-B/EcoHackaton-GestionRiesgos/actions/workflows/ci.yml)
![PWA](https://img.shields.io/badge/PWA-instalable-1f4d3f)
![Java](https://img.shields.io/badge/Java-Spring_Boot_3-6DB33F?logo=springboot&logoColor=white)
![.NET](https://img.shields.io/badge/.NET-8-512BD4?logo=dotnet&logoColor=white)
![Python](https://img.shields.io/badge/Python-FastAPI-3776AB?logo=python&logoColor=white)
![Node](https://img.shields.io/badge/Node.js-Express-339933?logo=nodedotjs&logoColor=white)
![React](https://img.shields.io/badge/React-Vite-61DAFB?logo=react&logoColor=black)
![PostGIS](https://img.shields.io/badge/PostGIS-PostgreSQL-336791?logo=postgresql&logoColor=white)
![RabbitMQ](https://img.shields.io/badge/RabbitMQ-eventos-FF6600?logo=rabbitmq&logoColor=white)

**EcoHackaton 2026** · Costa ecuatoriana y Santo Domingo

[Problema](#problema) · [Solución](#solución) · [Arquitectura](#arquitectura) · [Estado](#estado-actual) · [Equipo](#equipo) · [Cómo ejecutar](#cómo-ejecutar) · [Flujo de trabajo](#ramas-y-flujo-de-trabajo)

</div>

---

## Problema

Las alertas oficiales cubren cantones o provincias enteras, pero el peligro ocurre **calle por calle**.

| Ciudad | Riesgo principal |
|:--|:--|
| **Guayaquil** | Lluvia + marea alta (aguaje), deslaves en cerros |
| **Santo Domingo** | Socavones por colectores colapsados y filtración |
| **Esmeraldas** | Desborde del río Esmeraldas y deslaves en lomas |
| **San Vicente (Manabí)** | Desborde de ríos y esteros |
| **Babahoyo** | Inundación por desborde de ríos (ciudad plana) |

## Solución

| | Qué hace |
|:--:|:--|
| **01** | **Datos satelitales** (Sentinel-1, InSAR, GFM) aportan indicadores de inundación y deformación que requieren interpretación y verificación. |
| **02** | **Análisis del terreno**: por dónde corre y dónde se acumula el agua. |
| **03** | **Gemelo digital 3D** (CesiumJS) con simulador: *"¿qué pasa si llueven 80 mm + marea alta?"* |
| **04** | **Reportes ciudadanos** con foto + GPS, clasificación de imagen y revisión humana separadas. |
| **05** | **Alertas tempranas** por Telegram con punto seguro y ruta de evacuación. |
| **06** | **Panel para autoridades** (municipio, bomberos, empresa de agua): modelo de negocio. |

## La PWA

Una sola app web que se instala en Android, iOS o PC desde el navegador, sin tienda de apps.

**Disponible**

- **Incidentes actuales reportados**: evidencia, fecha, revisión humana y seguimiento hasta resolución. Observaciones oficiales SNGR CZ4 en Santo Domingo y San Vicente; lluvia horaria puntual de estaciones INAMHI cercanas. La fuente oficial no acredita por sí sola vigencia actual. [Cobertura y límites](docs/incidentes-actuales.md).

- **Rutas de emergencia** (`/#rutas`): consulta alojamientos documentados de las cinco ciudades mediante GPS, un punto del mapa, coordenadas o un sector de referencia. Al solicitar el cálculo, FOSSGIS compara las distancias sobre la red peatonal de OpenStreetMap. Las fuentes de cada alojamiento incluyen informes históricos y no certifican apertura, cupo ni estado de las vías.
- **Reparto cuántico en Rutas de emergencia**: QAOA en el simulador local de Qiskit asigna tu grupo y dos grupos de referencia entre dos alojamientos conectados a la red peatonal. Puedes ajustar las plazas supuestas y consultar la ruta al destino asignado en el mismo mapa.
- **Rutas de referencia guardadas** (`/#laboratorio`): elige un sector del ensayo y pulsa **Guardar ruta de referencia**. En **Guardados** puedes consultar el trazado sin conexión, ver fechas y extremos, abrir indicaciones a pie o eliminarlo. Se conservan hasta 50 referencias en el navegador.
- **Laboratorio cuántico experimental**, dentro de Rutas de emergencia: compara el destino más cercano con el reparto QAOA/Qiskit usando distancias del catálogo y plazas supuestas; conserva los controles opcionales de IBM Quantum Open Plan. No demuestra ventaja cuántica. [Alcance y presentación](docs/laboratorio-cuantico.md).

- **Semáforo "¿Tu calle está en riesgo?"**: nivel, tipo de riesgo, mensaje y punto seguro más cercano, por GPS o coordenadas.
- **Funciona sin conexión**: últimas consultas, puntos seguros y rutas de referencia guardados en el dispositivo (IndexedDB). El mapa 3D y sus imágenes necesitan conexión; el trazado esquemático de Guardados no.
- **Orientación al punto seguro** (FRONT-005): enlace a pie en Google Maps, línea punteada y aviso de obstáculos cercanos. El enlace también queda guardado sin conexión.
- **Recorrido por calles opcional**: utiliza una red peatonal OSMnx descargada previamente y excluye obstáculos conocidos. Siempre orientativo; si falta la red o alguna fuente, conserva la dirección del nivel 1. Preparación y límites en [D17](docs/decisiones-pendientes.md#d17--recorridos-orientativos-con-grafo-peatonal-osmnx).
- **Reporte ciudadano** con foto de la cámara, ubicación GPS, tipo de peligro y descripción.
- **Alertas por Telegram** para el punto consultado.
- **Cuenta de ciudadano** (entrar / crear cuenta), necesaria para reportar y suscribirse.

**Planificado**

- Integraciones adicionales de fuentes oficiales de incidentes y umbrales hidrológicos validados.
- Notificaciones push.

> React · Vite · TypeScript · Tailwind CSS · `vite-plugin-pwa` (Workbox) · zod

---

## Arquitectura

Sistema **distribuido y heterogéneo**: 4 lenguajes, 4 motores de datos y 3 formas de comunicación.

```mermaid
flowchart TB
    U["Usuario<br/>PWA en celular / PC"] -->|HTTPS / REST| G["API Gateway<br/>Spring Cloud · Java"]

    G --> R["Riesgo<br/>.NET"]
    G --> US["Usuarios<br/>.NET"]
    G --> RE["Reportes<br/>Spring Boot"]
    G --> A["Alertas<br/>Node.js"]

    R --- PG[("PostGIS")]
    US --- PQ[("PostgreSQL")]
    RE --- MG[("MongoDB")]
    A --- RD[("Redis")]

    RE -->|gRPC| IA["IA de fotos<br/>Python · YOLO"]

    MQ{{"RabbitMQ<br/>eventos asíncronos"}}
    MO["Monitoreo<br/>Python · lluvia + marea"] --> MQ
    RE --> MQ
    MQ --> R
    R --> MQ
    MQ --> A
    A -->|avisos| T["Telegram"]

    SAT["Procesamiento satelital offline<br/>Python / Colab"] -.->|GeoJSON| PG
```

| | |
|:--|:--|
| **Lenguajes** | Java · C# · Python · JavaScript |
| **Datos** | PostGIS · PostgreSQL · MongoDB · Redis |
| **Comunicación** | REST · gRPC · mensajería con RabbitMQ |

### Microservicios

| Servicio | Tecnología | Base de datos | Comunicación | Responsable |
|:--|:--|:--|:--|:--|
| `gateway` | Java · Spring Cloud Gateway | — | REST + validación JWT | Jhonny Romero |
| `reportes` | Java · Spring Boot | MongoDB | REST, gRPC, RabbitMQ | Jhonny Romero |
| `riesgo` | C# · ASP.NET Core 8 + NetTopologySuite | PostgreSQL + PostGIS | REST, RabbitMQ | Esteban Larco |
| `usuarios` | C# · ASP.NET Core 8 | PostgreSQL | REST (emite JWT HS256) | Esteban Larco |
| `ia` | Python · FastAPI + YOLO | — | gRPC | Sahid Bosquez |
| `monitoreo` | Python · FastAPI + APScheduler | Redis | RabbitMQ | Sahid Bosquez |
| `alertas` | Node.js · Express + Telegram | Redis | RabbitMQ | Jhonny Romero |
| `frontend` | React + Vite (PWA) | IndexedDB | REST | Jhonny Romero (FRONT-001) · Esteban Larco (FRONT-004) · Andy Laglaguano (mapa 3D) |

---

## Estado actual

*Actualizado al 9 de diciembre de 2026.*

| Estado | Tareas |
|:--|:--|
| **Integrado** en `main` | ARC-001/002 · OPS-001/002 · BACK-001/002/003/004/005/006 · DB-001 · DATA-001 · notebook DATA-002 · FRONT-001/004 · ALERT-001 |
| **En esta rama, pendiente de revisión** | MON-001 Monitoreo · servidor gRPC de IA-001 · Docker de Riesgo y Usuarios |
| **Pendiente** | Modelo IA entrenado y evaluado · completar DATA-002 · DATA-003 Terreno · FRONT-002 Mapa 3D · FRONT-003 Simulador · QA-001/002 · demo y tag REL-001 |

> [!NOTE]
> IA sin pesos especializados responde `otro`, sin detecciones ni confirmación: los reportes permanecen pendientes. Alertas ya está integrado; Telegram requiere configurar un token local válido. El transporte de IA no acredita precisión del modelo.

---

## Equipo

| Integrante | GitHub | Rol | Rama |
|:--|:--|:--|:--|
| **Jhonny Joel Romero López** | [@joel1251](https://github.com/joel1251) | Arquitectura, DevOps (Docker), Gateway, Reportes y base PWA | `dev-jhonny` |
| **Sahid Bosquez** | [@Sahid-B](https://github.com/Sahid-B) | Datos satelitales, IA de fotos, Monitoreo, QA e integración | `dev-sahid` |
| **Esteban Larco** | [@EMLarco](https://github.com/EMLarco) | Backend .NET (Riesgo + PostGIS, Usuarios y seguridad) y pantalla de riesgo y reportes de la PWA | `dev-esteban` |
| **Andy Laglaguano** | [@andylaglaguano9-max](https://github.com/andylaglaguano9-max) | Frontend PWA: mapa 3D Cesium y simulador | `dev-andy` |

### Cronograma (8 al 10 de diciembre de 2026)

| Día | Jhonny | Esteban | Sahid | Andy |
|:--|:--|:--|:--|:--|
| **Mar 8** | ARC-001 Estructura base · ARC-002 Contratos · OPS-001 Docker Compose | DB-001 Esquema PostGIS · BACK-006 Usuarios | DATA-001 Inundaciones · DATA-002 InSAR | — |
| **Mié 9** | BACK-001 Gateway · BACK-002 Reportes · OPS-002 CI · FRONT-001 Base PWA | BACK-003 Riesgo · BACK-004 Capas GeoJSON · BACK-005 Consumidor | DATA-003 Terreno · IA-001 YOLO · MON-001 Monitoreo | FRONT-002 Mapa 3D · FRONT-003 Simulador · ALERT-001 Telegram |
| **Jue 10** | Apoyo a integración | FRONT-004 Riesgo + Reporte · Apoyo a integración | QA-001 Integración · REL-001 Demo y merge a main | QA-002 Pruebas PWA |

El detalle de cada tarea, su estado y sus dependencias está en el tablero de **Projects** del repositorio.

---

## Cómo ejecutar

**Requisitos:** Docker Desktop (contenedores Linux) y Python 3.11+ para las herramientas. .NET 8 SDK y Node.js 20+ se necesitan para desarrollo fuera de Docker.

### 1. Infraestructura y servicios en Docker

```bash
git clone https://github.com/Sahid-B/EcoHackaton-GestionRiesgos.git
cd EcoHackaton-GestionRiesgos
python tools/preparar_entorno.py
docker compose up -d
python tools/comprobar_infra.py
```

Levanta PostGIS, PostgreSQL, MongoDB, Redis y RabbitMQ, prepara las colas de eventos y arranca Reportes (8081), Gateway (8080), PWA (5173), Riesgo (5001), Usuarios (5002), Alertas (3000), Monitoreo (8001) e IA (HTTP 8000 y gRPC 50051). IA sin pesos funciona en modo degradado. Al crear los volúmenes por primera vez también ejecuta los esquemas SQL de Riesgo (`services/riesgo-net/db/`) y de Usuarios (`services/usuarios-net/db/`); con un volumen ya existente hay que ejecutarlos a mano (ver el README de cada servicio).

El mapa 3D queda en modo demo si no se configura `VITE_CESIUM_ION_TOKEN`.
Sin `TELEGRAM_BOT_TOKEN`, Alertas arranca en modo desactivado para no simular
entregas. El Gateway arranca aunque falte un backend y devuelve `503` al
solicitarlo. Las claves locales se generan en `.env`, que no se versiona; un
`.env` existente se conserva.

El Gateway arranca aunque falte un backend y devuelve `503` al solicitarlo. Las claves locales se generan en `.env`, que no se versiona; un `.env` existente se conserva.

### 2. Riesgo y Usuarios (.NET)

Ya se incluyen en Docker Compose. Las URLs internas por defecto apuntan a `riesgo-net:5001` y `usuarios-net:5002`.
Para desarrollo opcional desde el equipo, detener antes sus contenedores para liberar los puertos. Para que el Gateway alcance esas instancias locales, cambiar en `.env`:

```bash
URL_RIESGO=http://host.docker.internal:5001
URL_USUARIOS=http://host.docker.internal:5002
```

Recrea el Gateway con `docker compose up -d --force-recreate gateway-spring` y arranca cada servicio con las claves de tu `.env`:

```bash
# Riesgo: semáforo, capas y consumidor de eventos
cd services/riesgo-net
RIESGO_CONNECTION_STRING="Host=localhost;Port=5432;Database=riesgo;Username=riesgo_app;Password=<POSTGIS_PASSWORD>" \
RABBITMQ_URL="amqp://alertabarrio:<RABBITMQ_PASSWORD>@localhost:5672/%2F" \
dotnet run --project src/Riesgo.Api

# Usuarios: registro, login y JWT (mismo JWT_SECRETO que el Gateway)
cd services/usuarios-net
USUARIOS_CONNECTION_STRING="Host=localhost;Port=5433;Database=usuarios;Username=usuarios_app;Password=<POSTGRES_PASSWORD>" \
JWT_SECRETO="<JWT_SECRETO>" \
dotnet run --project src/Usuarios.Api
```

### 3. PWA en desarrollo

```bash
cd frontend
npm ci
npm run dev      # http://localhost:5173, con proxy /api hacia el Gateway
```

> [!IMPORTANT]
> `npm run preview` sirve en el puerto **4173**. Para usarlo contra el Gateway real añade `http://127.0.0.1:4173` a `CORS_ORIGENES_PERMITIDOS`; si no, los `POST` (login, reportes, alertas) responden `403`.

### Direcciones

| URL | Servicio |
|:--|:--|
| http://localhost:5173 | PWA: semáforo, mapa 3D, simulador, reportes, alertas y datos sin conexión |
| http://localhost:8080/salud | API Gateway (API pública bajo `/api`) |
| http://localhost:8081/salud | Reportes (interno, solo desarrollo) |
| http://localhost:5001/salud | Riesgo |
| http://localhost:5002/salud | Usuarios |
| http://localhost:3000/salud | Alertas (interno, solo desarrollo) |
| http://localhost:8001/salud | Monitoreo |
| http://localhost:8000/salud | IA HTTP |
| http://localhost:15672 | Panel de RabbitMQ |

Conexiones, puertos, persistencia y diagnóstico en [docs/infraestructura.md](docs/infraestructura.md).

---

## Ramas y flujo de trabajo

```mermaid
flowchart LR
    J["dev-jhonny"] --> RP
    S["dev-sahid"] --> RP
    E["dev-esteban"] --> RP
    A["dev-andy"] --> RP
    T["dev-nombre-tarea"] --> RP
    RP["revision-pruebas<br/>1 aprobación"] -->|pruebas OK| M["main"]
```

| Rama | Uso |
|:--|:--|
| `main` | Versión estable y demo final. **Solo** recibe PR desde `revision-pruebas`. |
| `revision-pruebas` | Integración, revisión de código y pruebas. Recibe PR de las ramas `dev-*`. |
| `dev-jhonny` · `dev-sahid` · `dev-esteban` · `dev-andy` | Trabajo personal de cada integrante. |
| `dev-<nombre>-<tarea>` | Una sola tarea, creada desde `revision-pruebas` (ej.: `dev-esteban-front-004`). Recomendada: cada PR contiene solo su issue. |

**Reglas**

1. Nunca hacer push directo a `main` ni a `revision-pruebas`.
2. Antes de empezar el día: `git pull origin revision-pruebas` en tu rama.
3. **Nunca reescribir el historial de una rama compartida** (`push --force`, rebase de commits ya subidos): la rama pierde su base común con `revision-pruebas` y sus PR dejan de poder fusionarse.
4. Título del PR con el código de la tarea: `[BACK-003] Semáforo de riesgo`.
5. La descripción del PR referencia su issue: `Closes #N`.
6. Todo PR a `revision-pruebas` necesita **1 aprobación** de otro integrante.
7. A `main` solo pasa lo que funciona con `docker compose up` y pasó las pruebas.

**Commits** con [Conventional Commits](https://www.conventionalcommits.org/es/): `feat`, `fix`, `docs`, `test`, `chore`, `refactor`, `style`.
Ejemplo: `feat(riesgo): endpoint semáforo por coordenada`

**CI:** cada PR hacia `revision-pruebas` o `main` y cada push a `dev-*` compila y prueba los servicios implementados (Java, .NET, Python, Node y la PWA). Las carpetas que solo tienen documentación aparecen como omitidas. Comandos locales en [docs/ci.md](docs/ci.md).

### Tablero (GitHub Projects)

| Estado | Significado |
|:--|:--|
| **Todo** | Pendiente de iniciar |
| **Bloqueado** | Detenido por una dependencia (campo *Bloqueado por*) |
| **En progreso** | Alguien está trabajando en ella |
| **En revisión** | PR abierto hacia `revision-pruebas` |
| **Hecho** | Integrado y probado |

Campos: **Assignees**, **Status**, **Fecha objetivo**, **Bloqueado por**.

Prefijos: `ARC` arquitectura · `OPS` infraestructura · `BACK` backend · `DB` base de datos · `DATA` satélite · `IA` · `MON` monitoreo · `ALERT` alertas · `FRONT` frontend/PWA · `QA` pruebas · `REL` entrega.

---

## Estructura del repositorio

```
EcoHackaton-GestionRiesgos/
├── frontend/                  PWA: React + Vite + vite-plugin-pwa
├── services/
│   ├── gateway-spring/        Spring Cloud Gateway
│   ├── reportes-spring/       Spring Boot + MongoDB
│   ├── riesgo-net/            ASP.NET Core + PostGIS (db/ con los scripts SQL)
│   ├── usuarios-net/          ASP.NET Core + PostgreSQL (db/ con el script SQL)
│   ├── ia-python/             FastAPI + YOLO (gRPC)
│   ├── monitoreo-python/      Lluvia + marea hacia RabbitMQ
│   └── alertas-node/          Express + bot de Telegram
├── proto/                     Contratos gRPC
├── infra/rabbitmq/            Exchanges, colas y DLQ
├── data/
│   ├── notebooks/             Colab: geemap, HyP3, MintPy, pysheds
│   └── procesados/            GeoJSON / GeoTIFF listos para PostGIS
├── docs/                      Arquitectura, API (OpenAPI), eventos y ejemplos
├── tools/                     Preparar entorno, comprobar infra, validar contratos, CI local
├── docker-compose.yml
└── .env.example
```

---

## Tecnologías

| Capa | Tecnologías |
|:--|:--|
| **Frontend PWA** | React 18, TypeScript, Vite, Tailwind CSS, vite-plugin-pwa (Workbox), zod, idb, Vitest, Playwright · CesiumJS y Resium en FRONT-002 |
| **Backend Java** | Spring Boot 3, Spring Cloud Gateway, Spring Data MongoDB, Spring AMQP, gRPC |
| **Backend .NET** | ASP.NET Core 8 (Minimal API), Npgsql, NetTopologySuite, RabbitMQ.Client, JWT HS256, PBKDF2, xUnit |
| **Backend Python** | FastAPI, APScheduler, ultralytics (YOLO), grpcio, pika |
| **Backend Node** | Express, Bot API de Telegram con fetch nativo, amqplib, redis |
| **Datos** | PostgreSQL + PostGIS, MongoDB, Redis |
| **Mensajería** | RabbitMQ |
| **Infraestructura** | Docker, Docker Compose, GitHub Actions |
| **Satélite (offline)** | Google Colab, geemap, hyp3-sdk, MintPy, pysheds, geopandas, osmnx |

### Cuentas necesarias (gratis)

| Servicio | Para qué |
|:--|:--|
| [Google Earth Engine](https://earthengine.google.com/) | Inundaciones con Sentinel-1 |
| [NASA Earthdata](https://urs.earthdata.nasa.gov/) | InSAR con ASF HyP3 |
| [Cesium ion](https://cesium.com/ion/) | Mapa 3D y terreno |
| [Telegram BotFather](https://t.me/BotFather) | Bot de alertas |

---

## Referencias

<details>
<summary><b>Repositorios usados como base</b></summary>

<br/>

| Área | Repositorio | Uso |
|:--|:--|:--|
| Mapa 3D y PWA | [CesiumGS/cesium](https://github.com/CesiumGS/cesium) | Motor 3D de ciudades |
| | [reearth/resium](https://github.com/reearth/resium) | CesiumJS para React |
| | [vite-pwa/vite-plugin-pwa](https://github.com/vite-pwa/vite-plugin-pwa) | Convertir la app en PWA |
| | [opengeos/GeoLibre](https://github.com/opengeos/GeoLibre) | Laboratorio de análisis geoespacial |
| Inundaciones | [opengeos/geemap](https://github.com/opengeos/geemap) | Google Earth Engine en Python |
| Socavones (InSAR) | [ASFHyP3/hyp3-sdk](https://github.com/ASFHyP3/hyp3-sdk) | Pedir InSAR a la NASA |
| | [insarlab/MintPy](https://github.com/insarlab/MintPy) | Velocidad de hundimiento (mm/año) |
| Terreno y evacuación | [mdbartos/pysheds](https://github.com/mdbartos/pysheds) | Acumulación de flujo y cuencas |
| | [gboeing/osmnx](https://github.com/gboeing/osmnx) | Calles y rutas de evacuación |
| | [geopandas/geopandas](https://github.com/geopandas/geopandas) | Capas geográficas |
| IA de fotos | [ultralytics/ultralytics](https://github.com/ultralytics/ultralytics) | YOLO: grietas, hundimientos, alcantarillas |
| Backend y mensajería | [fastapi/fastapi](https://github.com/fastapi/fastapi) | Servicios Python |
| | [spring-cloud/spring-cloud-gateway](https://github.com/spring-cloud/spring-cloud-gateway) | API Gateway |
| | [NetTopologySuite/NetTopologySuite](https://github.com/NetTopologySuite/NetTopologySuite) | Geometrías en .NET |
| | [postgis/postgis](https://github.com/postgis/postgis) | Base de datos geográfica |
| | [rabbitmq/rabbitmq-server](https://github.com/rabbitmq/rabbitmq-server) | Mensajería entre servicios |
| | [yagop/node-telegram-bot-api](https://github.com/yagop/node-telegram-bot-api) | Bot de alertas en Node |
| Datos en vivo | [open-meteo/open-meteo](https://github.com/open-meteo/open-meteo) | Pronóstico de lluvia gratis |

</details>

<details>
<summary><b>Fuentes de datos</b></summary>

<br/>

- [Copernicus Data Space](https://dataspace.copernicus.eu)
- [Global Flood Monitoring (GFM)](https://global-flood.emergency.copernicus.eu)
- [ASF Vertex / HyP3](https://search.asf.alaska.edu)
- [NASA Worldview](https://worldview.earthdata.nasa.gov)
- INAMHI (lluvia) · INOCAR (mareas) · Secretaría de Gestión de Riesgos

</details>

---

<div align="center">

**Vylo** · Información cercana, comunidades más preparadas.

</div>
