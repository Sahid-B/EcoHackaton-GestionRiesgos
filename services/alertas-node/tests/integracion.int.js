import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { setTimeout as esperar } from 'node:timers/promises'
import amqp from 'amqplib'
import { configuracion } from '../src/config.js'
import { iniciarServicio } from '../src/servicio.js'
import { Repositorio } from '../src/repositorio.js'

async function hasta(comprobar, descripcion) {
  const limite = Date.now() + 12000
  while (Date.now() < limite) {
    const resultado = await comprobar()
    if (resultado) return resultado
    await esperar(50)
  }
  throw new Error(`Tiempo agotado: ${descripcion}`)
}
const evento = () => {
  const e = JSON.parse(
    readFileSync(
      new URL(
        '../../../docs/ejemplos/eventos/riesgo_alto.json',
        import.meta.url,
      ),
    ),
  )
  e.evento_id = randomUUID()
  e.ocurrido_en = new Date().toISOString()
  e.datos.expira_en = new Date(Date.now() + 3600000).toISOString()
  return e
}

test(
  'HTTP, bot simulado, Redis GEO y RabbitMQ reales',
  { timeout: 90000 },
  async (t) => {
    const identificador = `prueba-alertas-${randomUUID()}`
    const usuario = randomUUID(),
      otroUsuario = randomUUID(),
      chat = '9007199254740993'
    const entregas = [],
      updates = []
    let updateId = 0,
      servicio,
      conexion,
      canal
    const simulador = createServer(async (req, res) => {
      let raw = ''
      for await (const parte of req) raw += parte
      const datos = JSON.parse(raw || '{}'),
        metodo = req.url.split('/').at(-1)
      let result = true
      if (metodo === 'getMe')
        result = { id: 123456, is_bot: true, username: 'prueba_alertas_bot' }
      else if (metodo === 'getUpdates')
        result = updates.filter((u) => u.update_id >= (datos.offset ?? 0))
      else if (metodo === 'sendMessage') {
        entregas.push(datos)
        result = { message_id: entregas.length }
      }
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ ok: true, result }))
    })
    await new Promise((resolve) => simulador.listen(0, '127.0.0.1', resolve))
    const rabbit = new URL(
      process.env.TEST_RABBITMQ_URL ??
        process.env.RABBITMQ_URL ??
        'amqp://ci:solo-pruebas@localhost:5672',
    )
    if (rabbit.hostname === 'rabbitmq') rabbit.hostname = '127.0.0.1'
    const config = configuracion({
      ...process.env,
      PUERTO_ALERTAS: '0',
      ALERTAS_HOST: '127.0.0.1',
      REDIS_HOST: process.env.TEST_REDIS_HOST ?? '127.0.0.1',
      REDIS_PUERTO: process.env.TEST_REDIS_PUERTO ?? '6379',
      REDIS_BD_ALERTAS: '1',
      REDIS_PREFIJO_ALERTAS: identificador + ':',
      TELEGRAM_MODO: 'prueba',
      TELEGRAM_API_URL: `http://127.0.0.1:${simulador.address().port}`,
      TELEGRAM_BOT_TOKEN: '123456:token-simulado-sin-acceso-real',
      TELEGRAM_POLL_SEGUNDOS: '1',
      TELEGRAM_SEPARACION_ENVIOS_MS: '0',
      TELEGRAM_SEPARACION_CHAT_MS: '0',
      RABBITMQ_URL: rabbit.href,
      RABBITMQ_EXCHANGE: identificador,
      ALERTAS_COLA: identificador,
      ALERTAS_DLQ: identificador + '-dlq',
    })
    const insertar = (mensaje) => {
      const update = { update_id: ++updateId, ...mensaje }
      updates.push(update)
      return update.update_id + 1
    }
    const mensaje = (texto, extra = {}, id = chat) => ({
      message: {
        date: Math.floor(Date.now() / 1000),
        chat: { id, type: 'private' },
        from: { id },
        ...(texto ? { text: texto } : {}),
        ...extra,
      },
    })
    const callback = (data, id = chat) => ({
      callback_query: {
        id: randomUUID(),
        data,
        from: { id },
        message: { chat: { id, type: 'private' } },
      },
    })
    const enviarUpdate = async (update) => {
      const offset = insertar(update)
      await hasta(
        async () => (await servicio.repo.offset('123456')) >= offset,
        'procesamiento del comando del bot',
      )
    }
    try {
      servicio = await iniciarServicio(config, { registrar: () => {} })
      await hasta(
        () => servicio.estado().alertas_activas,
        'arranque de Telegram y RabbitMQ',
      )
      conexion = await amqp.connect(config.rabbit)
      canal = await conexion.createConfirmChannel()
      const base = `http://127.0.0.1:${servicio.servidor.address().port}`
      const headers = {
        'Content-Type': 'application/json',
        'X-Usuario-Id': usuario,
        'X-Usuario-Rol': 'ciudadano',
      }
      const datos = {
        chat_id: chat,
        ciudad: 'guayaquil',
        ...evento().datos.centroide,
        radio_m: 1000,
        nivel_minimo: 'naranja',
      }
      const publicar = async (e) => {
        canal.publish(
          config.exchange,
          'alertas.riesgo_alto',
          Buffer.from(JSON.stringify(e)),
          { persistent: true, messageId: e.evento_id },
        )
        await canal.waitForConfirms()
      }

      await t.test(
        'la API exige identidad y devuelve RFC 9457 sin filtrar errores internos',
        async () => {
          const respuesta = await fetch(base + '/suscripciones', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(datos),
          })
          assert.equal(respuesta.status, 401)
          assert.match(
            respuesta.headers.get('content-type'),
            /application\/problem\+json/,
          )
          assert.equal((await respuesta.json()).codigo, 'no_autenticado')
          const invalida = await fetch(base + '/suscripciones', {
            method: 'POST',
            headers,
            body: '{invalido',
          })
          assert.equal(invalida.status, 400)
        },
      )
      let pendiente
      await t.test(
        'POST guarda pendiente; solo el mismo chat puede confirmar la asociación',
        async () => {
          const r = await fetch(base + '/suscripciones', {
            method: 'POST',
            headers,
            body: JSON.stringify({
              ...datos,
              usuario_id: otroUsuario,
              activa: true,
            }),
          })
          assert.equal(r.status, 201)
          pendiente = await r.json()
          assert.equal(pendiente.usuario_id, usuario)
          assert.equal(pendiente.chat_id, chat)
          assert.equal(pendiente.activa, false)
          assert.ok(
            pendiente.enlace_telegram.startsWith(
              'https://t.me/prueba_alertas_bot?start=',
            ),
          )
          assert.equal(
            (await servicio.repo.destinatarios(evento().datos)).length,
            0,
          )
          assert.ok(
            (await servicio.repo.redis.ttl(
              servicio.repo.clave(`suscriptor:${pendiente.suscripcion_id}`),
            )) > 0,
          )
          await assert.rejects(
            servicio.repo.activar(pendiente.suscripcion_id, '123'),
            (e) => e.status === 403,
          )
          await enviarUpdate(mensaje(`/start ${pendiente.suscripcion_id}`))
          assert.equal(
            (await servicio.repo.leer(pendiente.suscripcion_id)).activa,
            false,
          )
          await enviarUpdate(callback(`confirmar:${pendiente.suscripcion_id}`))
          assert.equal(
            (await servicio.repo.leer(pendiente.suscripcion_id)).activa,
            true,
          )
          assert.equal(
            await servicio.repo.redis.ttl(
              servicio.repo.clave(`suscriptor:${pendiente.suscripcion_id}`),
            ),
            -1,
          )
          const r2 = await fetch(base + '/suscripciones', {
            method: 'POST',
            headers: { ...headers, 'X-Usuario-Id': otroUsuario },
            body: JSON.stringify(datos),
          })
          assert.equal(r2.status, 403)
        },
      )
      await t.test(
        'CRUD protege propiedad y conserva identidad después de reconectar el repositorio',
        async () => {
          const lista = await (
            await fetch(base + '/suscripciones/yo', { headers })
          ).json()
          assert.equal(lista.length, 1)
          assert.equal(lista[0].enlace_telegram, null)
          const nuevo = new Repositorio(servicio.repo.redis, config.prefijo)
          assert.equal((await nuevo.listar(usuario))[0].chat_id, chat)
          const r = await fetch(
            `${base}/suscripciones/${pendiente.suscripcion_id}`,
            {
              method: 'DELETE',
              headers: { ...headers, 'X-Usuario-Id': otroUsuario },
            },
          )
          assert.equal(r.status, 403)
        },
      )
      await t.test(
        'RabbitMQ entrega solo a la ciudad, distancia y nivel adecuados; deduplica evento',
        async () => {
          await servicio.repo.guardarBot({
            ...datos,
            chat_id: '1001',
            ciudad: 'babahoyo',
          })
          await servicio.repo.guardarBot({
            ...datos,
            chat_id: '1002',
            lat: datos.lat + 0.1,
          })
          await servicio.repo.guardarBot({
            ...datos,
            chat_id: '1003',
            nivel_minimo: 'rojo',
          })
          const e = evento()
          e.datos.nivel = 'naranja'
          e.correlacion_id = null
          e.version = 2
          e.datos.campo_futuro = true
          const antes = entregas.length
          await publicar(e)
          await hasta(
            () => servicio.repo.procesado(e.evento_id),
            'alerta procesada',
          )
          assert.equal(entregas.length, antes + 1)
          assert.equal(entregas.at(-1).chat_id, chat)
          assert.ok(entregas.at(-1).text.includes(e.datos.mensaje))
          assert.match(entregas.at(-1).text, /Punto seguro indicado/)
          await publicar(e)
          await hasta(
            async () =>
              (await canal.checkQueue(config.cola)).messageCount === 0,
            'duplicado consumido',
          )
          await esperar(250)
          assert.equal(entregas.length, antes + 1)
        },
      )
      await t.test(
        'eventos vencidos no envían; mensajes malformados van a DLQ',
        async () => {
          const antes = entregas.length,
            e = evento()
          e.ocurrido_en = new Date(Date.now() - 7200000).toISOString()
          e.datos.expira_en = new Date(Date.now() - 3600000).toISOString()
          await publicar(e)
          await hasta(
            () => servicio.repo.procesado(e.evento_id),
            'evento vencido confirmado',
          )
          assert.equal(entregas.length, antes)
          canal.publish(
            config.exchange,
            'alertas.riesgo_alto',
            Buffer.from('{malformado'),
          )
          await canal.waitForConfirms()
          const rechazado = await hasta(
            () => canal.get(config.dlq, { noAck: true }),
            'mensaje en DLQ',
          )
          assert.equal(rechazado.content.toString(), '{malformado')
        },
      )
      await t.test(
        '/start, ciudad y GPS reemplazan la ubicación y mantienen propietario; /baja cancela',
        async () => {
          await enviarUpdate(mensaje('/start'))
          assert.ok(
            entregas.some((e) => e.text.includes(`Tu chat_id es ${chat}`)),
          )
          await enviarUpdate(callback('ciudad:esmeraldas'))
          await enviarUpdate(
            mensaje(null, {
              location: { latitude: 0.9682, longitude: -79.6517 },
            }),
          )
          const actual = await servicio.repo.actual(chat)
          assert.equal(actual.ciudad, 'esmeraldas')
          assert.equal(actual.usuario_id, usuario)
          assert.equal((await servicio.repo.listar(usuario)).length, 1)
          await enviarUpdate(mensaje('/radio 3000'))
          await enviarUpdate(mensaje('/nivel rojo'))
          assert.equal((await servicio.repo.actual(chat)).radio_m, 3000)
          assert.equal((await servicio.repo.actual(chat)).nivel_minimo, 'rojo')
          await enviarUpdate(mensaje('/baja'))
          assert.equal(await servicio.repo.actual(chat), null)
          await assert.rejects(
            servicio.repo.crearApi(datos, otroUsuario),
            (e) => e.status === 403,
          )
          await enviarUpdate(mensaje('/desvincular'))
          assert.equal(
            (await servicio.repo.crearApi(datos, otroUsuario)).activa,
            false,
          )
        },
      )
      await t.test(
        'Lua protege locks y la cuota de pendientes; elimina índices caducados',
        async () => {
          const id = randomUUID()
          assert.equal(await servicio.repo.bloquear(id, 'uno'), true)
          assert.equal(await servicio.repo.bloquear(id, 'dos'), false)
          await servicio.repo.desbloquear(id, 'dos')
          assert.equal(await servicio.repo.renovar(id, 'uno'), true)
          await servicio.repo.desbloquear(id, 'uno')
          assert.equal(await servicio.repo.renovar(id, 'uno'), false)
          const propietario = randomUUID()
          for (let i = 0; i < 20; i++)
            await servicio.repo.crearApi(
              { ...datos, chat_id: String(2000 + i) },
              propietario,
            )
          await assert.rejects(
            servicio.repo.crearApi({ ...datos, chat_id: '3000' }, propietario),
            (e) => e.status === 422,
          )
          const [s] = await servicio.repo.listar(propietario)
          await servicio.repo.redis.del(
            servicio.repo.clave(`suscriptor:${s.suscripcion_id}`),
          )
          assert.equal((await servicio.repo.listar(propietario)).length, 19)
        },
      )
    } finally {
      if (servicio) {
        await servicio.cerrar()
        // El cliente principal ya cerró; conectar uno temporal para limpiar SOLO el prefijo propio.
        const cliente = servicio.repo.redis.duplicate()
        cliente.on('error', () => {})
        await cliente.connect()
        try {
          const claves = []
          for await (const grupo of cliente.scanIterator({
            MATCH: config.prefijo + '*',
            COUNT: 100,
          }))
            claves.push(...grupo)
          if (claves.length) await cliente.unlink(claves)
        } finally {
          await cliente.quit()
        }
      }
      if (canal) {
        await canal.deleteQueue(config.cola)
        await canal.deleteQueue(config.dlq)
        await canal.deleteExchange(config.exchange)
        await canal.deleteExchange(config.exchange + '.dlx')
        await canal.close()
      }
      if (conexion) await conexion.close()
      await new Promise((resolve) => simulador.close(resolve))
    }
  },
)
