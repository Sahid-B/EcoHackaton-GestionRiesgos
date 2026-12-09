import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  eventoSchema,
  validarSuscripcion,
  formatearAlerta,
  distanciaMetros,
} from '../src/contratos.js'
import { leerJsonTelegram, Telegram } from '../src/telegram.js'
import {
  ErrorTelegram,
  AlertaExpirada,
  SuscripcionCancelada,
} from '../src/errores.js'
import { configuracion } from '../src/config.js'

const fixture = (nombre) =>
  JSON.parse(
    readFileSync(
      new URL(`../../../docs/ejemplos/eventos/${nombre}.json`, import.meta.url),
    ),
  )
const datos = {
  chat_id: '9007199254740993',
  ciudad: 'guayaquil',
  lat: -2.170998,
  lon: -79.922359,
}
test('ambos ejemplos oficiales y el productor con correlación nula cumplen el contrato', () => {
  for (const nombre of ['riesgo_alto', 'riesgo_alto_sin_punto_seguro'])
    assert.ok(eventoSchema.parse(fixture(nombre)))
  const e = fixture('riesgo_alto')
  e.correlacion_id = null
  e.version = 2
  e.nuevo = true
  e.datos.nuevo = true
  assert.equal(eventoSchema.parse(e).nuevo, undefined)
  for (const cambio of [
    (e) => (e.datos.nivel_anterior = 'rojo'),
    (e) => (e.datos.expira_en = e.ocurrido_en),
    (e) => (e.datos.centroide.lat = 91),
    (e) => (e.datos.ciudad = 'quito'),
  ]) {
    const e = fixture('riesgo_alto')
    cambio(e)
    assert.equal(eventoSchema.safeParse(e).success, false)
  }
})
test('suscripción conserva IDs grandes, aplica defaults y valida cobertura y radio', () => {
  assert.deepEqual(validarSuscripcion(datos), {
    ...datos,
    radio_m: 1000,
    nivel_minimo: 'naranja',
  })
  for (const cambio of [
    { chat_id: 123 },
    { chat_id: '-123' },
    { lat: 20 },
    { radio_m: 99 },
    { radio_m: 10001 },
    { nivel_minimo: 'azul' },
    { lat: null },
  ]) {
    assert.throws(() => validarSuscripcion({ ...datos, ...cambio }))
  }
  assert.equal(distanciaMetros(datos, datos), 0)
  assert.ok(distanciaMetros(datos, { ...datos, lat: datos.lat + 0.01 }) > 1000)
})
test('mensaje usa la recomendación del productor, diferencia distancia de zona y no inventa refugios', () => {
  const e = fixture('riesgo_alto')
  const texto = formatearAlerta(e)
  assert.ok(texto.includes(e.datos.mensaje))
  assert.match(texto, /ROJO/)
  assert.match(texto, /centroide/)
  assert.match(texto, /Válida hasta/)
  e.datos.mensaje = 'a'.repeat(10000)
  e.datos.zona_nombre = 'z'.repeat(1000)
  e.datos.punto_seguro.nombre = 'p'.repeat(1000)
  assert.ok(formatearAlerta(e).length <= 4096)
  assert.match(
    formatearAlerta(fixture('riesgo_alto_sin_punto_seguro')),
    /no incluye un punto seguro/,
  )
})
test('parser Telegram conserva enteros grandes y rechaza contaminación de prototipos', () => {
  assert.equal(
    leerJsonTelegram('{"id":9007199254740993}').id,
    '9007199254740993',
  )
  assert.throws(() => leerJsonTelegram('{"__proto__":{}}'))
})
test('sin token el modo es desactivado; modo real no permite API alternativa', () => {
  assert.equal(
    configuracion({ RABBITMQ_URL: 'amqp://localhost' }).modo,
    'desactivado',
  )
  assert.throws(() =>
    configuracion({ RABBITMQ_URL: 'amqp://localhost', TELEGRAM_MODO: 'real' }),
  )
  assert.throws(() =>
    configuracion({
      RABBITMQ_URL: 'amqp://localhost',
      TELEGRAM_MODO: 'real',
      TELEGRAM_BOT_TOKEN: '123456:abcdefghijklmnopqrstuvwxyz',
      TELEGRAM_API_URL: 'https://otro.example',
    }),
  )
})

