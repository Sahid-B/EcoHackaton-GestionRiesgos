import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import capaEjemplo from '../../../docs/ejemplos/rest/capa_geojson.json'
import sesionEjemplo from '../../../docs/ejemplos/rest/sesion_respuesta.json'
import {
  acceder,
  ciudadMasCercana,
  enviarReporte,
  ErrorApi,
  FOTO_MAXIMA_BYTES,
  leerSesion,
  obtenerCapa,
  sesionSchema,
  suscribir,
  validarFoto,
  type Sesion,
} from './api'

const sesion = sesionSchema.parse(sesionEjemplo) as Sesion
const foto = (tipo = 'image/jpeg', bytes = 10) => new File([new Uint8Array(bytes)], 'f.jpg', { type: tipo })

function memoria() {
  const datos = new Map<string, string>()
  return {
    getItem: (k: string) => datos.get(k) ?? null,
    setItem: (k: string, v: string) => void datos.set(k, v),
    removeItem: (k: string) => void datos.delete(k),
  }
}

function responder(status: number, cuerpo: unknown) {
  const fetchFalso = vi.fn().mockResolvedValue(
    new Response(JSON.stringify(cuerpo), { status, headers: { 'Content-Type': 'application/json' } }),
  )
  vi.stubGlobal('fetch', fetchFalso)
  return fetchFalso
}

beforeEach(() => {
  vi.stubGlobal('sessionStorage', memoria())
  vi.stubGlobal('navigator', { onLine: true })
})
afterEach(() => vi.unstubAllGlobals())

describe('ciudadMasCercana', () => {
  it.each([
    [{ lat: -2.170998, lon: -79.922359 }, 'guayaquil'],
    [{ lat: -0.25304, lon: -79.17529 }, 'santo-domingo'],
    [{ lat: 0.96867, lon: -79.65173 }, 'esmeraldas'],
    [{ lat: -0.6, lon: -80.41 }, 'san-vicente'],
    [{ lat: -1.80154, lon: -79.53437 }, 'babahoyo'],
  ] as const)('%o → %s', (punto, ciudad) => expect(ciudadMasCercana(punto)).toBe(ciudad))
})

describe('validarFoto', () => {
  it('acepta JPEG y PNG hasta 8 MB', () => {
    expect(validarFoto(foto())).toBeNull()
    expect(validarFoto(foto('image/png', FOTO_MAXIMA_BYTES))).toBeNull()
  })
  it('rechaza falta de foto, otros formatos y tamaño excesivo', () => {
    expect(validarFoto(null)).toMatch(/foto/)
    expect(validarFoto(foto('image/heic'))).toMatch(/JPEG o PNG/)
    expect(validarFoto(foto('image/jpeg', FOTO_MAXIMA_BYTES + 1))).toMatch(/8 MB/)
  })
})

describe('sesión', () => {
  it('login guarda la sesión del contrato y leerSesion la devuelve hasta que caduca', async () => {
    const f = responder(200, sesionEjemplo)
    await acceder({ modo: 'entrar', correo: 'maria.perez@example.com', password: 'Clave-Segura-2026' })
    const [url, init] = f.mock.calls[0]
    expect(url).toBe('/api/usuarios/auth/login')
    expect(JSON.parse(init.body)).toEqual({ correo: 'maria.perez@example.com', password: 'Clave-Segura-2026' })

    const antes = Date.parse(sesion.expira_en) - 1
    expect(leerSesion(antes)?.usuario.correo).toBe('maria.perez@example.com')
    expect(leerSesion(antes + 2)).toBeNull() // caducada: se borra
    expect(leerSesion(antes)).toBeNull()
  })

  it('registro envía nombre y ciudad a /auth/registro', async () => {
    const f = responder(201, sesionEjemplo)
    await acceder({ modo: 'registro', correo: 'a@b.ec', password: 'Clave-Segura-2026', nombre: 'Ana', ciudad: 'babahoyo' })
    expect(f.mock.calls[0][0]).toBe('/api/usuarios/auth/registro')
    expect(JSON.parse(f.mock.calls[0][1].body)).toMatchObject({ nombre: 'Ana', ciudad: 'babahoyo' })
  })

  it('credenciales inválidas muestran el detail del servidor', async () => {
    responder(401, { codigo: 'credenciales_invalidas', detail: 'Correo o contraseña incorrectos.' })
    await expect(acceder({ modo: 'entrar', correo: 'a@b.ec', password: 'x' })).rejects.toThrow(
      'Correo o contraseña incorrectos.',
    )
  })

  it('un dato corrupto en el almacenamiento no rompe la app', () => {
    sessionStorage.setItem('alertabarrio-sesion', '{no json')
    expect(leerSesion()).toBeNull()
  })
})

