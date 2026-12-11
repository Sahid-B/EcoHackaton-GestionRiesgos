import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { deleteDB, openDB } from 'idb'
import { crearAlmacenRutas, MAX_RUTAS, type NuevaRutaGuardada } from './rutas-guardadas'

const referencia: NuevaRutaGuardada = {
  ciudad: 'esmeraldas', ciudad_nombre: 'Esmeraldas', version_catalogo: 'territorio-v1',
  origen: { nombre: 'Sector de prueba', lat: 0.98, lon: -79.65 }, destino: { nombre: 'Destino de prueba', lat: 0.99, lon: -79.66 },
  metodo: 'cercano', distancia_m: 1234, duracion_s: 987,
  geometry: { type: 'LineString', coordinates: [[-79.65, 0.98], [-79.655, 0.985], [-79.66, 0.99]] },
  fuente: 'OpenStreetMap · prueba', descargado_en: '2026-12-10T12:00:00+00:00',
}
let almacen: ReturnType<typeof crearAlmacenRutas>
let nombre: string
beforeEach(() => { nombre = 'rutas-prueba-' + crypto.randomUUID(); almacen = crearAlmacenRutas(nombre) })
afterEach(async () => { await almacen.cerrar(); await deleteDB(nombre) })

describe('rutas de referencia en este dispositivo', () => {
  it('conserva el trazado, los extremos y su fecha después de reabrir', async () => {
    await almacen.guardar(referencia)
    await almacen.cerrar()
    const [ruta] = await almacen.listar()
    expect(ruta).toMatchObject(referencia)
    expect(ruta.guardado_en).toMatch(/Z$/)
  })
  it('no duplica el mismo recorrido y conserva destinos alternativos', async () => {
    await almacen.guardar(referencia)
    await almacen.guardar({ ...referencia, metodo: 'cuantico' })
    await almacen.guardar({ ...referencia, destino: { ...referencia.destino, nombre: 'Otro destino' } })
    expect(await almacen.listar()).toHaveLength(2)
    expect((await almacen.listar()).find((r) => r.destino.nombre === referencia.destino.nombre)?.metodo).toBe('cuantico')
  })
  it('permite eliminar una ruta y borrar las restantes', async () => {
    const a = await almacen.guardar(referencia)
    await almacen.guardar({ ...referencia, destino: { ...referencia.destino, nombre: 'Otro destino' } })
    await almacen.eliminar(a.id)
    expect(await almacen.listar()).toHaveLength(1)
    await almacen.borrar()
    expect(await almacen.listar()).toEqual([])
  })
  it('rechaza geometrías inválidas sin reemplazar lo guardado', async () => {
    await almacen.guardar(referencia)
    await expect(almacen.guardar({ ...referencia, geometry: { type: 'LineString', coordinates: [[200, 0], [-79, 1]] } })).rejects.toThrow()
    expect(await almacen.listar()).toHaveLength(1)
  })
  it('ignora registros corruptos o claves alteradas', async () => {
    const ruta = await almacen.guardar(referencia)
    const db = await openDB(nombre)
    await db.put('rutas', { ...ruta, id: 'alterada' })
    await db.put('rutas', { id: 'incompleta' })
    db.close()
    expect(await almacen.listar()).toEqual([ruta])
  })
  it('avisa al llegar al límite y conserva las preferencias anteriores', async () => {
    for (let i = 0; i < MAX_RUTAS; i++) await almacen.guardar({ ...referencia, origen: { ...referencia.origen, nombre: 'Sector ' + i } })
    await expect(almacen.guardar(referencia)).rejects.toThrow('50 rutas')
    expect(await almacen.listar()).toHaveLength(MAX_RUTAS)
    await almacen.guardar({ ...referencia, origen: { ...referencia.origen, nombre: 'Sector 0' } })
    expect(await almacen.listar()).toHaveLength(MAX_RUTAS)
  })
})
