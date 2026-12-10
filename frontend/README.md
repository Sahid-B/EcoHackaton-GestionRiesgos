# frontend — Base PWA de AlertaBarrio EC

FRONT-001 (#17), FRONT-002 (#18), FRONT-003 (#19) y FRONT-004 (#20): React 18,
TypeScript, Vite, Tailwind CSS, vite-plugin-pwa, CesiumJS y Resium. El frontend
se mantiene en la rama `dev-andy` y solo se integra mediante PR a
`revision-pruebas`.

## Ejecutar

Node **20.19+ o 22.12+** y npm. Desde `frontend/`:

```bash
npm ci
npm run dev
```

Abre http://localhost:5173. `/api` se reenvía al Gateway en `localhost:8080`.
Puedes crear `frontend/.env.local` a partir de `.env.example` si necesitas otra
URL pública del Gateway. No se consulta directamente ningún microservicio.
Vite solo expone variables con prefijo `VITE_`: nunca pongas secretos en ellas.

Para activar el terreno, edificios OSM y las capas GeoJSON del mapa 3D, agrega
un token público de Cesium ion en `frontend/.env.local`:

```dotenv
VITE_CESIUM_ION_TOKEN=tu_token_publico
```

El simulador de lluvia y marea funciona también sin token como vista local de
demo. No pongas en `VITE_*` secretos de Telegram, Redis o JWT.

Para probar **instalación y offline**, usa la versión de producción:

```bash
npm run build
npm run preview
```

Abre http://localhost:4173. El service worker se habilita en producción,
no en el servidor de desarrollo, para evitar cachés antiguas durante la edición.
Si alternas Docker y desarrollo en el mismo origen, elimina el service worker
anterior desde las herramientas del navegador o usa otro puerto para desarrollo.

Desde la raíz también puedes usar Docker:

```bash
python tools/preparar_entorno.py
docker compose up -d --build frontend gateway-spring reportes-spring
```

La PWA se sirve en http://localhost:5173. Nginx reenvía `/api` al Gateway, sin
cambiar el prefijo público. Para una instalación mediante HTTPS se recomienda
`VITE_API_URL=/api`; esta variable se incorpora **al construir** la imagen.
Un backend no disponible se muestra como un error de consulta, sin inventar un
semáforo. El contenedor puede servir la aplicación aunque el Gateway no esté listo.

## Instalación en Android y PC

Abre la app una vez con conexión y espera a ver **App lista sin conexión**.
En Chrome/Edge pulsa **Instalar app**; si el navegador no ofrece un aviso
programático, el botón muestra las instrucciones de su menú de instalación.
El manifest incluye modo `standalone`, nombre, tema e iconos PNG de 192/512 px,
icono maskable y un icono para pantalla de inicio de Apple.

La instalación y la ubicación requieren un contexto seguro: HTTPS en el
servidor publicado o localhost/loopback durante el desarrollo en PC. Un teléfono
necesita una URL HTTPS accesible desde ese dispositivo; `localhost` del teléfono
no apunta al equipo de desarrollo. La validación automática usa Chromium en
escritorio y con emulación Android, no un teléfono físico.

## Qué se guarda sin conexión

- Workbox precachea HTML, JavaScript, CSS, fuentes locales e iconos. El usuario
  elige cuándo aplicar una nueva versión.
- IndexedDB guarda hasta **20 consultas públicas de riesgo**, su punto seguro
  (si existe), las coordenadas solicitadas y la fecha de guardado.
- Al abrir la app se recupera la última consulta; aparece como **Consulta guardada**,
  con la fecha del servidor y un aviso de que no representa el estado actual.
- Si se consulta otra coordenada, solo puede recuperarse la caché de ese punto.
  Una respuesta inválida, un HTTP de error o un punto seguro nulo no generan datos ficticios.
- Los puntos guardados se deduplican por su UUID. Su disponibilidad actual no se
  confirma sin una consulta nueva. Todos proceden de `GET /api/riesgo`; el
  contrato no define un endpoint independiente de puntos seguros.
- No se cachean respuestas privadas, tokens, peticiones de autenticación ni POST.
  El cliente de esta base no envía cookies ni `Authorization`.
- **Eliminar datos guardados** borra consultas y puntos de este dispositivo.
  El navegador también puede eliminarlos si se borran sus datos o falta espacio.
  Si IndexedDB no está disponible, la consulta en línea sigue funcionando y se avisa.

## Pruebas

```bash
npm test
npx playwright install chromium
npm run test:e2e
```

Las pruebas unitarias validan los ejemplos reales de `docs/openapi.yaml`, la
caché y el cliente HTTP. Las pruebas E2E usan respuestas del ejemplo de contrato
interceptadas por Playwright, y comprueban manifest e iconos, criterios de instalabilidad
mediante CDP, service worker, recarga offline, errores, ausencia de puntos seguros,
coordenadas distintas y eliminación de los datos guardados. Los ejemplos no se
incluyen como información inicial de la aplicación.

Si ya tienes Chrome instalado, puedes usarlo sin descargar otro navegador:

```powershell
$env:PLAYWRIGHT_CHANNEL='chrome'
npm run test:e2e
```

El workflow `.github/workflows/pwa.yml` ejecuta estas pruebas en Chromium para
cambios del frontend. La CI general ejecuta `npm ci`, `npm test` y `npm run build`.

Los PNG de `public/icons/` se exportan de nuestro `public/icon.svg` mediante
`npm run icons` (requiere Playwright y su navegador). Están versionados y no
necesitan regenerarse en el build.

Workbox usa una versión corregida de `glob` mediante un override limitado a
`workbox-build` en `package.json`. Evita las versiones afectadas por
[GHSA-c6wh-w8c3-cv3g](https://github.com/advisories/GHSA-c6wh-w8c3-cv3g);
la generación del precache y la recarga offline se verifican en las pruebas.

## Reporte, acceso y alertas (FRONT-004 #20)

- **Semáforo:** el resultado de la consulta muestra nivel, tipo de riesgo,
  mensaje y punto seguro, y el botón **Recibir alertas de esta zona**.
- **Reportar** (`#reportar`): foto con la cámara trasera (`capture="environment"`,
  JPEG o PNG ≤ 8 MB), ubicación por GPS, tipo de peligro, ciudad (se sugiere la
  más cercana) y descripción opcional → `POST /api/reportes` (multipart).
- **Alertas:** el diálogo suscribe un chat de Telegram al punto consultado →
  `POST /api/alertas/suscripciones`. Si devuelve `activa: false`, muestra el enlace
  para confirmar desde el mismo chat en 15 minutos. Hasta confirmar, no anuncia
  que las alertas estén activas (ALERT-001). Los enlaces se validan como `https://t.me`.
- Ambas acciones exigen sesión (`Acceso.USUARIO` en el Gateway): el formulario
  **Entrar / Crear cuenta** usa `/api/usuarios/auth/login` y `/registro`. El
  token se guarda en `sessionStorage` y se descarta al caducar o ante un `401`.
- Código: `src/lib/api.ts`, `src/components/{Acceso,Reporte,Suscripcion}.tsx`.
  Pruebas: `src/lib/api.test.ts` y `tests/front004.spec.ts`.
- Sin conexión no se envían reportes ni suscripciones (no hay cola offline).

## Mapa 3D y simulador (FRONT-002 #18 / FRONT-003)

- **Sección `#mapa`:** CesiumJS + Resium. Cesium (~4,6 MB) solo se descarga al
  pulsar **Abrir mapa 3D**. No entra en el precache, así que la app offline no
  crece. Sin conexión el botón queda desactivado.
- **Ciudades:** un botón por ciudad vuela a su centro (los mismos de
  `02_semilla_ciudades.sql`). Abre en la ciudad de la última consulta o la del
  usuario.
- **Capas:** inundación, socavón y deslave se encienden y apagan. Cada una pide
  `GET /api/riesgo/capas/{ciudad}/{tipo}` (BACK-004), valida el GeoJSON con zod y
  pinta las zonas con el color de su nivel. Las capas ya descargadas no se vuelven
  a pedir. Si una capa falla, se muestra el error junto a ella sin romper el mapa.
  Al tocar una zona se ve su nombre, nivel y fuente.
- **Token:** `VITE_CESIUM_ION_TOKEN` en `.env` (para Docker se pasa como
  argumento de build). Con token: terreno mundial, imágenes y edificios 3D de
  OpenStreetMap (Cesium ion). Sin token: mapa plano de OpenStreetMap, con un aviso.
  El token queda visible en el navegador: restríngelo por dominio en Cesium ion.
- Los recursos de Cesium se copian a `/cesium/` al compilar
  (`vite-plugin-static-copy`).
- **Simulador** (de Andy): los deslizadores de lluvia y marea calculan una cota de
  agua y una estimación de viviendas y personas expuestas (`src/lib/simulacion.ts`).
  Con **Ver el agua simulada en el mapa** aparece un plano de agua sobre la ciudad.
  Es una simulación visual para la demo: no recalcula el riesgo oficial ni usa
  `POST /api/riesgo/simulacion`.
- Código: `src/components/{Mapa3D,Simulador}.tsx`, `obtenerCapa` en `src/lib/api.ts`.
  Pruebas: `src/lib/api.test.ts`, `src/lib/simulacion.test.ts` y `tests/front002.spec.ts`.

## Contratos e integración

- [API pública](../docs/api.md) y [OpenAPI](../docs/openapi.yaml).
- [Convenciones de coordenadas, ciudades, fechas y niveles](../docs/convenciones.md).
- La consulta usa el servicio de BACK-003 a través del Gateway cuando esté levantado.
  Las fechas se muestran en
  `America/Guayaquil`; los valores nulos se conservan como ausencia de información.
- El frontend nunca llama directamente a los microservicios: todas las capas,
  consultas, reportes y suscripciones pasan por el Gateway.

Tipografía DM Sans: licencia OFL 1.1 incluida en `public/font-license.txt`.

## Navegación por vistas

El menú cambia entre `#inicio`, `#mapa`, `#reportar`, `#alertas`, `#guardados` y
`#ayuda`. Solo se muestra la vista seleccionada; los formularios conservan su estado
al navegar. El mapa se monta al entrar en su vista, ocupa el ancho disponible y
coloca el simulador debajo. Atrás/Adelante del navegador conserva la navegación.

La consulta permite GPS (ubicación de red con reintento de alta precisión), ciudad o
coordenadas manuales. Elegir ciudad consulta su centro urbano: no representa la
ubicación exacta del usuario. El navegador puede denegar o no disponer de ubicación;
la aplicación muestra la causa y mantiene disponibles las alternativas manuales.

La vista Alertas enlaza a `https://t.me/AlertaBarrioEC_bot` y explica cómo iniciar,
seleccionar zona y cancelar los avisos. Las credenciales del bot se configuran solo
en `.env` de la raíz y se pasan al servicio `alertas-node`.
