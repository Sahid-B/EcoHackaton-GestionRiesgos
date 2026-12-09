import express from 'express'
import { createRequire } from 'node:module'
import { riesgoAltoSchema, suscripcionPeticionSchema } from './contratos.js'
import { alcanzaNivel, distanciaMetros, mensajeTelegram } from './geo.js'

const require = createRequire(import.meta.url)
const TelegramBot = require('node-telegram-bot-api')

const uuidV4 =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

function respuestaProblema(res, req, status, codigo, detail) {
  return res.status(status).type('application/problem+json').json({
    type: 'about:blank',
    title: status === 401 ? 'No autenticado' : 'Solicitud inválida',
    status,
    detail,
    codigo,
    ocurrido_en: new Date().toISOString(),
    instance: req.originalUrl,
  })
}

function usuarioDe(req) {
  const valor = req.get('X-Usuario-Id')?.trim()
  return valor && uuidV4.test(valor) ? valor : null
}

export function crearApp({ store, version = '1.0.0', telegramActivo = false }) {
  const app = express()
  app.disable('x-powered-by')
  app.use(express.json({ limit: '32kb' }))

  app.get('/salud', async (_req, res) => {
    try {
      const redis = typeof store.ping === 'function' ? await store.ping() : true
      if (!redis) throw new Error('Redis no respondió PONG')
      return res.json({
        estado: 'ok',
        servicio: 'alertas-node',
        version,
        telegram: telegramActivo ? 'configurado' : 'no_configurado',
      })
    } catch {
      return res.status(503).json({
        estado: 'degradado',
        servicio: 'alertas-node',
        version,
      })
    }
  })

  app.post('/suscripciones', async (req, res) => {
    const usuarioId = usuarioDe(req)
    if (!usuarioId)
      return respuestaProblema(
        res,
        req,
        401,
        'no_autenticado',
        'Se requiere un usuario autenticado por el Gateway.',
      )
    const datos = suscripcionPeticionSchema.safeParse(req.body)
    if (!datos.success)
      return respuestaProblema(
        res,
        req,
        400,
        'solicitud_invalida',
        'chat_id, ciudad, coordenadas, radio_m y nivel_minimo no cumplen el contrato.',
      )
    try {
      const suscripcion = await store.crearSuscripcion(usuarioId, datos.data)
      return res.status(201).json(suscripcion)
    } catch {
      return respuestaProblema(
        res,
        req,
        503,
        'dependencia_no_disponible',
        'No pudimos guardar la suscripción en este momento.',
      )
    }
  })

  app.get('/suscripciones/yo', async (req, res) => {
    const usuarioId = usuarioDe(req)
    if (!usuarioId)
      return respuestaProblema(
        res,
        req,
        401,
        'no_autenticado',
        'Se requiere un usuario autenticado por el Gateway.',
      )
    try {
      return res.json(await store.listarPorUsuario(usuarioId))
    } catch {
      return respuestaProblema(
        res,
        req,
        503,
        'dependencia_no_disponible',
        'No pudimos consultar tus suscripciones.',
      )
    }
  })

  app.delete('/suscripciones/:suscripcion_id', async (req, res) => {
    const usuarioId = usuarioDe(req)
    if (!usuarioId)
      return respuestaProblema(
        res,
        req,
        401,
        'no_autenticado',
        'Se requiere un usuario autenticado por el Gateway.',
      )
    const id = req.params.suscripcion_id
    if (!uuidV4.test(id))
      return respuestaProblema(
        res,
        req,
        404,
        'no_encontrado',
        'La suscripción no existe.',
      )
    try {
      const suscripcion = await store.obtener(id)
      if (!suscripcion)
        return respuestaProblema(
          res,
          req,
          404,
          'no_encontrado',
          'La suscripción no existe.',
        )
      if (suscripcion.usuario_id !== usuarioId)
        return respuestaProblema(
          res,
          req,
          403,
          'rol_insuficiente',
          'La suscripción pertenece a otro usuario.',
        )
      await store.borrar(id)
      return res.status(204).send()
    } catch {
      return respuestaProblema(
        res,
        req,
        503,
        'dependencia_no_disponible',
        'No pudimos eliminar la suscripción.',
      )
    }
  })

  app.use((error, _req, res, _next) => {
    if (error?.type === 'entity.parse.failed')
      return res.status(400).type('application/problem+json').json({
        type: 'about:blank',
        title: 'Solicitud inválida',
        status: 400,
        detail: 'El cuerpo no contiene JSON válido.',
        codigo: 'json_invalido',
        ocurrido_en: new Date().toISOString(),
      })
    return res.status(500).json({
      status: 500,
      detail: 'Error interno del servicio.',
      codigo: 'error_interno',
    })
  })
  return app
}

