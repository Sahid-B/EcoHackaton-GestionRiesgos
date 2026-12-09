import { afterEach, describe, expect, it, vi } from 'vitest'
import ejemplo from '../../../docs/ejemplos/rest/riesgo_respuesta.json'
import {
  claveConsulta,
  normalizarCoordenada,
  obtenerRiesgo,
  riesgoSchema,
} from './riesgo'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe('contrato público de Riesgo', () => {
  it('acepta el ejemplo real del contrato', () => {
    expect(riesgoSchema.parse(ejemplo).nivel).toBe('rojo')
  })
  it('acepta zona, tipo y punto seguro nulos sin inventar referencias', () => {
    const datos = riesgoSchema.parse({
      ...ejemplo,
      nivel: 'verde',
      zona: null,
      tipo_riesgo: null,
      punto_seguro: null,
    })
    expect(datos.punto_seguro).toBeNull()
    expect(datos.zona).toBeNull()
  })
  it('ignora campos nuevos pero rechaza niveles desconocidos', () => {
    expect(
      riesgoSchema.safeParse({ ...ejemplo, campo_futuro: 1 }).success,
    ).toBe(true)
    expect(
      riesgoSchema.safeParse({ ...ejemplo, nivel: 'desconocido' }).success,
    ).toBe(false)
  })
  it('rechaza campos obligatorios ausentes y fechas sin formato UTC de contrato', () => {
    expect(
      riesgoSchema.safeParse({ ...ejemplo, punto_seguro: undefined }).success,
    ).toBe(false)
    expect(
      riesgoSchema.safeParse({ ...ejemplo, actualizado_en: 'hoy' }).success,
    ).toBe(false)
  })
  it('trunca seis decimales y no confunde ubicaciones distintas', () => {
    expect(normalizarCoordenada({ lat: -2.1709989, lon: -79.9223599 })).toEqual(
      ejemplo.punto,
    )
    expect(claveConsulta(ejemplo.punto)).not.toBe(
      claveConsulta({ ...ejemplo.punto, lat: -2.18 }),
    )
  })
  it.each([
    { lat: 50, lon: -79 },
    { lat: -2, lon: Number.NaN },
  ])('rechaza coordenadas fuera de cobertura: %j', (punto) => {
    expect(() => normalizarCoordenada(punto)).toThrow('cobertura')
  })
})

describe('cliente REST', () => {
  it('solo solicita riesgo al Gateway, sin cookies ni autorización y sin caché HTTP', async () => {
    vi.stubEnv('VITE_API_URL', '/api')
    const fetcher = vi.fn().mockResolvedValue(Response.json(ejemplo))
    vi.stubGlobal('fetch', fetcher)
    await expect(obtenerRiesgo(ejemplo.punto)).resolves.toEqual(ejemplo)
    expect(fetcher).toHaveBeenCalledWith(
      '/api/riesgo?lat=-2.170998&lon=-79.922359',
      expect.objectContaining({
        credentials: 'omit',
        cache: 'no-store',
        headers: { Accept: 'application/json' },
      }),
    )
  })
  it('rechaza datos de otra coordenada aunque el servidor responda 200', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(
          Response.json({ ...ejemplo, punto: { lat: -2.2, lon: -79.9 } }),
        ),
    )
    await expect(obtenerRiesgo(ejemplo.punto)).rejects.toThrow(
      'no se pudo verificar',
    )
  })
  it.each([401, 422, 500, 503])('rechaza HTTP %i', async (estado) => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response('{}', { status: estado })),
    )
    await expect(obtenerRiesgo(ejemplo.punto)).rejects.toThrow()
  })
  it('rechaza HTML y JSON inválido sin mostrar detalles del servidor', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response('<html>host-interno</html>')),
    )
    await expect(obtenerRiesgo(ejemplo.punto)).rejects.toThrow(
      'La información recibida no se pudo verificar',
    )
  })
})
