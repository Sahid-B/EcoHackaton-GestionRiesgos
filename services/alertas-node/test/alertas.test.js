import { after, before, describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { crearApp, procesarEvento } from '../src/app.js'
import { distanciaMetros } from '../src/geo.js'

const usuario = '3f1a2b4c-5d6e-4f70-8a91-b2c3d4e5f607'
const suscripcionId = 'd4c3b2a1-8e7f-4d6c-9b5a-1f2e3d4c5b6a'

function evento(expiraEn = '2099-12-08T20:40:55.300Z') {
  return {
    evento_id: '2c6f3f7a-5b8d-4e1a-9c2b-7d8e9f0a1b2c',
    tipo: 'riesgo_alto',
    version: 1,
    ocurrido_en: '2026-12-08T14:36:10.004Z',
    origen: 'riesgo-net',
    datos: {
      zona_id: 'b1e4d2a0-9f3c-4a7e-8d51-6c0f9a2b3d41',
      zona_nombre: 'Isla Trinitaria — sector 4',
      ciudad: 'guayaquil',
      nivel: 'rojo',
      nivel_anterior: 'amarillo',
      tipo_riesgo: 'inundacion',
      mensaje: 'Evita transitar esta noche y ubica tu punto seguro.',
      centroide: { lat: -2.170998, lon: -79.922359 },
      punto_seguro: null,
      factores: { lluvia_mm_24h: 96.4 },
      disparado_por: 'lluvia_extrema',
      expira_en: expiraEn,
      personas_estimadas: null,
    },
  }
}

function memoriaStore(suscripciones) {
  const enviados = new Set()
  return {
    suscripciones,
    enviados,
    async ping() {
      return true
    },
    async crearSuscripcion(usuarioId, datos) {
      const creada = {
        suscripcion_id: suscripcionId,
        usuario_id: usuarioId,
        ...datos,
        creado_en: '2026-12-09T10:00:00.000Z',
      }
      suscripciones.push(creada)
      return creada
    },
    async obtener(id) {
      return suscripciones.find((item) => item.suscripcion_id === id) ?? null
    },
    async listarPorUsuario(usuarioId) {
      return suscripciones.filter((item) => item.usuario_id === usuarioId)
    },
    async listarPorCiudad(ciudad) {
      return suscripciones.filter((item) => item.ciudad === ciudad)
    },
    async borrar(id) {
      const indice = suscripciones.findIndex((item) => item.suscripcion_id === id)
      if (indice < 0) return null
      return suscripciones.splice(indice, 1)[0]
    },
    async reservarEnvio(eventoId, id) {
      const clave = `${eventoId}:${id}`
      if (enviados.has(clave)) return false
      enviados.add(clave)
      return true
    },
    async liberarEnvio(eventoId, id) {
      enviados.delete(`${eventoId}:${id}`)
    },
    async guardarUbicacion() {},
    async borrarPorChat() {
      return 0
    },
  }
}

describe('procesamiento de riesgo_alto', () => {
  it('envía una alerta al suscriptor cercano y evita duplicarla', async () => {
    const store = memoriaStore([
      {
        suscripcion_id: suscripcionId,
        usuario_id: usuario,
        chat_id: '123456789',
        ciudad: 'guayaquil',
        lat: -2.171,
        lon: -79.9224,
        radio_m: 1000,
        nivel_minimo: 'naranja',
      },
    ])
    const mensajes = []
    const telegram = {
      async sendMessage(chatId, texto) {
        mensajes.push({ chatId, texto })
      },
    }
    const primera = await procesarEvento(evento(), {
      store,
      telegram,
      ahora: () => new Date('2026-12-09T10:00:00.000Z'),
    })
    const segunda = await procesarEvento(evento(), {
      store,
      telegram,
      ahora: () => new Date('2026-12-09T10:00:00.000Z'),
    })
    assert.equal(primera.enviados, 1)
    assert.equal(segunda.enviados, 0)
    assert.equal(mensajes.length, 1)
    assert.match(mensajes[0].texto, /Peligro inminente/)
    assert.match(mensajes[0].texto, /no hay uno registrado/)
  })

  it('omite suscripciones fuera del radio, con nivel alto o alerta expirada', async () => {
    const store = memoriaStore([
      {
        suscripcion_id: suscripcionId,
        usuario_id: usuario,
        chat_id: '1',
        ciudad: 'guayaquil',
        lat: -2.2,
        lon: -79.95,
        radio_m: 100,
        nivel_minimo: 'rojo',
      },
    ])
    const telegram = { sendMessage: async () => assert.fail('no debe enviar') }
    const resultado = await procesarEvento(evento('2020-12-08T20:40:55.300Z'), {
      store,
      telegram,
      ahora: () => new Date('2026-12-09T10:00:00.000Z'),
    })
    assert.deepEqual(resultado, {
      estado: 'omitido',
      enviados: 0,
      motivo: 'alerta_expirada',
    })
  })

  it('calcula distancias geográficas en metros', () => {
    assert.ok(
      distanciaMetros(
        { lat: -2.170998, lon: -79.922359 },
        { lat: -2.171, lon: -79.9224 },
      ) < 10,
    )
  })
})

describe('API HTTP de alertas', () => {
  let servidor
  let base
  const store = memoriaStore([])

  before(async () => {
    servidor = crearApp({ store }).listen(0)
    await new Promise((resolve) => servidor.once('listening', resolve))
    base = `http://127.0.0.1:${servidor.address().port}`
  })
  after(async () => {
    await new Promise((resolve) => servidor.close(resolve))
  })

  it('requiere la identidad inyectada por el Gateway', async () => {
    const respuesta = await fetch(`${base}/suscripciones`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: '123', ciudad: 'guayaquil', lat: 0, lon: 0 }),
    })
    assert.equal(respuesta.status, 401)
  })

  it('crea y lista una suscripción con los valores por defecto', async () => {
    const creada = await fetch(`${base}/suscripciones`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Usuario-Id': usuario,
      },
      body: JSON.stringify({ chat_id: '123', ciudad: 'babahoyo', lat: -1.8, lon: -79.5 }),
    })
    assert.equal(creada.status, 201)
    const cuerpo = await creada.json()
    assert.equal(cuerpo.nivel_minimo, 'naranja')
    assert.equal(cuerpo.radio_m, 1000)
    const lista = await fetch(`${base}/suscripciones/yo`, {
      headers: { 'X-Usuario-Id': usuario },
    })
    assert.equal(lista.status, 200)
    assert.equal((await lista.json()).length, 1)
  })
})
