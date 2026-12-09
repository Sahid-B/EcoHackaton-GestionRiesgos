# Arquitectura — AlertaBarrio EC (ARC-001)

Sistema **distribuido y heterogéneo**: 4 lenguajes (Java, C#, Python,
JavaScript), 4 motores de datos (PostGIS, PostgreSQL, MongoDB, Redis) y 3
estilos de comunicación (REST, gRPC y mensajería RabbitMQ).

## 1. Vista general

```mermaid
flowchart TD
    subgraph cliente["📱 Cliente"]
        PWA["frontend<br/>React + Vite + CesiumJS<br/>PWA · IndexedDB offline<br/>:5173"]
    end

    subgraph borde["🚪 Borde"]
        GW["gateway-spring<br/>Spring Cloud Gateway<br/>rutas + JWT + CORS<br/>:8080"]
    end

    subgraph negocio["⚙️ Microservicios"]
        USU["usuarios-net<br/>ASP.NET Core 8<br/>:5002"]
        RIE["riesgo-net<br/>ASP.NET Core 8<br/>NetTopologySuite<br/>:5001"]
        REP["reportes-spring<br/>Spring Boot 3<br/>:8081"]
        ALE["alertas-node<br/>Express + Telegram<br/>:3000"]
        IA["ia-python<br/>FastAPI + YOLO<br/>:50051 gRPC"]
        MON["monitoreo-python<br/>FastAPI + APScheduler<br/>:8001"]
    end

    subgraph datos["🗄️ Datos"]
        PG_U[("PostgreSQL<br/>usuarios")]
        PG_R[("PostgreSQL + PostGIS<br/>riesgo")]
        MG[("MongoDB<br/>reportes")]
        RD[("Redis<br/>BD 0 monitoreo · BD 1 alertas")]
    end

    MQ{{"RabbitMQ<br/>exchange alertabarrio.eventos<br/>topic"}}

    subgraph externo["🌐 Externo"]
        OM["Open-Meteo<br/>lluvia"]
        INOCAR["INOCAR<br/>marea"]
        TG["Telegram<br/>Bot API"]
    end

    SAT["🛰️ Procesamiento satelital offline<br/>Colab: geemap · HyP3 + MintPy · pysheds<br/>(data/notebooks)"]

    PWA -->|"HTTPS / REST"| GW
    GW -->|REST| USU
    GW -->|REST| RIE
    GW -->|REST| REP
    GW -->|REST| ALE

    USU --- PG_U
    RIE --- PG_R
    REP --- MG
    MON --- RD
    ALE --- RD

    REP -->|"gRPC<br/>ia.v1.ClasificadorFotos"| IA

    MON -->|"publica<br/>lluvia_extrema"| MQ
    REP -->|"publica<br/>reporte_confirmado"| MQ
    MQ -->|"consume<br/>riesgo.lluvia_extrema"| RIE
    MQ -->|"consume<br/>riesgo.reporte_confirmado"| RIE
    RIE -->|"publica<br/>riesgo_alto"| MQ
    MQ -->|"consume<br/>alertas.riesgo_alto"| ALE

    MON -->|REST| OM
    MON -->|REST| INOCAR
    ALE -->|"Bot API"| TG
    SAT -.->|"GeoJSON → carga manual"| PG_R
```

## 2. Flujos principales

### 2.1 Consulta de riesgo (síncrono)

```mermaid
sequenceDiagram
    actor C as Ciudadano
    participant P as frontend (PWA)
    participant G as gateway-spring
    participant R as riesgo-net
    participant DB as PostGIS

    C->>P: Comparte su ubicación
    P->>G: GET /api/riesgo?lat&lon
    G->>R: GET /riesgo?lat&lon  (el Gateway solo quita /api)
    R->>DB: ST_Contains(zona, punto) + punto seguro más cercano
    DB-->>R: zona, nivel, punto seguro
    R-->>G: 200 nivel, tipo, mensaje, punto_seguro
    G-->>P: 200
    P-->>C: Semáforo + punto seguro (se cachea en IndexedDB)
```

### 2.2 Reporte ciudadano (síncrono + asíncrono)

```mermaid
sequenceDiagram
    actor C as Ciudadano
    participant P as frontend (PWA)
    participant G as gateway-spring
    participant R as reportes-spring
    participant M as MongoDB
    participant I as ia-python
    participant Q as RabbitMQ
    participant X as riesgo-net

    C->>P: Foto + GPS
    P->>G: POST /api/reportes (multipart, JWT)
    G->>R: POST /reportes
    R->>M: Guarda estado=pendiente
    R->>I: gRPC Clasificar(imagen)
    I-->>R: clase + confianza
    alt gRPC OK y supera_umbral y clase concreta y hay detecciones
        R->>M: estado=confirmado + clasificacion
        R->>Q: publica reporte_confirmado
        Q->>X: cola riesgo.reporte_confirmado
        X->>X: Recalcula la zona
        opt nivel sube a naranja o rojo
            X->>Q: publica riesgo_alto
        end
    else error gRPC, confianza baja, clase otro o sin detecciones
        R->>M: estado=pendiente (clasificacion=null)
        Note over R,Q: No se publica ningun evento
    end
    R-->>P: 201 con el reporte
```

