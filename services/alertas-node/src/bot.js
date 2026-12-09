import { setTimeout as esperar } from 'node:timers/promises'
import { ciudades, UUID, validarSuscripcion } from './contratos.js'
import { ErrorApi, ErrorTelegram, log } from './errores.js'

function idPrivado(valor) {
  if (typeof valor === 'number' && !Number.isSafeInteger(valor)) return null
  const texto = String(valor ?? '')
  return /^[1-9][0-9]{0,19}$/.test(texto) ? texto : null
}

export class Bot {
  constructor(
    repo,
    telegram,
    { reloj = () => Date.now(), registrar = log } = {},
  ) {
    Object.assign(this, { repo, telegram, reloj, registrar })
    this.estado = 'iniciando'
  }
  async ciudades(chatId) {
    await this.telegram.enviar(
      chatId,
      'Elige la ciudad de la ubicación para la que quieres recibir alertas.',
      {
        reply_markup: {
          inline_keyboard: Object.entries(ciudades).map(([slug, nombre]) => [
            { text: nombre, callback_data: `ciudad:${slug}` },
          ]),
        },
      },
    )
  }
  async solicitarUbicacion(chatId, ciudad) {
    await this.telegram.enviar(
      chatId,
      `Comparte la ubicación que quieres vigilar en ${ciudades[ciudad]}. Se guardará un punto por chat. Tu ubicación anterior seguirá activa hasta que envíes la nueva.`,
      {
        reply_markup: {
          keyboard: [
            [{ text: 'Compartir mi ubicación', request_location: true }],
          ],
          resize_keyboard: true,
          one_time_keyboard: true,
        },
      },
    )
  }
  async confirmar(chatId, id, ejecutar) {
    if (!UUID.test(id))
      throw new ErrorApi(
        422,
        'valor_no_aceptable',
        'El enlace de confirmación no es válido.',
      )
    const s = await this.repo.leer(id)
    if (!s || s.chat_id !== chatId || !s.usuario_id)
      throw new ErrorApi(
        404,
        'no_encontrado',
        'La solicitud no existe para este chat o ya caducó.',
      )
    if (ejecutar) {
      const activa = await this.repo.activar(id, chatId)
      await this.telegram.enviar(
        chatId,
        `Suscripción activada en ${ciudades[activa.ciudad]}: ${activa.lat}, ${activa.lon}; radio ${activa.radio_m} m; nivel mínimo ${activa.nivel_minimo}. Para cancelar, /baja.`,
        { reply_markup: { remove_keyboard: true } },
      )
    } else {
      await this.telegram.enviar(
        chatId,
        `¿Confirmas la solicitud de tu cuenta de AlertaBarrio?\n${ciudades[s.ciudad]} · ${s.lat}, ${s.lon}\nRadio: ${s.radio_m} m · Nivel mínimo: ${s.nivel_minimo}.\nConfirma solo si tú iniciaste esta solicitud.`,
        {
          reply_markup: {
            inline_keyboard: [
              [
                {
                  text: 'Confirmar mi suscripción',
                  callback_data: `confirmar:${id}`,
                },
              ],
            ],
          },
        },
      )
    }
  }
  async procesar(update) {
    const callback = update.callback_query
    const mensaje = callback?.message ?? update.message
    if (!mensaje || mensaje.chat?.type !== 'private') return
    const chatId = idPrivado(mensaje.chat.id)
    const emisor = idPrivado(callback?.from?.id ?? mensaje.from?.id)
    if (!chatId || emisor !== chatId) return
    if (
      !callback &&
      (!Number.isSafeInteger(mensaje.date) ||
        this.reloj() - mensaje.date * 1000 > 900_000)
    )
      return
    try {
      if (callback) {
        if (
          typeof callback.id !== 'string' ||
          typeof callback.data !== 'string'
        )
          return
        await this.telegram.llamar('answerCallbackQuery', {
          callback_query_id: callback.id,
        })
        const [accion, valor] = callback.data.split(':')
        if (accion === 'ciudad' && Object.hasOwn(ciudades, valor)) {
          await this.repo.guardarEstado(chatId, {
            ciudad: valor,
            radio_m: 1000,
            nivel_minimo: 'naranja',
          })
          await this.solicitarUbicacion(chatId, valor)
        } else if (accion === 'confirmar')
          await this.confirmar(chatId, valor, true)
        return
      }
      const texto = mensaje.text?.trim() ?? ''
      const [comandoConBot, argumento] = texto.split(/\s+/)
      const comando = comandoConBot?.split('@')[0]?.toLowerCase()
      if (comando === '/start') {
        if (argumento) return await this.confirmar(chatId, argumento, false)
        await this.telegram.enviar(
          chatId,
          `Hola. Soy AlertaBarrio EC. Tu chat_id es ${chatId}.\nPuedes recibir alertas por una ubicación que tú elijas. /baja las cancela y /desvincular elimina la asociación con tu cuenta.`,
        )
        return await this.ciudades(chatId)
      }
      if (['/baja', '/stop', '/desvincular'].includes(comando)) {
        await this.repo.baja(chatId, comando === '/desvincular')
        return await this.telegram.enviar(
          chatId,
          comando === '/desvincular'
            ? 'El chat quedó desvinculado y sus suscripciones fueron eliminadas.'
            : 'Tus alertas fueron canceladas. Usa /start para suscribirte otra vez.',
          { reply_markup: { remove_keyboard: true } },
        )
      }
      if (comando === '/ciudad') return await this.ciudades(chatId)
      const estado = await this.repo.estado(chatId)
      if (comando === '/radio' || comando === '/nivel') {
        const radio =
          comando === '/radio' ? Number(argumento) : (estado.radio_m ?? 1000)
        const nivel =
          comando === '/nivel' ? argumento : (estado.nivel_minimo ?? 'naranja')
        if (
          !Number.isInteger(radio) ||
          radio < 100 ||
          radio > 10_000 ||
          !['verde', 'amarillo', 'naranja', 'rojo'].includes(nivel)
        ) {
          return await this.telegram.enviar(
            chatId,
            'Usa /radio con un entero entre 100 y 10000 metros, o /nivel verde, amarillo, naranja o rojo.',
          )
        }
        await this.repo.guardarEstado(chatId, {
          ...estado,
          radio_m: radio,
          nivel_minimo: nivel,
        })
        const actual = await this.repo.actual(chatId)
        if (actual)
          await this.repo.guardarBot(
            validarSuscripcion({
              ...actual,
              radio_m: radio,
              nivel_minimo: nivel,
            }),
          )
        return await this.telegram.enviar(
          chatId,
          `Preferencias guardadas: radio ${radio} m y nivel mínimo ${nivel}.`,
        )
      }
      if (mensaje.location) {
        if (!estado.ciudad) return await this.ciudades(chatId)
        const datos = validarSuscripcion({
          chat_id: chatId,
          ciudad: estado.ciudad,
          lat: mensaje.location.latitude,
          lon: mensaje.location.longitude,
          radio_m: estado.radio_m ?? 1000,
          nivel_minimo: estado.nivel_minimo ?? 'naranja',
        })
        await this.repo.guardarBot(datos)
        return await this.telegram.enviar(
          chatId,
          `Listo: recibirás alertas en ${ciudades[datos.ciudad]}, a ${datos.radio_m} m de ${datos.lat}, ${datos.lon}, desde nivel ${datos.nivel_minimo}. /radio cambia el radio, /nivel cambia el nivel y /baja cancela.`,
          { reply_markup: { remove_keyboard: true } },
        )
      }
      await this.telegram.enviar(
        chatId,
        'Usa /start para elegir ciudad y ubicación; /radio 1000 o /nivel naranja para ajustar alertas; /baja para cancelar; /desvincular para borrar la asociación con tu cuenta.',
      )
    } catch (error) {
      if (error instanceof ErrorApi)
        return await this.telegram.enviar(chatId, error.message)
      throw error
    }
  }
  async ejecutar(signal) {
    while (!signal.aborted) {
      try {
        if (!this.repo.listo) throw new Error('Redis no disponible')
        const info = this.telegram.info ?? (await this.telegram.verificar())
        let offset = await this.repo.offset(info.id)
        const updates = await this.telegram.updates(offset, signal)
        this.estado = 'activo'
        if (!updates.length)
          await esperar(100, undefined, { signal }).catch(() => {})
        for (const update of updates) {
          if (signal.aborted) break
          if (update.update_id < offset) continue
          try {
            await this.procesar(update)
          } catch (error) {
            if (
              !(error instanceof ErrorTelegram) ||
              ![400, 403].includes(error.codigo)
            )
              throw error
            const chat = idPrivado(
              update.message?.chat?.id ??
                update.callback_query?.message?.chat?.id,
            )
            if (chat) await this.repo.baja(chat)
          }
          offset = update.update_id + 1
          await this.repo.guardarOffset(info.id, offset)
        }
      } catch (error) {
        if (signal.aborted) break
        this.estado =
          error instanceof ErrorTelegram && error.codigo === 409
            ? 'conflicto_polling_o_webhook'
            : 'reintentando'
        this.registrar('telegram_no_disponible', { estado: this.estado })
        const demora =
          error instanceof ErrorTelegram && error.codigo === 429
            ? Math.max(1, error.reintentarEn) * 1000
            : 3000
        await esperar(demora, undefined, { signal }).catch(() => {})
      }
    }
    this.estado = 'detenido'
  }
}
