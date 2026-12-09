import { randomUUID } from 'node:crypto'

const prefijo = 'alertas:'
const claveSuscriptor = (id) => `${prefijo}suscriptor:${id}`
const claveCiudad = (ciudad) => `${prefijo}ciudad:${ciudad}`
const claveUsuario = (usuarioId) => `${prefijo}usuario:${usuarioId}`
const claveChat = (chatId) => `${prefijo}chat:${chatId}`
const claveEvento = (eventoId, suscripcionId) =>
  `${prefijo}evento:${eventoId}:${suscripcionId}`
const claveUbicacion = (chatId) => `${prefijo}ubicacion:${chatId}`

function leerJson(valor) {
  if (!valor) return null
  try {
    return JSON.parse(valor)
  } catch {
    return null
  }
}

export class RedisStore {
  constructor(client) {
    this.client = client
  }

  async ping() {
    return (await this.client.ping()) === 'PONG'
  }

  async crearSuscripcion(usuarioId, datos) {
    const suscripcion = {
      suscripcion_id: randomUUID(),
      usuario_id: usuarioId,
      ...datos,
      creado_en: new Date().toISOString(),
    }
    await this.client
      .multi()
      .set(claveSuscriptor(suscripcion.suscripcion_id), JSON.stringify(suscripcion))
      .sAdd(claveCiudad(suscripcion.ciudad), suscripcion.suscripcion_id)
      .sAdd(claveUsuario(usuarioId), suscripcion.suscripcion_id)
      .sAdd(claveChat(suscripcion.chat_id), suscripcion.suscripcion_id)
      .exec()
    return suscripcion
  }

  async obtener(id) {
    return leerJson(await this.client.get(claveSuscriptor(id)))
  }

  async listarPorUsuario(usuarioId) {
    const ids = await this.client.sMembers(claveUsuario(usuarioId))
    if (!ids.length) return []
    const valores = await this.client.mGet(ids.map(claveSuscriptor))
    return valores.map(leerJson).filter(Boolean)
  }

  async listarPorCiudad(ciudad) {
    const ids = await this.client.sMembers(claveCiudad(ciudad))
    if (!ids.length) return []
    const valores = await this.client.mGet(ids.map(claveSuscriptor))
    return valores.map(leerJson).filter(Boolean)
  }

  async borrar(id) {
    const suscripcion = await this.obtener(id)
    if (!suscripcion) return null
    await this.client
      .multi()
      .del(claveSuscriptor(id))
      .sRem(claveCiudad(suscripcion.ciudad), id)
      .sRem(claveUsuario(suscripcion.usuario_id), id)
      .sRem(claveChat(suscripcion.chat_id), id)
      .exec()
    return suscripcion
  }

  async borrarPorChat(chatId) {
    const ids = await this.client.sMembers(claveChat(chatId))
    for (const id of ids) await this.borrar(id)
    return ids.length
  }

  async reservarEnvio(eventoId, suscripcionId) {
    return Boolean(
      await this.client.set(claveEvento(eventoId, suscripcionId), '1', {
        NX: true,
        EX: 86_400,
      }),
    )
  }

  async liberarEnvio(eventoId, suscripcionId) {
    await this.client.del(claveEvento(eventoId, suscripcionId))
  }

  async guardarUbicacion(chatId, ubicacion) {
    await this.client.set(claveUbicacion(chatId), JSON.stringify(ubicacion), {
      EX: 3_600,
    })
  }
}

export function urlRedis({
  url = process.env.REDIS_URL,
  host = process.env.REDIS_HOST ?? '127.0.0.1',
  puerto = process.env.REDIS_PUERTO ?? '6379',
  password = process.env.REDIS_PASSWORD,
  base = process.env.REDIS_BD_ALERTAS ?? '1',
} = {}) {
  if (url) return url
  const credenciales = password ? `:${encodeURIComponent(password)}@` : ''
  return `redis://${credenciales}${host}:${puerto}/${base}`
}