export async function procesarEvento(
  contenido,
  { store, telegram, ahora = () => new Date(), logger = console },
) {
  const evento = riesgoAltoSchema.safeParse(contenido)
  if (!evento.success) {
    logger.warn?.('alertas-node: evento riesgo_alto rechazado por contrato')
    return { estado: 'rechazado', enviados: 0, motivo: 'contrato_invalido' }
  }
  const datos = evento.data.datos
  if (new Date(datos.expira_en).getTime() <= ahora().getTime())
    return { estado: 'omitido', enviados: 0, motivo: 'alerta_expirada' }
  const candidatos = await store.listarPorCiudad(datos.ciudad)
  let enviados = 0
  let omitidos = 0
  let errores = 0
  for (const suscripcion of candidatos) {
    const distancia = distanciaMetros(suscripcion, datos.centroide)
    if (
      !alcanzaNivel(datos.nivel, suscripcion.nivel_minimo) ||
      distancia > suscripcion.radio_m
    ) {
      omitidos += 1
      continue
    }
    if (!telegram?.sendMessage) {
      omitidos += 1
      continue
    }
    const reservado = await store.reservarEnvio(
      evento.data.evento_id,
      suscripcion.suscripcion_id,
    )
    if (!reservado) {
      omitidos += 1
      continue
    }
    try {
      await telegram.sendMessage(suscripcion.chat_id, mensajeTelegram(datos))
      enviados += 1
    } catch (error) {
      errores += 1
      await store.liberarEnvio(
        evento.data.evento_id,
        suscripcion.suscripcion_id,
      )
      logger.error?.('alertas-node: no se pudo enviar una alerta', error)
    }
  }
  return { estado: 'procesado', enviados, omitidos, errores }
}

export function iniciarBotTelegram({ token, store, nombre = 'AlertaBarrio EC', logger = console }) {
  if (!token || token.startsWith('<')) return null
  const bot = new TelegramBot(token, { polling: true })
  bot.onText(/^\/start(?:\s+.*)?$/i, async (mensaje) => {
    const chatId = String(mensaje.chat.id)
    try {
      await bot.sendMessage(
        chatId,
        `Hola, soy ${nombre}. Comparte tu ubicación para preparar tus alertas y luego termina la suscripción desde la PWA. Tu ID de chat es ${chatId}.`,
        {
          reply_markup: {
            keyboard: [[{ text: 'Compartir ubicación', request_location: true }]],
            resize_keyboard: true,
            one_time_keyboard: true,
          },
        },
      )
    } catch (error) {
      logger.error?.('alertas-node: fallo al responder /start', error)
    }
  })
  bot.on('location', async (mensaje) => {
    if (!mensaje.location) return
    const chatId = String(mensaje.chat.id)
    try {
      await store.guardarUbicacion(chatId, {
        lat: mensaje.location.latitude,
        lon: mensaje.location.longitude,
        recibido_en: new Date().toISOString(),
      })
      await bot.sendMessage(
        chatId,
        'Ubicación guardada durante una hora. Vuelve a AlertaBarrio y usa este chat para activar la zona que quieres vigilar.',
      )
    } catch (error) {
      logger.error?.('alertas-node: fallo al guardar ubicación de Telegram', error)
    }
  })
  bot.onText(/^\/stop$/i, async (mensaje) => {
    const chatId = String(mensaje.chat.id)
    try {
      const eliminadas = await store.borrarPorChat(chatId)
      await bot.sendMessage(
        chatId,
        eliminadas
          ? `Listo. Eliminamos ${eliminadas} suscripción(es).`
          : 'No había suscripciones activas para este chat.',
      )
    } catch (error) {
      logger.error?.('alertas-node: fallo al procesar /stop', error)
    }
  })
  bot.on('polling_error', (error) =>
    logger.error?.('alertas-node: error de polling de Telegram', error),
  )
  return bot
}
