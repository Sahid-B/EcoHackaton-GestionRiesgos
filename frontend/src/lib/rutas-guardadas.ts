import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import { z } from 'zod'

const punto = z.object({ nombre: z.string().min(1), lat: z.number().min(-90).max(90), lon: z.number().min(-180).max(180) })
const esquema = z.object({
  id: z.string(), ciudad: z.enum(['guayaquil', 'santo-domingo', 'esmeraldas', 'san-vicente', 'babahoyo']),
  ciudad_nombre: z.string().min(1), version_catalogo: z.string().min(1),
  origen: punto, destino: punto, metodo: z.enum(['cercano', 'cuantico']),
  distancia_m: z.number().finite().nonnegative(), duracion_s: z.number().finite().nonnegative(),
  geometry: z.object({ type: z.literal('LineString'), coordinates: z.array(z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)])).min(2).max(100000) }),
  fuente: z.string().min(1), descargado_en: z.iso.datetime({ offset: true }),
  guardado_en: z.iso.datetime({ offset: true }),
})
export type RutaGuardada = z.infer<typeof esquema>
export type NuevaRutaGuardada = Omit<RutaGuardada, 'id' | 'guardado_en'>
export const AVISO_RUTA_GUARDADA = 'Recorrido orientativo, sin verificación de riesgos o cierres actuales. Confirma el destino y su disponibilidad con las autoridades.'
export const MAX_RUTAS = 50
// Ambos métodos pueden elegir el mismo recorrido: se conserva una referencia por destino.
export function claveRuta(r: NuevaRutaGuardada) {
  return JSON.stringify([r.ciudad, r.version_catalogo, r.origen.nombre, r.origen.lat, r.origen.lon, r.destino.nombre, r.destino.lat, r.destino.lon])
}
interface BaseRutas extends DBSchema { rutas: { key: string; value: RutaGuardada } }
export function crearAlmacenRutas(nombre = 'alertabarrio-rutas-v1') {
  let conexion: Promise<IDBPDatabase<BaseRutas>> | undefined
  function abrir() {
    return conexion ??= openDB<BaseRutas>(nombre, 1, { upgrade(db) { db.createObjectStore('rutas', { keyPath: 'id' }) } })
  }
  return {
    async listar() {
      const registros = await (await abrir()).getAll('rutas')
      return registros.flatMap((r) => {
        const datos = esquema.safeParse(r)
        return datos.success && datos.data.id === claveRuta(datos.data) ? [datos.data] : []
      }).sort((a, b) => b.guardado_en.localeCompare(a.guardado_en))
    },
    async guardar(ruta: NuevaRutaGuardada) {
      const datos = esquema.parse({ ...ruta, id: claveRuta(ruta), guardado_en: new Date().toISOString() })
      const db = await abrir()
      const tx = db.transaction('rutas', 'readwrite')
      const anterior = await tx.store.get(datos.id)
      if (!anterior && await tx.store.count() >= MAX_RUTAS) {
        await tx.done
        throw new Error('Ya tienes 50 rutas guardadas. Elimina alguna antes de guardar otra.')
      }
      await tx.store.put(datos)
      await tx.done
      return datos
    },
    async eliminar(id: string) { await (await abrir()).delete('rutas', id) },
    async borrar() { await (await abrir()).clear('rutas') },
    async cerrar() { (await conexion)?.close(); conexion = undefined },
  }
}
export const almacenRutas = crearAlmacenRutas()
