import { createServer } from 'node:http'
import amqp from 'amqplib'
import { createClient } from 'redis'
import { crearApp, iniciarBotTelegram, procesarEvento } from './app.js'
import { RedisStore, urlRedis } from './store.js'

const puerto = Number(process.env.PUERTO_ALERTAS ?? 3000)
const rabbitUrl = process.env.RABBITMQ_URL ?? 'amqp://127.0.0.1:5672/%2F'
const exchange = process.env.RABBITMQ_EXCHANGE ?? 'alertabarrio.eventos'
const cola = 'alertas.riesgo_alto'
const dlx = `${exchange}.dlx`
const logger = console

async function iniciarConsumidor(store, telegram) {
  const conexion = await amqp.connect(rabbitUrl)
  const canal = await conexion.createChannel()
  await canal.assertExchange(exchange, 'topic', { durable: true })
  await canal.assertExchange(dlx, 'topic', { durable: true })
  await canal.assertQueue(cola, {
    durable: true,
    arguments: {
      'x-message-ttl': 3_600_000,
      'x-dead-letter-exchange': dlx,
      'x-dead-letter-routing-key': `dlq.${cola}`,
    },
  })
  await canal.bindQueue(cola, exchange, cola)
  await canal.prefetch(10)
  await canal.consume(cola, async (mensaje) => {
    if (!mensaje) return
    try {
      const contenido = JSON.parse(mensaje.content.toString('utf8'))
      await procesarEvento(contenido, { store, telegram, logger })
      canal.ack(mensaje)
    } catch (error) {
      logger.error('alertas-node: evento enviado a la DLQ', error)
      canal.nack(mensaje, false, false)
    }
  })
  return { conexion, canal }
}

async function iniciar() {
  const redis = createClient({ url: urlRedis() })
  redis.on('error', (error) => logger.error('alertas-node: Redis', error))
  await redis.connect()
  const store = new RedisStore(redis)
  const telegram = iniciarBotTelegram({
    token: process.env.TELEGRAM_BOT_TOKEN,
    nombre: process.env.TELEGRAM_NOMBRE_BOT ?? 'AlertaBarrio EC',
    store,
    logger,
  })
  const app = crearApp({
    store,
    telegramActivo: Boolean(telegram),
  })
  const servidor = createServer(app).listen(puerto, '0.0.0.0', () =>
    logger.info(`alertas-node escuchando en ${puerto}`),
  )
  let consumidor
  try {
    consumidor = await iniciarConsumidor(store, telegram)
    logger.info('alertas-node consumiendo alertas.riesgo_alto')
  } catch (error) {
    logger.error('alertas-node: RabbitMQ no está disponible; REST sigue activo', error)
  }

  async function cerrar() {
    telegram?.stopPolling?.()
    await consumidor?.canal?.close().catch(() => undefined)
    await consumidor?.conexion?.close().catch(() => undefined)
    await new Promise((resolve) => servidor.close(resolve))
    await redis.quit().catch(() => undefined)
  }
  process.once('SIGINT', () => void cerrar().then(() => process.exit(0)))
  process.once('SIGTERM', () => void cerrar().then(() => process.exit(0)))
}

iniciar().catch((error) => {
  logger.error('alertas-node: no pudo iniciar', error)
  process.exitCode = 1
})
