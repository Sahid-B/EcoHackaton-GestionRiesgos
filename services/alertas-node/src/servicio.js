import { createClient } from 'redis'
import { Repositorio } from './repositorio.js'
import { Telegram } from './telegram.js'
import { Bot } from './bot.js'
import { Procesador } from './procesador.js'
import { Mensajeria } from './mensajeria.js'
import { crearHttp } from './http.js'
import { log } from './errores.js'

export async function iniciarServicio(config, { registrar = log } = {}) {
  const redis = createClient({
    socket: {
      host: config.redisHost,
      port: config.redisPuerto,
      connectTimeout: 5000,
      reconnectStrategy: (intentos) => Math.min(3000, 200 + intentos * 200),
    },
    password: config.redisPassword,
    database: config.redisBd,
    disableOfflineQueue: true,
  })
  redis.on('error', () => registrar('redis_no_disponible'))
  await redis.connect()
  const abortar = new AbortController()
  const repo = new Repositorio(redis, config.prefijo)
  const telegram = new Telegram(config, { signal: abortar.signal })
  const bot = new Bot(repo, telegram, { registrar })
  const procesador = new Procesador(repo, telegram, {
    registrar,
    signal: abortar.signal,
  })
  const mensajeria = new Mensajeria(
    config,
    repo,
    procesador,
    () => telegram.disponible && bot.estado === 'activo',
    registrar,
  )
  const activado = config.modo !== 'desactivado'
  const estado = () => ({
    telegram_modo: config.modo,
    telegram_estado: activado ? bot.estado : 'desactivado',
    mensajeria_estado: activado ? mensajeria.estado : 'desactivado',
    alertas_activas:
      activado &&
      repo.listo &&
      telegram.disponible &&
      bot.estado === 'activo' &&
      mensajeria.estado === 'conectado',
  })
  const app = crearHttp(repo, telegram, estado)
  const servidor = await new Promise((resolve, reject) => {
    const server = app.listen(config.puerto, config.host, () => resolve(server))
    server.once('error', reject)
  })
  const tareas = activado
    ? [bot.ejecutar(abortar.signal), mensajeria.ejecutar(abortar.signal)]
    : []
  registrar('servicio_iniciado', { telegram_modo: config.modo })
  return {
    servidor,
    repo,
    telegram,
    estado,
    async cerrar() {
      abortar.abort()
      await new Promise((resolve) => servidor.close(resolve))
      await Promise.allSettled(tareas)
      await redis.quit().catch(() => redis.destroy())
    },
  }
}
