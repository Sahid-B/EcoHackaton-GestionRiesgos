# Integración Docker de los servicios disponibles

Desde la raíz, con Docker Desktop iniciado (contenedores Linux), Compose v2 y Python 3.11+:

```sh
python tools/probar_integracion.py
```

El comando construye los servicios y genera un proyecto Docker `alertabarrio-prueba-<id>`
con puertos aleatorios, credenciales nuevas, red y volúmenes propios. No utiliza `.env`
del usuario. Excluye las variables heredadas que pudieran sustituir sus credenciales
o destinos y configura Telegram exclusivamente contra un simulador HTTP local.
Al terminar elimina solo los recursos de ese proyecto, conservando el entorno habitual.
No introduce zonas, cuentas ni alertas ficticias en las bases del equipo.

La evidencia y los logs quedan en `target/integracion/<id>/`, excluido de Git. Un fallo
devuelve código distinto de cero. CI ejecuta el mismo comando y conserva solo logs y
resultados si falla; no sube el archivo `.env` de prueba.

## Qué comprueba

1. Imágenes y arranque real de Gateway, Usuarios, Reportes, Riesgo y Alertas con
   PostgreSQL, PostGIS, MongoDB, Redis y RabbitMQ.
2. Registro, correo duplicado, contraseña incorrecta y login; JWT HS256 generado por
   Usuarios y aceptado por Gateway. La firma se contrasta con HMAC independiente.
3. Lectura de riesgo y GeoJSON desde PostGIS a través del Gateway.
4. Creación de un reporte con foto usando el JWT real; el Gateway reescribe cabeceras
   de identidad falsas. La foto se recupera del almacenamiento del servicio.
5. Suscripción REST pendiente y confirmación desde el mismo chat en Telegram simulado.
6. `lluvia_extrema` sintética → RabbitMQ → Riesgo/PostGIS → `riesgo_alto` → Alertas/Redis
   → Telegram simulado. Comprueba nivel naranja y punto seguro ficticio identificado.
7. `reporte_confirmado` sintético → nivel rojo → segunda alerta. Republicar ambos
   eventos no duplica datos ni genera alertas adicionales.
8. Reaplicar migraciones sobre las bases ya utilizadas conserva usuarios, ciudades y eventos.
9. `/baja` elimina la suscripción desde el bot.

## Alcance frente a QA-001 #22

La prueba cubre los servicios implementados y su comunicación real por HTTP, AMQP y
bases de datos. Los eventos de entrada sustituyen a Monitoreo y a la confirmación de IA,
que no se inician en este escenario de prueba. Monitoreo y el servidor IA se prueban
por separado en [tests/integracion](../tests/integracion/README.md). Telegram es siempre simulado.

La foto enviada a Reportes queda **pendiente** al no existir IA; esto se verifica para
evitar una confirmación falsa. No se presenta esta prueba como una validación de YOLO
ni de Open-Meteo. Para cerrar QA-001 completa, integrar esos productores y verificar los
flujos `reporte → IA → riesgo → alerta` y `lluvia real → riesgo → alerta` con ellos.

Las pruebas específicas de [Alertas](../services/alertas-node/README.md#pruebas) cubren
además vencimiento, propiedad del chat, límites, fallos y DLQ. La PWA conserva su propio
workflow de instalación y uso offline.
