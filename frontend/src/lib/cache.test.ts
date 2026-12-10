import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { deleteDB, openDB } from 'idb'
import ejemplo from '../../../docs/ejemplos/rest/riesgo_respuesta.json'
import { crearCache, extraerPuntos, MAX_CONSULTAS } from './cache'
import { claveConsulta, riesgoSchema, type Riesgo } from './riesgo'
import { construirUrlGoogle } from './evacuacion'

let cache: ReturnType<typeof crearCache>
let nombre: string
beforeEach(() => {
  nombre = `prueba-${crypto.randomUUID()}`
  cache = crearCache(nombre)
})
afterEach(async () => {
  vi.useRealTimers()
  await cache.cerrar()
  await deleteDB(nombre)
})

describe('caché offline en IndexedDB', () => {
  it('conserva el enlace peatonal y permite guardar solo destino', async () => {
    const respuesta = riesgoSchema.parse(ejemplo)
    await cache.guardar(ejemplo.punto, respuesta)
    await cache.cerrar()
    expect((await cache.leer(ejemplo.punto))?.evacuacion?.enlace_google).toBe(construirUrlGoogle(respuesta.punto_seguro!,ejemplo.punto))
    await cache.guardar(ejemplo.punto,respuesta,null)
    expect((await cache.leer(ejemplo.punto))?.evacuacion?.enlace_google).not.toContain('origin=')
  })
  it('conserva la última respuesta y su punto seguro tras cerrar y reabrir', async () => {
    const respuesta = riesgoSchema.parse(ejemplo)
    await cache.guardar(ejemplo.punto, respuesta)
    await cache.cerrar()
    const recuperada = await cache.leer(ejemplo.punto)
    expect(recuperada?.respuesta).toEqual(respuesta)
    expect(recuperada?.guardado_en).toMatch(/\.\d{3}Z$/)
    expect(extraerPuntos(await cache.listar())[0].punto.nombre).toBe(
      'Escuela Fiscal 24 de Mayo',
    )
  })
  it('no devuelve un semáforo de otra coordenada', async () => {
    await cache.guardar(ejemplo.punto, riesgoSchema.parse(ejemplo))
    expect(await cache.leer({ lat: -2.2, lon: -79.9 })).toBeUndefined()
  })
  it('no reemplaza una consulta válida con datos inválidos ni con otra ubicación', async () => {
    await cache.guardar(ejemplo.punto, riesgoSchema.parse(ejemplo))
    await expect(
      cache.guardar(ejemplo.punto, {
        ...ejemplo,
        nivel: 'error',
      } as unknown as Riesgo),
    ).rejects.toThrow()
    await expect(
      cache.guardar({ lat: -2.2, lon: -79.9 }, riesgoSchema.parse(ejemplo)),
    ).rejects.toThrow('otra ubicación')
    expect((await cache.leer(ejemplo.punto))?.respuesta.nivel).toBe('rojo')
  })
  it('al actualizar a punto seguro nulo elimina la referencia anterior de esa consulta', async () => {
    await cache.guardar(ejemplo.punto, riesgoSchema.parse(ejemplo))
    await cache.guardar(
      ejemplo.punto,
      riesgoSchema.parse({ ...ejemplo, punto_seguro: null }),
    )
    expect(extraerPuntos(await cache.listar())).toEqual([])
  })
  it('solo conserva las veinte consultas más recientes y deduplica puntos seguros', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    for (let i = 0; i <= MAX_CONSULTAS; i++) {
      vi.setSystemTime(new Date(Date.UTC(2026, 11, 9, 12, 0, i)))
      const punto = { lat: -2 + i / 100, lon: -79.9 }
      await cache.guardar(punto, riesgoSchema.parse({ ...ejemplo, punto }))
    }
    expect(await cache.listar()).toHaveLength(MAX_CONSULTAS)
    expect(await cache.leer({ lat: -2, lon: -79.9 })).toBeUndefined()
    expect((await cache.listar())[0].consulta.lat).toBe(-1.8)
    expect(extraerPuntos(await cache.listar())).toHaveLength(1)
  })
  it('ignora registros corruptos en lugar de mostrarlos como datos actuales', async () => {
    await cache.listar()
    const db = await openDB(nombre)
    await db.put(
      'consultas',
      { mensaje: 'corrupto', nivel: 'verde' },
      claveConsulta(ejemplo.punto),
    )
    db.close()
    expect(await cache.leer(ejemplo.punto)).toBeUndefined()
    expect(await cache.listar()).toEqual([])
  })
  it('elimina consultas y puntos guardados cuando el usuario lo solicita', async () => {
    await cache.guardar(ejemplo.punto, riesgoSchema.parse(ejemplo))
    await cache.borrar()
    expect(await cache.listar()).toEqual([])
  })
})
