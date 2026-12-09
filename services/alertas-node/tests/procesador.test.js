import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Procesador } from '../src/procesador.js'
import { ErrorTelegram } from '../src/errores.js'
import { atenderMensaje } from '../src/mensajeria.js'

const ahora = Date.parse('2026-12-08T16:00:00.000Z')
const evento = () =>
  JSON.parse(
    readFileSync(
      new URL(
        '../../../docs/ejemplos/eventos/riesgo_alto.json',
        import.meta.url,
      ),
    ),
  )
function contexto() {
  const enviados = [],
    vistos = new Set(),
    subs = [
      { suscripcion_id: 'a', chat_id: '123', activa: true },
      { suscripcion_id: 'b', chat_id: '456', activa: true },
    ]
  const repo = {
    fin: false,
    procesado: async () => repo.fin,
    finalizar: async () => {
      repo.fin = true
    },
    bloquear: async () => true,
    renovar: async () => true,
    desbloquear: async () => {},
    destinatarios: async () => subs,
    visto: async (_, chat) => vistos.has(chat),
    leer: async (id) => subs.find((s) => s.suscripcion_id === id),
    elegible: (s) => s?.activa,
    entregado: async (_, chat) => vistos.add(chat),
    baja: async (chat) => {
      subs.find((s) => s.chat_id === chat).activa = false
    },
  }
  const telegram = {
    enviar: async (chat) => {
      enviados.push(chat)
    },
  }
  const p = new Procesador(repo, telegram, {
    reloj: () => ahora,
    registrar: () => {},
  })
  return { p, repo, telegram, enviados, vistos, subs }
}
test('evento duplicado solo entrega una vez por destinatario', async () => {
  const { p, enviados } = contexto()
  await p.procesar(evento())
  assert.equal(await p.procesar(evento()), 'duplicado')
  assert.deepEqual(enviados, ['123', '456'])
})
test('fallo parcial conserva entregas y una reejecución solo envía las pendientes', async () => {
  const c = contexto()
  let fallar = true
  c.telegram.enviar = async (chat) => {
    if (chat === '456' && fallar) throw new ErrorTelegram(503)
    c.enviados.push(chat)
  }
  await assert.rejects(c.p.procesar(evento()))
  assert.equal(c.repo.fin, false)
  fallar = false
  await c.p.procesar(evento())
  assert.deepEqual(c.enviados, ['123', '456'])
})
test('alertas vencidas se confirman sin envío', async () => {
  const c = contexto()
  const e = evento()
  e.datos.expira_en = '2026-12-08T15:00:00.000Z'
  assert.equal(await c.p.procesar(e), 'expirado')
  assert.deepEqual(c.enviados, [])
})
test('403 da de baja al chat; 401 no elimina suscripciones ni finaliza el evento', async () => {
  const c = contexto()
  c.telegram.enviar = async (chat) => {
    if (chat === '123') throw new ErrorTelegram(403)
    c.enviados.push(chat)
  }
  await c.p.procesar(evento())
  assert.equal(c.subs[0].activa, false)
  assert.deepEqual(c.enviados, ['456'])
  const d = contexto()
  d.telegram.enviar = async () => {
    throw new ErrorTelegram(401)
  }
  await assert.rejects(d.p.procesar(evento()))
  assert.equal(d.subs[0].activa, true)
  assert.equal(d.repo.fin, false)
})
test('relee la suscripción antes del envío y cancela si fue dada de baja', async () => {
  const c = contexto()
  c.subs[0].activa = false
  await c.p.procesar(evento())
  assert.deepEqual(c.enviados, ['456'])
})
test('espera de bloqueo se cancela al cerrar el servicio', async () => {
  const c = contexto()
  const abortar = new AbortController()
  abortar.abort()
  c.repo.bloquear = async () => false
  const p = new Procesador(c.repo, c.telegram, {
    reloj: () => ahora,
    signal: abortar.signal,
  })
  await assert.rejects(p.procesar(evento()), { name: 'AbortError' })
})
test('AMQP confirma solo después del procesamiento y manda fallos a DLQ sin requeue', async () => {
  const orden = [],
    e = evento(),
    mensaje = {
      content: Buffer.from(JSON.stringify(e)),
      properties: { messageId: e.evento_id },
    }
  const canal = {
    ack: () => orden.push('ack'),
    nack: (_, multiple, requeue) => orden.push(['nack', multiple, requeue]),
  }
  await atenderMensaje(mensaje, canal, {
    procesar: async () => orden.push('procesado'),
  })
  assert.deepEqual(orden, ['procesado', 'ack'])
  orden.length = 0
  await atenderMensaje(
    { ...mensaje, content: Buffer.from('{invalido') },
    canal,
    { procesar: async () => assert.fail() },
    { registrar: () => {} },
  )
  assert.deepEqual(orden, [['nack', false, false]])
  orden.length = 0
  await atenderMensaje(
    { ...mensaje, properties: { messageId: 'diferente' } },
    canal,
    { procesar: async () => assert.fail() },
    { registrar: () => {} },
  )
  assert.deepEqual(orden, [['nack', false, false]])
})
