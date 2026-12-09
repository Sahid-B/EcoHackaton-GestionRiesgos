# frontend — PWA y gemelo digital 3D

| | |
|---|---|
| **Tecnología** | React 18 · Vite · TypeScript · CesiumJS + Resium · Tailwind CSS · Chart.js · vite-plugin-pwa (Workbox) |
| **Responsabilidad** | Única interfaz de usuario: mapa 3D de las 5 ciudades, simulador de lluvia y marea, pantalla «¿Tu calle está en riesgo?», formulario de reporte con cámara y GPS, y suscripción a alertas. Instalable y con modo offline. |
| **Puerto** | `5173` (dev server de Vite y contenedor) |
| **Base de datos** | IndexedDB en el navegador (caché offline: puntos seguros, rutas de evacuación y último semáforo). Sin base de datos propia en el servidor. |
| **Responsable** | Andy Laglaguano ([@andylaglaguano9-max](https://github.com/andylaglaguano9-max)) · rama `dev-andy` |
| **Issues** | [FRONT-001 #17](https://github.com/Sahid-B/EcoHackaton-GestionRiesgos/issues/17) · [FRONT-002 #18](https://github.com/Sahid-B/EcoHackaton-GestionRiesgos/issues/18) · [FRONT-003 #19](https://github.com/Sahid-B/EcoHackaton-GestionRiesgos/issues/19) · [FRONT-004 #20](https://github.com/Sahid-B/EcoHackaton-GestionRiesgos/issues/20) |

## Contratos que consume
Habla **solo** con el Gateway (`VITE_API_URL`, por defecto
`http://localhost:8080/api`). Nunca llama a un microservicio directamente.
Endpoints, errores y autenticación en [`docs/api.md`](../docs/api.md) y
[`docs/openapi.yaml`](../docs/openapi.yaml); unidades, coordenadas y
niveles de riesgo en [`docs/convenciones.md`](../docs/convenciones.md).

## Variables de entorno
`PUERTO_FRONTEND`, `VITE_API_URL`, `VITE_CESIUM_ION_TOKEN`.
⚠️ Todo lo que empiece por `VITE_` queda visible en el navegador: no pongas
secretos ahí.

## Estado
Carpeta creada por ARC-001. La base de la PWA llega en FRONT-001.