function cliente(responder, extras = {}) {
  return new Telegram(
    {
      api: 'http://localhost',
      token: '123456:secreto',
      modo: 'prueba',
      separacionEnviosMs: 0,
      separacionChatMs: 0,
    },
    {
      fetcher: async (url, opciones) => {
        assert.match(url.pathname, /^\/bot123456:secreto\//)
        return responder(
          url.pathname.split('/').at(-1),
          JSON.parse(opciones.body),
        )
      },
      ...extras,
    },
  )
}
test('cliente verifica identidad, manda texto sin parse_mode y preserva chat como string', async () => {
  const llamadas = []
  const t = cliente((metodo, cuerpo) => {
    llamadas.push({ metodo, cuerpo })
    return Response.json({
      ok: true,
      result:
        metodo === 'getMe'
          ? { id: 123, is_bot: true, username: 'ejemplo_bot' }
          : { message_id: 1 },
    })
  })
  await t.verificar()
  await t.enviar(datos.chat_id, '<mensaje>')
  assert.equal(llamadas[1].cuerpo.chat_id, datos.chat_id)
  assert.equal(llamadas[1].cuerpo.parse_mode, undefined)
  assert.equal(t.enlace('abc'), 'https://t.me/ejemplo_bot?start=abc')
})
test('fallos HTTP no revelan token, ni borran identidad por un chat bloqueado', async () => {
  const t = cliente(() => {
    throw new Error('123456:secreto')
  })
  await assert.rejects(
    t.verificar(),
    (e) => e instanceof ErrorTelegram && !String(e).includes('secreto'),
  )
  const u = cliente(() =>
    Response.json({ ok: false, error_code: 403 }, { status: 403 }),
  )
  u.info = { id: '123', username: 'ejemplo_bot' }
  await assert.rejects(u.enviar('123', 'a'), (e) => e.codigo === 403)
  assert.ok(u.info)
  u.fetcher = async () =>
    Response.json({ ok: false, error_code: 401 }, { status: 401 })
  await assert.rejects(u.llamar('getMe'))
  assert.equal(u.info, null)
})
test('429 espera retry_after y una alerta que vence en la espera no se envía', async () => {
  let ahora = 10000,
    llamadas = 0
  const t = cliente(
    () =>
      ++llamadas === 1
        ? Response.json(
            { ok: false, error_code: 429, parameters: { retry_after: 2 } },
            { status: 429 },
          )
        : Response.json({ ok: true, result: {} }),
    {
      reloj: () => ahora,
      dormir: async (ms) => {
        ahora += ms
      },
    },
  )
  await t.enviar('123', 'a')
  assert.equal(llamadas, 2)
  assert.equal(ahora, 12000)
  t.bloqueadoHasta = ahora + 5000
  await assert.rejects(
    t.enviar('123', 'a', { vence: ahora + 1000 }),
    AlertaExpirada,
  )
  assert.equal(llamadas, 2)
  t.bloqueadoHasta = 0
  await assert.rejects(
    t.enviar('123', 'a', { antesDeEnviar: async () => false }),
    SuscripcionCancelada,
  )
  assert.equal(llamadas, 2)
})
test('el cliente limita los reintentos a tres', async () => {
  let llamadas = 0
  const t = cliente(
    () => {
      llamadas++
      return Response.json({ ok: false, error_code: 503 }, { status: 503 })
    },
    { dormir: async () => {} },
  )
  await assert.rejects(t.enviar('123', 'a'))
  assert.equal(llamadas, 3)
})
