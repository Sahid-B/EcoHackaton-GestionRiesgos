# QA-002 · Evidencia de la PWA

Fecha de ejecución: 2026-12-11
Rama: `dev-andy-qa-002`
Base: `revision-pruebas`

## Resultados automatizados

- Lighthouse 10.4.0 sobre `http://127.0.0.1:4173/`: **Performance 92** y **PWA 100**.
- `npm test`: **59 pruebas aprobadas** en 7 archivos.
- `npm run build`: correcto; se generó el service worker y el precache de 26 entradas.
- `npm run test:e2e -- --reporter=dot`: **52 pruebas aprobadas** en escritorio y emulación Android.

## Cobertura offline

`frontend/tests/pwa.spec.ts` verifica el manifest, iconos, service worker, instalación, recarga sin red, consultas guardadas, ausencia de datos inventados y recuperación controlada ante respuestas 503. También comprueba que los datos de una coordenada no se reutilicen para otra.

## Verificación en Android físico

Esta parte requiere un teléfono Android real. En este equipo no hay `adb` ni un dispositivo conectado, por lo que queda como verificación manual antes de cerrar definitivamente QA-002. Pasos:

1. Ejecutar `npm run build` y servir `frontend/dist` por HTTPS o desde el despliegue del equipo.
2. Abrir la URL desde Chrome en Android.
3. Elegir **Instalar app** y confirmar que aparece en el lanzador.
4. Abrirla sin red y comprobar que conserva la pantalla offline y las consultas guardadas.
5. Adjuntar una captura del icono instalado y marcar este criterio en el issue #23.
