# 🌊 EcoHackaton – Gestión de Riesgos Naturales (AlertaBarrio EC)

[![CI · Compilar servicios](https://github.com/Sahid-B/EcoHackaton-GestionRiesgos/actions/workflows/ci.yml/badge.svg)](https://github.com/Sahid-B/EcoHackaton-GestionRiesgos/actions/workflows/ci.yml)

Plataforma **PWA distribuida y heterogénea** para la **prevención y alerta temprana** de **inundaciones, socavones y deslaves** en la Costa ecuatoriana y Santo Domingo, con **gemelo digital 3D** de las ciudades.

> *"Antes de que llueva, la ciudad ya sabe qué calle se va a inundar."*

---

## 📌 Problema
Las alertas oficiales cubren cantones o provincias enteras, pero el peligro ocurre **calle por calle**:

| Ciudad | Riesgo principal |
|---|---|
| **Guayaquil** | Lluvia + marea alta (aguaje), deslaves en cerros |
| **Santo Domingo** | Socavones por colectores colapsados y filtración |
| **Esmeraldas** | Desborde del río Esmeraldas y deslaves en lomas |
| **San Vicente (Manabí)** | Desborde de ríos y esteros |
| **Babahoyo** | Inundación por desborde de ríos (ciudad plana) |

## 💡 Solución
1. **Satélites gratis** (Sentinel-1, InSAR, GFM) detectan zonas inundadas y calles que se **hunden milímetro a milímetro** antes del socavón.
2. **Análisis del terreno** calcula por dónde corre y dónde se acumula el agua.
3. **Gemelo digital 3D** (CesiumJS) con simulador: *"¿qué pasa si llueven 80 mm + marea alta?"*.
4. **Reportes ciudadanos** con foto + GPS, validados con IA (YOLO).
5. **Alertas tempranas** por Telegram con punto seguro y ruta de evacuación.
6. **Panel para autoridades** (municipio, bomberos, empresa de agua) → modelo de negocio.

## 📱 PWA (Progressive Web App)
- Instalable en Android / iOS / PC desde el navegador (sin tienda de apps).
- **Modo offline**: puntos seguros, rutas de evacuación y último semáforo de riesgo en caché.
- **Notificaciones push** + Telegram.
- Acceso a **cámara y GPS** para reportar peligros.
- Tecnología: React + Vite + `vite-plugin-pwa` (Workbox), `manifest.webmanifest`, Service Worker.

---

## 🏗️ Arquitectura distribuida y heterogénea

```
                 👤 Usuario (PWA en celular / PC)
                              │ HTTPS / REST
            ┌─────────────────▼─────────────────┐
            │  API Gateway – Spring Cloud (Java) │
            └──┬────────┬─────────┬─────────┬───┘
               │        │         │         │
        ┌──────▼──┐ ┌───▼────┐ ┌──▼─────┐ ┌─▼────────┐
        │ Riesgo  │ │Usuarios│ │Reportes│ │ Alertas  │
        │ (.NET)  │ │ (.NET) │ │(Spring)│ │ (Node.js)│
        └──┬──────┘ └───┬────┘ └──┬──┬──┘ └────┬─────┘
       PostGIS     PostgreSQL  MongoDB │gRPC    Redis
           │                          │        │
           │               ┌──────────▼──┐     │
           │               │ IA (Python) │     │
           │               │   YOLO      │     │
           │               └─────────────┘     │
           │      ┌──────────────────┐         │
           │      │Monitoreo (Python)│ lluvia + marea
           │      └────────┬─────────┘         │
           └───────────────┴──── RabbitMQ ─────┘
                       (eventos asíncronos)
                              ▲
        🛰️ Procesamiento satelital offline (Python / Colab)
```

### Microservicios

| Servicio | Lenguaje / Framework | Base de datos | Comunicación | Responsable |
|---|---|---|---|---|
| `gateway` | Java – Spring Cloud Gateway | — | REST + JWT | Jhonny Romero |
| `reportes` | Java – Spring Boot | MongoDB | REST, gRPC, RabbitMQ | Jhonny Romero |
| `riesgo` | C# – ASP.NET Core 8 | PostgreSQL + PostGIS | REST, RabbitMQ | Esteban Larco |
| `usuarios` | C# – ASP.NET Core 8 | PostgreSQL | REST | Esteban Larco |
| `ia` | Python – FastAPI + YOLO | — | gRPC | Sahid Bosquez |
| `monitoreo` | Python – FastAPI + APScheduler | Redis | RabbitMQ | Sahid Bosquez |
| `alertas` | Node.js – Express + Telegram | Redis | RabbitMQ | Andy Laglaguano |
| `frontend` | React + Vite (**PWA**) · CesiumJS en FRONT-002 | IndexedDB (offline) | REST | Jhonny Romero (base PWA), Andy Laglaguano (mapa y pantallas) |

**Heterogeneidad:** 4 lenguajes (Java, C#, Python, JavaScript) · 4 motores de datos (PostGIS, PostgreSQL, MongoDB, Redis) · 3 tipos de comunicación (REST, gRPC, mensajería RabbitMQ).

---

## 👥 Equipo y responsabilidades

| Integrante | GitHub | Rol | Rama |
|---|---|---|---|
| **Jhonny Joel Romero López** | [@joel1251](https://github.com/joel1251) | Arquitectura, estructura base, DevOps (Docker), Gateway y Reportes (Spring) | `dev-jhonny` |
| **Sahid Bosquez** | [@Sahid-B](https://github.com/Sahid-B) | Datos satelitales (Python), IA de fotos, Monitoreo, QA e integración | `dev-sahid` |
| **Esteban Larco** | [@EMLarco](https://github.com/EMLarco) | Backend .NET: Riesgo + PostGIS, Usuarios y seguridad | `dev-esteban` |
| **Andy Laglaguano** | [@andylaglaguano9-max](https://github.com/andylaglaguano9-max) | Frontend PWA + mapa 3D Cesium, servicio de Alertas (Node) | `dev-andy` |

---

## 🗓️ Cronograma (8 al 10 de diciembre de 2026)

| Día | Jhonny (@joel1251) | Esteban (@EMLarco) | Sahid (@Sahid-B) | Andy (@andylaglaguano9-max) |
|---|---|---|---|---|
| **Mar 8** | ARC-001 Estructura base · ARC-002 Contratos · OPS-001 Docker Compose | DB-001 Esquema PostGIS · BACK-006 Usuarios | DATA-001 Inundaciones · DATA-002 InSAR | FRONT-001 Base PWA |
| **Mié 9** | BACK-001 Gateway · BACK-002 Reportes · OPS-002 CI | BACK-003 Riesgo · BACK-004 Capas GeoJSON · BACK-005 Consumidor | DATA-003 Terreno · IA-001 YOLO · MON-001 Monitoreo | FRONT-002 Mapa 3D · FRONT-003 Simulador · ALERT-001 Telegram |
| **Jue 10** | Apoyo a integración | Apoyo a integración | QA-001 Integración · REL-001 Demo y merge a main | FRONT-004 Riesgo + Reporte · QA-002 Pruebas PWA |

> El detalle de cada tarea, su estado y sus dependencias está en el tablero de **Projects** del repositorio.

---

## 🌿 Ramas y flujo de trabajo (6 ramas)

| Rama | Uso |
|---|---|
| `main` | Versión estable y demo final. **Solo** recibe PR desde `revision-pruebas`. |
| `revision-pruebas` | Integración, revisión de código y pruebas. Recibe PR de las ramas personales. |
| `dev-jhonny` | Trabajo de Jhonny |
| `dev-sahid` | Trabajo de Sahid |
| `dev-esteban` | Trabajo de Esteban |
| `dev-andy` | Trabajo de Andy |

```
dev-jhonny ─┐
dev-sahid ──┤  Pull Request   ┌──────────────────┐  Pull Request  ┌──────┐
dev-esteban ┼───────────────▶ │ revision-pruebas │ ─────────────▶ │ main │
dev-andy ───┘  (1 revisión)   └──────────────────┘ (pruebas OK)   └──────┘
```

**Reglas**
1. Nunca hacer push directo a `main` ni a `revision-pruebas`.
2. Antes de empezar el día: `git pull origin revision-pruebas` en tu rama.
3. Cada PR referencia su issue: `Closes #N`.
4. Todo PR a `revision-pruebas` necesita **1 aprobación** de otro integrante.
5. A `main` solo pasa lo que funciona en `docker compose up` y pasó pruebas.

**Commits (Conventional Commits):** `feat:`, `fix:`, `docs:`, `test:`, `chore:`, `refactor:`
Ej.: `feat(riesgo): endpoint semáforo por coordenada`

**CI:** cada PR hacia `revision-pruebas` o `main` y cada push a `dev-*`
compila y prueba los servicios implementados. Cubre Java, .NET, Python,
Node y la PWA; las carpetas que solo tienen documentación se indican como
omitidas. Comandos locales y requisitos en [docs/ci.md](docs/ci.md).

---

## 📋 Tablero (GitHub Projects)

| Estado | Significado |
|---|---|
| **Todo** | Pendiente de iniciar |
| **Bloqueado** | Detenido por una dependencia (ver campo *Bloqueado por*) |
| **En progreso** | Alguien está trabajando en ella |
| **En revisión** | PR abierto hacia `revision-pruebas` |
| **Hecho** | Integrado y probado |

Campos: **Assignees**, **Status**, **Fecha objetivo**, **Bloqueado por**. Prefijos de tareas: `ARC` arquitectura · `OPS` infraestructura · `BACK` backend · `DATA` satélite · `IA` · `FRONT` frontend/PWA · `QA` pruebas · `REL` entrega.

---

## 📁 Estructura del repositorio

```
EcoHackaton-GestionRiesgos/
├── frontend/                  # PWA: React + Vite + CesiumJS + vite-plugin-pwa
├── services/
│   ├── gateway-spring/        # Spring Cloud Gateway
│   ├── reportes-spring/       # Spring Boot + MongoDB
│   ├── riesgo-net/            # ASP.NET Core + PostGIS
│   ├── usuarios-net/          # ASP.NET Core + PostgreSQL
│   ├── ia-python/             # FastAPI + YOLO (gRPC)
│   ├── monitoreo-python/      # Lluvia + marea → RabbitMQ
│   └── alertas-node/          # Express + bot Telegram
├── proto/                     # Contratos gRPC (.proto)
├── data/
│   ├── notebooks/             # Colab: geemap, HyP3, MintPy, pysheds
│   └── procesados/            # GeoJSON / GeoTIFF listos para PostGIS
├── docs/                      # Arquitectura, API (OpenAPI), eventos
├── docker-compose.yml
├── .env.example
└── README.md
```

## 🚀 Cómo ejecutar

Con Docker Desktop iniciado (contenedores Linux) y Python 3.11+:

```bash
git clone https://github.com/Sahid-B/EcoHackaton-GestionRiesgos.git
cd EcoHackaton-GestionRiesgos
python tools/preparar_entorno.py
docker compose up -d
python tools/comprobar_infra.py
```

Esta entrega levanta PostGIS, PostgreSQL, MongoDB, Redis y RabbitMQ, prepara
las colas de eventos y arranca Reportes en el puerto local 8081, el Gateway
en 8080, la PWA en 5173 y Alertas en 3000. El mapa 3D queda en modo demo si
no se configura `VITE_CESIUM_ION_TOKEN`, y el bot se mantiene en modo REST si
no se configura `TELEGRAM_BOT_TOKEN`. El Gateway arranca aunque falte un
backend y devuelve `503` al solicitarlo.
Las claves locales se generan en `.env`, que no se versiona. Un `.env` existente
se conserva. Los tokens externos solo se completan cuando se usen sus servicios.

Conexiones para cada integrante, puertos, persistencia y diagnóstico en
[docs/infraestructura.md](docs/infraestructura.md).

| URL | Servicio |
|---|---|
| http://localhost:5173 | PWA: mapa 3D, simulador, reportes y datos guardados sin conexión |
| http://localhost:8080/salud | API Gateway (API pública bajo `/api`) |
| http://localhost:8081/salud | Reportes (servicio interno, acceso local de desarrollo) |
| http://localhost:3000/salud | Alertas (servicio interno, acceso local de desarrollo) |
| http://localhost:15672 | RabbitMQ (panel) |

---

## 🧰 Tecnologías

| Capa | Tecnologías |
|---|---|
| Frontend PWA | React, Vite, CesiumJS, Resium, Tailwind CSS, vite-plugin-pwa (Workbox), Chart.js |
| Backend Java | Spring Boot 3, Spring Cloud Gateway, Spring Data MongoDB, Spring AMQP, gRPC |
| Backend .NET | ASP.NET Core 8, EF Core, NetTopologySuite, Npgsql, MassTransit/RabbitMQ |
| Backend Python | FastAPI, APScheduler, ultralytics (YOLO), grpcio, pika |
| Backend Node | Express, node-telegram-bot-api, amqplib |
| Datos | PostgreSQL + PostGIS, MongoDB, Redis |
| Mensajería | RabbitMQ |
| Infraestructura | Docker, Docker Compose, GitHub Actions |
| Satélite (offline) | Google Colab, geemap, hyp3-sdk, MintPy, pysheds, geopandas, osmnx |

## 🔑 Cuentas necesarias (gratis)
- [Google Earth Engine](https://earthengine.google.com/) – inundaciones con Sentinel-1
- [NASA Earthdata](https://urs.earthdata.nasa.gov/) – InSAR con ASF HyP3
- [Cesium ion](https://cesium.com/ion/) – mapa 3D y terreno
- [Telegram BotFather](https://t.me/BotFather) – bot de alertas

---

## 🔗 Repositorios de referencia para la implementación

**Mapa 3D y PWA**
- https://github.com/CesiumGS/cesium – motor 3D de ciudades
- https://github.com/reearth/resium – CesiumJS para React
- https://github.com/vite-pwa/vite-plugin-pwa – convertir la app en PWA
- https://github.com/opengeos/GeoLibre – laboratorio de análisis geoespacial

**Satélite – inundaciones**
- https://github.com/opengeos/geemap – Google Earth Engine en Python

**Satélite – socavones (InSAR)**
- https://github.com/ASFHyP3/hyp3-sdk – pedir InSAR a la NASA
- https://github.com/insarlab/MintPy – velocidad de hundimiento (mm/año)

**Terreno, agua y evacuación**
- https://github.com/mdbartos/pysheds – acumulación de flujo y cuencas
- https://github.com/gboeing/osmnx – calles y rutas de evacuación
- https://github.com/geopandas/geopandas – capas geográficas

**IA de fotos**
- https://github.com/ultralytics/ultralytics – YOLO (grietas, hundimientos, alcantarillas)

**Backend y mensajería**
- https://github.com/fastapi/fastapi – servicios Python
- https://github.com/spring-cloud/spring-cloud-gateway – API Gateway
- https://github.com/NetTopologySuite/NetTopologySuite – geometrías en .NET
- https://github.com/postgis/postgis – base de datos geográfica
- https://github.com/rabbitmq/rabbitmq-server – mensajería entre servicios
- https://github.com/yagop/node-telegram-bot-api – bot de alertas en Node

**Datos en vivo**
- https://github.com/open-meteo/open-meteo – pronóstico de lluvia gratis

## 🛰️ Fuentes de datos
- Copernicus Data Space – https://dataspace.copernicus.eu
- Global Flood Monitoring (GFM) – https://global-flood.emergency.copernicus.eu
- ASF Vertex / HyP3 – https://search.asf.alaska.edu
- NASA Worldview – https://worldview.earthdata.nasa.gov
- INAMHI (lluvia) · INOCAR (mareas) · Secretaría de Gestión de Riesgos
