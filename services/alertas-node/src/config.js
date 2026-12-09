function entero(valor, defecto, minimo, maximo) {
  const numero = Number(valor ?? defecto)
  if (!Number.isInteger(numero) || numero < minimo || numero > maximo)
    throw new Error('Configuración numérica de Alertas inválida.')
  return numero
}

export function configuracion(env = process.env) {
  const token = env.TELEGRAM_BOT_TOKEN?.trim() ?? ''
  const configurado = /^\d{5,}:[\w-]{20,}$/.test(token)
  const solicitado = env.TELEGRAM_MODO ?? 'auto'
  const modo =
    solicitado === 'auto' ? (configurado ? 'real' : 'desactivado') : solicitado
  if (!['real', 'prueba', 'desactivado'].includes(modo))
    throw new Error('TELEGRAM_MODO inválido.')
  if (modo === 'real' && !configurado)
    throw new Error('Configura TELEGRAM_BOT_TOKEN para activar el bot.')
  const api = new URL(env.TELEGRAM_API_URL ?? 'https://api.telegram.org')
  if (
    api.username ||
    api.password ||
    api.search ||
    api.hash ||
    api.pathname !== '/'
  )
    throw new Error(
      'TELEGRAM_API_URL debe ser una base sin credenciales ni ruta.',
    )
  if (modo === 'real' && api.href !== 'https://api.telegram.org/')
    throw new Error('El modo real solo utiliza la API oficial de Telegram.')
  if (
    modo === 'prueba' &&
    (api.hostname === 'api.telegram.org' ||
      !['http:', 'https:'].includes(api.protocol))
  )
    throw new Error('El modo prueba requiere un servidor de Telegram simulado.')
  const prefijo = env.REDIS_PREFIJO_ALERTAS ?? 'alertas:'
  if (!/^[a-zA-Z0-9:_-]{1,100}:$/.test(prefijo))
    throw new Error('REDIS_PREFIJO_ALERTAS inválido.')
  const rabbit = env.RABBITMQ_URL
  if (!rabbit || !['amqp:', 'amqps:'].includes(new URL(rabbit).protocol))
    throw new Error('Configura RABBITMQ_URL.')
  return {
    puerto: entero(env.PUERTO_ALERTAS, 3000, 0, 65535),
    host: env.ALERTAS_HOST ?? '127.0.0.1',
    redisHost: env.REDIS_HOST ?? 'localhost',
    redisPuerto: entero(env.REDIS_PUERTO, 6379, 1, 65535),
    redisPassword: env.REDIS_PASSWORD || undefined,
    redisBd: entero(env.REDIS_BD_ALERTAS, 1, 0, 15),
    prefijo,
    rabbit,
    exchange: env.RABBITMQ_EXCHANGE ?? 'alertabarrio.eventos',
    cola: env.ALERTAS_COLA ?? 'alertas.riesgo_alto',
    dlq: env.ALERTAS_DLQ ?? 'dlq.todos',
    modo,
    token,
    api: api.href,
    pollSegundos: entero(env.TELEGRAM_POLL_SEGUNDOS, 25, 1, 50),
    separacionEnviosMs: entero(
      env.TELEGRAM_SEPARACION_ENVIOS_MS,
      50,
      modo === 'prueba' ? 0 : 35,
      10000,
    ),
    separacionChatMs: entero(
      env.TELEGRAM_SEPARACION_CHAT_MS,
      1050,
      modo === 'prueba' ? 0 : 1000,
      10000,
    ),
  }
}