### 2.3 Alerta temprana (asíncrono)

```mermaid
sequenceDiagram
    participant O as Open-Meteo / INOCAR
    participant M as monitoreo-python
    participant Q as RabbitMQ
    participant R as riesgo-net
    participant A as alertas-node
    participant T as Telegram

    loop Cada hora (APScheduler)
        M->>O: Lluvia y marea de las 5 ciudades
        M->>M: Guarda en Redis (TTL 3 h)
        opt Supera el umbral
            M->>Q: publica lluvia_extrema
        end
    end
    Q->>R: cola riesgo.lluvia_extrema
    R->>R: Recalcula las zonas de la ciudad
    opt nivel naranja o rojo
        R->>Q: publica riesgo_alto
        Q->>A: cola alertas.riesgo_alto
        A->>A: Suscriptores de la zona (Redis)
        A->>T: Mensaje con nivel, qué hacer y punto seguro
    end
```

## 3. Responsables por componente

| Componente | Carpeta | Responsable | GitHub | Rama |
|---|---|---|---|---|
| Arquitectura, contratos y DevOps | `docs/`, `proto/`, `docker-compose.yml` | Jhonny Joel Romero López | [@joel1251](https://github.com/joel1251) | `dev-jhonny` |
| API Gateway | `services/gateway-spring/` | Jhonny Joel Romero López | [@joel1251](https://github.com/joel1251) | `dev-jhonny` |
| Reportes | `services/reportes-spring/` | Jhonny Joel Romero López | [@joel1251](https://github.com/joel1251) | `dev-jhonny` |
| Riesgo + PostGIS | `services/riesgo-net/` | Esteban Larco | [@EMLarco](https://github.com/EMLarco) | `dev-esteban` |
| Usuarios y seguridad | `services/usuarios-net/` | Esteban Larco | [@EMLarco](https://github.com/EMLarco) | `dev-esteban` |
| IA de fotos (YOLO) | `services/ia-python/` | Sahid Bosquez | [@Sahid-B](https://github.com/Sahid-B) | `dev-sahid` |
| Monitoreo lluvia y marea | `services/monitoreo-python/` | Sahid Bosquez | [@Sahid-B](https://github.com/Sahid-B) | `dev-sahid` |
| Datos satelitales | `data/` | Sahid Bosquez | [@Sahid-B](https://github.com/Sahid-B) | `dev-sahid` |
| QA e integración | — | Sahid Bosquez | [@Sahid-B](https://github.com/Sahid-B) | `revision-pruebas` |
| Alertas Telegram | `services/alertas-node/` | Andy Laglaguano | [@andylaglaguano9-max](https://github.com/andylaglaguano9-max) | `dev-andy` |
| Frontend PWA y mapa 3D | `frontend/` | Andy Laglaguano | [@andylaglaguano9-max](https://github.com/andylaglaguano9-max) | `dev-andy` |

## 4. Decisiones de arquitectura

| # | Decisión | Por qué |
|---|---|---|
| 1 | **Un solo exchange** `alertabarrio.eventos` de tipo `topic`, con una cola por consumidor | Un exchange por evento multiplicaría la configuración; `topic` permite añadir consumidores sin tocar a los productores |
| 2 | **Una base de datos por servicio**, sin acceso cruzado | Cada integrante avanza sin bloquear al resto; es lo que exige la rúbrica de sistema distribuido |
| 3 | **El JWT lo emite solo `usuarios-net`** y lo valida el Gateway con el mismo secreto HS256 | Un único punto de emisión y uno de validación; los servicios internos confían en las cabeceras que inyecta el Gateway |
| 4 | **gRPC solo entre Reportes e IA** | La clasificación de fotos es una llamada binaria y pesada; el resto del tráfico es REST, más fácil de depurar en una demo |
| 5 | **Reportes no bloquea si la IA falla**: guarda `estado: "pendiente"` | La demo nunca debe caerse porque el modelo YOLO tarde o se quede sin memoria |
| 6 | **El procesamiento satelital es offline** y entrega GeoJSON | HyP3/MintPy tardan horas: no caben dentro de una petición HTTP ni del hackatón |
| 7 | **El frontend solo habla con el Gateway** | Un único origen para CORS y para el token; también simplifica el despliegue |
| 8 | **Las coordenadas viajan como `{lat, lon}`** en JSON y como `[lon, lat]` solo en GeoJSON | Evita el error más común del proyecto; GeoJSON lo impone la especificación. Ver [`convenciones.md`](convenciones.md) |

## 5. Contratos
- REST: [`api.md`](api.md) · [`openapi.yaml`](openapi.yaml)
- gRPC: [`../proto/ia.proto`](../proto/ia.proto) · [`../proto/README.md`](../proto/README.md)
- Eventos: [`eventos.md`](eventos.md)
- Tipos, unidades y enumeraciones: [`convenciones.md`](convenciones.md)
- Decisiones abiertas: [`decisiones-pendientes.md`](decisiones-pendientes.md)
