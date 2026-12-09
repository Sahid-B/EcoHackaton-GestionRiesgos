import JSONbig from 'json-bigint'
import { setTimeout as esperar } from 'node:timers/promises'
import {
  AlertaExpirada,
  ErrorTelegram,
  SuscripcionCancelada,
} from './errores.js'

const json = JSONbig({
  storeAsString: true,
  protoAction: 'error',
  constructorAction: 'error',
})
export const leerJsonTelegram = (texto) => json.parse(texto)

export class Telegram {
  constructor(
    config,
    {
      fetcher = fetch,
      dormir = esperar,
      reloj = () => Date.now(),
      signal,
    } = {},
  ) {
    Object.assign(this, { config, fetcher, dormir, reloj, signal })
    this.info = null
    this.cola = Promise.resolve()
    this.ultimoEnvio = 0
    this.bloqueadoHasta = 0
    this.porChat = new Map()
  }
  get disponible() {
    return !!this.info && this.config.modo !== 'desactivado'
  }
  async llamar(metodo, datos = {}, { signal, timeout = 15_000 } = {}) {
    const abortar = AbortSignal.timeout(timeout)
    const combinado = AbortSignal.any([
      abortar,
      ...[signal, this.signal].filter(Boolean),
    ])
    let respuesta, cuerpo
    try {
      respuesta = await this.fetcher(
        new URL(`/bot${this.config.token}/${metodo}`, this.config.api),
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(datos),
          signal: combinado,
        },
      )
      const texto = await respuesta.text()
      if (texto.length > 2_000_000)
        throw new Error('Respuesta demasiado grande')
      cuerpo = leerJsonTelegram(texto)
    } catch {
      throw new ErrorTelegram(502)
    }
    if (!respuesta.ok || cuerpo.ok !== true) {
      const codigo = Number(cuerpo.error_code || respuesta.status)
      if ([401, 404].includes(codigo)) this.info = null
      const demora = Number(cuerpo.parameters?.retry_after)
      throw new ErrorTelegram(
        codigo,
        Number.isSafeInteger(demora) && demora >= 0 && demora <= 86400
          ? demora
          : 1,
      )
    }
    return cuerpo.result
  }
  async verificar() {
    const info = await this.llamar('getMe')
    if (
      info?.is_bot !== true ||
      !/^[1-9][0-9]{0,19}$/.test(String(info.id ?? '')) ||
      !/^[a-zA-Z0-9_]{5,32}$/.test(info.username ?? '')
    )
      throw new ErrorTelegram(502)
    this.info = { id: String(info.id), username: info.username }
    return this.info
  }
  enlace(id) {
    return this.info ? `https://t.me/${this.info.username}?start=${id}` : null
  }
  async updates(offset, signal) {
    const resultado = await this.llamar(
      'getUpdates',
      {
        offset,
        timeout: this.config.pollSegundos,
        limit: 100,
        allowed_updates: ['message', 'callback_query'],
      },
      { signal, timeout: (this.config.pollSegundos + 10) * 1000 },
    )
    if (
      !Array.isArray(resultado) ||
      resultado.some(
        (u) => !Number.isSafeInteger(u.update_id) || u.update_id < 0,
      )
    )
      throw new ErrorTelegram(502)
    return resultado.sort((a, b) => a.update_id - b.update_id)
  }
  enviar(chatId, texto, { vence = Infinity, antesDeEnviar, ...opciones } = {}) {
    const limiteLocal = this.reloj() + 30_000
    const tarea = this.cola.then(async () => {
      for (let intento = 0; intento < 3; intento++) {
        const ahora = this.reloj()
        const demora = Math.max(
          0,
          this.bloqueadoHasta - ahora,
          this.ultimoEnvio + this.config.separacionEnviosMs - ahora,
          (this.porChat.get(chatId) ?? 0) +
            this.config.separacionChatMs -
            ahora,
        )
        if (ahora + demora >= vence) throw new AlertaExpirada()
        if (ahora + demora >= limiteLocal) throw new ErrorTelegram(503)
        if (demora)
          await this.dormir(demora, undefined, { signal: this.signal })
        if (this.reloj() >= vence) throw new AlertaExpirada()
        if (antesDeEnviar && !(await antesDeEnviar()))
          throw new SuscripcionCancelada()
        this.ultimoEnvio = this.reloj()
        this.porChat.set(chatId, this.ultimoEnvio)
        // Solo se conserva el historial reciente del limitador, no las ubicaciones.
        for (const [id, momento] of this.porChat)
          if (momento < this.ultimoEnvio - 60_000) this.porChat.delete(id)
        try {
          return await this.llamar('sendMessage', {
            chat_id: String(chatId),
            text: texto,
            link_preview_options: { is_disabled: true },
            ...opciones,
          })
        } catch (error) {
          if (error instanceof ErrorTelegram && error.codigo === 429)
            this.bloqueadoHasta = Math.max(
              this.bloqueadoHasta,
              this.reloj() + Math.max(1, error.reintentarEn) * 1000,
            )
          if (
            !(error instanceof ErrorTelegram) ||
            error.permanente ||
            intento === 2
          )
            throw error
          const espera =
            error.codigo === 429
              ? Math.max(1, error.reintentarEn) * 1000
              : 500 * 2 ** intento
          if (this.reloj() + espera >= vence) throw new AlertaExpirada()
          if (this.reloj() + espera >= limiteLocal) throw error
          await this.dormir(espera, undefined, { signal: this.signal })
        }
      }
    })
    this.cola = tarea.catch(() => {})
    return tarea
  }
}
