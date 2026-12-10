import amqp from 'amqplib'
import { setTimeout as esperar } from 'node:timers/promises'
import { log } from './errores.js'
import { UUID } from './contratos.js'

export async function atenderMensaje(
  mensaje,
  canal,
  procesador,
  { registrar = log, activo = () => true } = {},
) {
  let datos
  try {
    if (mensaje.content.length > 128 * 1024) throw new Error('Mensaje excesivo')
    datos = JSON.parse(mensaje.content.toString('utf8'))
    if (
      mensaje.properties.messageId &&
      mensaje.properties.messageId !== datos.evento_id
    )
      throw new Error('Identificador inconsistente')
    await procesador.procesar(datos)
    if (activo()) canal.ack(mensaje)
  } catch {
    registrar('evento_a_dlq', {
      ...(UUID.test(datos?.evento_id ?? '')
        ? { evento_id: datos.evento_id }
        : {}),
    })
    if (activo()) {
      try {
        canal.nack(mensaje, false, false)
      } catch {
        /* La conexión cerrada reentrega los no confirmados. */
      }
    }
  }
}

export class Mensajeria {
  constructor(config, repo, procesador, habilitado, registrar = log) {
    Object.assign(this, { config, repo, procesador, habilitado, registrar })
    this.estado = 'esperando_telegram'
  }
  async ejecutar(signal) {
    while (!signal.aborted) {
      if (!this.repo.listo || !this.habilitado()) {
        this.estado = 'esperando_telegram_o_redis'
        await esperar(1000, undefined, { signal }).catch(() => {})
        continue
      }
      let conexion, canal, pulso, cerrar
      let vivo = true
      let pendientes = Promise.resolve()
      try {
        conexion = await amqp.connect(this.config.rabbit, {
          timeout: 7000,
          clientProperties: { connection_name: 'alertas-node' },
        })
        conexion.on('error', () => this.registrar('rabbitmq_error'))
        let fin
        const cerrada = new Promise((resolve) => {
          fin = resolve
        })
        conexion.once('close', () => {
          vivo = false
          fin()
        })
        canal = await conexion.createChannel()
        canal.on('error', () => this.registrar('canal_rabbitmq_error'))
        canal.once('close', () => {
          vivo = false
          fin()
        })
        const dlx = `${this.config.exchange}.dlx`
        await canal.assertExchange(this.config.exchange, 'topic', {
          durable: true,
        })
        await canal.assertExchange(dlx, 'topic', { durable: true })
        await canal.assertQueue(this.config.dlq, { durable: true })
        await canal.bindQueue(this.config.dlq, dlx, 'dlq.#')
        await canal.assertQueue(this.config.cola, {
          durable: true,
          arguments: {
            'x-dead-letter-exchange': dlx,
            'x-dead-letter-routing-key': `dlq.${this.config.cola}`,
            'x-message-ttl': 3_600_000,
          },
        })
        await canal.bindQueue(
          this.config.cola,
          this.config.exchange,
          'alertas.riesgo_alto',
        )
        await canal.bindQueue(this.config.cola, this.config.exchange, 'alertas.pronostico_lluvia')
        await canal.prefetch(10)
        cerrar = () => {
          vivo = false
          void conexion.close().catch(() => {})
          fin()
        }
        signal.addEventListener('abort', cerrar, { once: true })
        pulso = setInterval(() => {
          if (!this.repo.listo || !this.habilitado()) cerrar()
        }, 1000)
        pulso.unref()
        await canal.consume(
          this.config.cola,
          (mensaje) => {
            if (!mensaje) return cerrar()
            pendientes = pendientes
              .then(async () => {
                if (!vivo || signal.aborted) return
                if (!this.repo.listo || !this.habilitado()) return cerrar()
                await atenderMensaje(mensaje, canal, this.procesador, {
                  registrar: this.registrar,
                  activo: () => vivo && !signal.aborted,
                })
              })
              .catch(() => cerrar())
          },
          { noAck: false },
        )
        this.estado = 'conectado'
        if (signal.aborted) cerrar()
        await cerrada
      } catch {
        this.registrar('rabbitmq_no_disponible')
      } finally {
        vivo = false
        clearInterval(pulso)
        if (cerrar) signal.removeEventListener('abort', cerrar)
        await canal?.close().catch(() => {})
        await conexion?.close().catch(() => {})
        await pendientes.catch(() => {})
        this.estado = 'desconectado'
      }
      if (!signal.aborted)
        await esperar(3000, undefined, { signal }).catch(() => {})
    }
    this.estado = 'detenido'
  }
}