describe('enviarReporte', () => {
  const datos = {
    foto: foto(),
    tipo_riesgo: 'socavon' as const,
    ciudad: 'santo-domingo' as const,
    punto: { lat: -0.25304, lon: -79.17529 },
    descripcion: '  ',
  }

  it('envía multipart con token y omite la descripción vacía', async () => {
    const f = responder(201, { reporte_id: '7c9e6679-7425-40de-944b-e07fc1f90ae7', estado: 'pendiente' })
    expect((await enviarReporte(sesion, datos)).estado).toBe('pendiente')
    const [url, init] = f.mock.calls[0]
    expect(url).toBe('/api/reportes')
    expect(init.headers.Authorization).toBe(`Bearer ${sesion.token}`)
    const cuerpo = init.body as FormData
    expect(cuerpo.get('foto')).toBeInstanceOf(File)
    expect([cuerpo.get('tipo_riesgo'), cuerpo.get('ciudad'), cuerpo.get('lat'), cuerpo.get('lon')]).toEqual([
      'socavon', 'santo-domingo', '-0.25304', '-79.17529',
    ])
    expect(cuerpo.has('descripcion')).toBe(false)
  })

  it('401 avisa de que la sesión terminó', async () => {
    responder(401, { codigo: 'no_autenticado', detail: 'Token caducado.' })
    const error = await enviarReporte(sesion, datos).catch((e: ErrorApi) => e)
    expect(error).toBeInstanceOf(ErrorApi)
    expect((error as ErrorApi).status).toBe(401)
    expect((error as ErrorApi).message).toBe('Tu sesión terminó. Vuelve a entrar.')
  })

  it('413 muestra el detail del servidor', async () => {
    responder(413, { codigo: 'foto_demasiado_grande', detail: 'La foto pesa 12.4 MB y el máximo es 8 MB.' })
    await expect(enviarReporte(sesion, datos)).rejects.toThrow('La foto pesa 12.4 MB')
  })

  it('sin conexión no llama a la API', async () => {
    const f = responder(201, {})
    vi.stubGlobal('navigator', { onLine: false })
    await expect(enviarReporte(sesion, datos)).rejects.toThrow(/conexión/)
    expect(f).not.toHaveBeenCalled()
  })

  it('una respuesta que no cumple el contrato se rechaza', async () => {
    responder(201, { estado: 'inventado' })
    await expect(enviarReporte(sesion, datos)).rejects.toThrow(/verificar/)
  })
})

describe('suscribir', () => {
  const datos = {
    chat_id: ' 123456789 ',
    ciudad: 'guayaquil' as const,
    punto: { lat: -2.170998, lon: -79.922359 },
    radio_m: 1000,
    nivel_minimo: 'naranja' as const,
  }

  it('envía el cuerpo de SuscripcionPeticion con token', async () => {
    const f = responder(201, { suscripcion_id: '7c9e6679-7425-40de-944b-e07fc1f90ae7', activa: true, enlace_telegram: null })
    await suscribir(sesion, datos)
    const [url, init] = f.mock.calls[0]
    expect(url).toBe('/api/alertas/suscripciones')
    expect(init.headers.Authorization).toBe(`Bearer ${sesion.token}`)
    expect(JSON.parse(init.body)).toEqual({
      chat_id: '123456789', ciudad: 'guayaquil', lat: -2.170998, lon: -79.922359, radio_m: 1000, nivel_minimo: 'naranja',
    })
  })

  it('rechaza un chat_id no numérico sin llamar a la API', async () => {
    const f = responder(201, {})
    await expect(suscribir(sesion, { ...datos, chat_id: '@usuario' })).rejects.toThrow(/números/)
    expect(f).not.toHaveBeenCalled()
  })

  it('devuelve el enlace pendiente y rechaza enlaces ajenos a Telegram', async () => {
    const suscripcion_id = '7c9e6679-7425-40de-944b-e07fc1f90ae7'
    const pendiente = { suscripcion_id, activa: false, enlace_telegram: `https://t.me/AlertaBarrioEC_bot?start=${suscripcion_id}` }
    responder(201, pendiente)
    expect((await suscribir(sesion, datos)).enlace_telegram).toBe(pendiente.enlace_telegram)
    responder(201, { ...pendiente, enlace_telegram: `https://otro.example/?start=${suscripcion_id}` })
    await expect(suscribir(sesion, datos)).rejects.toThrow(/verificar/)
  })
})

describe('obtenerCapa', () => {
  it('pide la capa pública de la ciudad y valida el GeoJSON del contrato', async () => {
    const f = responder(200, capaEjemplo)
    const capa = await obtenerCapa('guayaquil', 'inundacion')
    expect(f.mock.calls[0][0]).toBe('/api/riesgo/capas/guayaquil/inundacion')
    expect(f.mock.calls[0][1].headers.Authorization).toBeUndefined()
    expect(capa.features[0].properties.nivel).toBe('rojo')
  })

  it('rechaza un nivel o una geometría fuera del contrato', async () => {
    const zona = capaEjemplo.features[0]
    responder(200, { ...capaEjemplo, features: [{ ...zona, properties: { ...zona.properties, nivel: 'morado' } }] })
    await expect(obtenerCapa('guayaquil', 'inundacion')).rejects.toThrow(/verificar/)
    responder(200, { ...capaEjemplo, features: [{ ...zona, geometry: { type: 'Point', coordinates: [-79.9, -2.1] } }] })
    await expect(obtenerCapa('guayaquil', 'inundacion')).rejects.toThrow(/verificar/)
  })

  it('una capa vacía es válida', async () => {
    responder(200, { type: 'FeatureCollection', features: [] })
    expect((await obtenerCapa('babahoyo', 'deslave')).features).toEqual([])
  })
})
