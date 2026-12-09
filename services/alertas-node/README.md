# Alertas por Telegram · ALERT-001 #21

Node 20, Express 5, Redis (base 1), RabbitMQ y Bot API con fetch nativo.
Responsable actual: Jhonny Joel Romero (`joel1251`), según la asignación del issue.
Bot: [@AlertaBarrioEC_bot](https://t.me/AlertaBarrioEC_bot). El nombre real se verifica
con getMe; no se confía en el nombre de .env para crear enlaces.

## Ejecución

Desde la raíz, prepara .env con `python tools/preparar_entorno.py` y configura
TELEGRAM_BOT_TOKEN con el token de BotFather. Nunca lo pongas en variables VITE_*.

```sh
docker compose up -d --build alertas-node
```

Sin token, TELEGRAM_MODO=auto deja Telegram y el consumidor desactivados: no se consumen
alertas como si se hubieran enviado. TELEGRAM_MODO=desactivado apaga el bot aun con token.
Solo debe ejecutarse **un poller por token**. Un webhook o segundo getUpdates causa
conflicto 409, visible en salud. No se elimina ningún webhook automáticamente.

GET http://localhost:3000/salud indica Redis, modo y estado de Telegram, RabbitMQ y
alertas_activas. HTTP 200 indica proceso vivo; alertas_activas debe ser true para afirmar
que puede entregar alertas. Docker ejecuta como usuario node, publica solo en 127.0.0.1
y limita memoria a 256 MB. Los logs no incluyen tokens, IDs de chat ni ubicaciones.

## Suscribirse

- En Telegram: /start, elegir una de las cinco ciudades y compartir la ubicación desde
  el botón. Se conserva un punto activo por chat privado.
- /radio 1000 ajusta el radio (100–10000 m); /nivel naranja fija el nivel mínimo
  (verde, amarillo, naranja, rojo). El evento disponible es riesgo_alto: elegir verde
  no crea avisos de niveles que Riesgo no publica.
- /ciudad cambia la ciudad; la ubicación anterior sigue activa hasta enviar la nueva.
- /baja o /stop cancela suscripciones; /desvincular además elimina la asociación con
  la cuenta de la PWA. La baja también funciona sin sesión web.

En la PWA, introduce el chat_id textual que responde /start. El POST autenticado crea
una solicitud **pendiente** con activa:false y enlace_telegram. Abre ese enlace en el
mismo chat y pulsa «Confirmar mi suscripción» en 15 minutos. No se envía nada a un chat
solo porque alguien conozca su número. Después de confirmar, la misma cuenta puede
actualizar el punto; otra cuenta recibe 403. Máximo 20 suscripciones por cuenta.

| Ruta interna | Ruta pública | Resultado |
|---|---|---|
| POST /suscripciones | /api/alertas/suscripciones | 201 pendiente o activa si ya está vinculado |
| GET /suscripciones/yo | /api/alertas/suscripciones/yo | Lista de la identidad del Gateway |
| DELETE /suscripciones/{id} | /api/alertas/suscripciones/{id} | 204; solo propietario |

Se confía en X-Usuario-Id y X-Usuario-Rol **reescritos por el Gateway**. El servicio
interno no debe exponerse públicamente. No acepta usuario_id ni activa del cuerpo.
Errores application/problem+json. [OpenAPI](../../docs/openapi.yaml) y
[reglas REST](../../docs/api.md). chat_id siempre es texto; el parser Telegram conserva
enteros grandes sin redondearlos.

## Entrega de eventos

Consume la routing key alertas.riesgo_alto, cola durable alertas.riesgo_alto, exchange
alertabarrio.eventos, compatible con BACK-005 integrado en PR #40. GEOSEARCH de Redis
busca candidatos por ciudad; Haversine aplica el radio individual y el nivel mínimo.
Una versión futura se registra y procesa con campos conocidos; se ignoran campos nuevos.

La alerta conserva la recomendación de Riesgo, nivel, punto seguro si existe y fechas en
hora de Ecuador. No inventa refugios ni rutas. La distancia del punto seguro se etiqueta
como distancia al centroide, no a la persona. Descarta eventos vencidos, incluso si
caducan esperando al limitador. Recomprueba las bajas justo antes de enviar.

Deduplicación por evento y chat en Redis al menos 24 h, avance por destinatario y bloqueo
renovable. Si Telegram acepta un mensaje y el proceso cae antes de guardar el resultado,
una reentrega puede duplicarlo: **no se promete exactamente una vez**. Se limita a unos
20 envíos/s y uno por chat/s, con hasta tres intentos acotados y respeto a retry_after.
Un chat bloqueado (400/403) se da de baja; un token inválido (401/404) no borra suscripciones.

ACK manual después de procesar; fallos o JSON inválido reciben nack(requeue=false) hacia
alertabarrio.eventos.dlx, cola dlq.todos, conforme a [eventos](../../docs/eventos.md).
No hay bucle de requeue. Al parar, el broker conserva mensajes sin ACK. Para recuperar
un evento de DLQ, revisar la causa y republicarlo con el mismo evento_id: se conserva
el progreso por chat para no reenviar entregas ya registradas.

## Pruebas

```sh
cd services/alertas-node
npm ci
npm run build
npm test
npm run test:integracion
```

Unitarias no requieren servicios ni token. Integración requiere Redis y RabbitMQ locales
(TEST_REDIS_HOST, TEST_REDIS_PUERTO, REDIS_PASSWORD, TEST_RABBITMQ_URL). Usa Redis DB 1
con prefijo aleatorio y colas/exchanges propios que limpia al terminar. No hace FLUSHDB
ni purga colas del proyecto. Telegram se simula con un servidor HTTP local y token ficticio,
aunque el entorno contenga uno real. CI levanta ambos motores. Las pruebas automáticas
no envían mensajes reales. Para probar a mano, /start y ubicación en tu propio chat.

Variables: PUERTO_ALERTAS, ALERTAS_HOST, TELEGRAM_BOT_TOKEN, TELEGRAM_MODO,
REDIS_HOST, REDIS_PUERTO, REDIS_PASSWORD, REDIS_BD_ALERTAS, RABBITMQ_URL,
RABBITMQ_EXCHANGE. Una TELEGRAM_API_URL alternativa solo se admite en modo prueba;
en modo real solo se usa la API oficial.

Referencias: [Bot API](https://core.telegram.org/bots/api),
[enlaces de confirmación](https://core.telegram.org/bots/features#deep-linking).
