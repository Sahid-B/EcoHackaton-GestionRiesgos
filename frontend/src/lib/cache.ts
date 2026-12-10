import { openDB, type DBSchema } from 'idb'
import { construirUrlGoogle } from './evacuacion'
import {
  claveConsulta,
  consultaGuardadaSchema,
  mismaUbicacion,
  normalizarCoordenada,
  riesgoSchema,
  type ConsultaGuardada,
  type Coordenada,
  type Riesgo,
} from './riesgo'

interface DatosOffline extends DBSchema {
  consultas: { key: string; value: ConsultaGuardada }
}

export const MAX_CONSULTAS = 20

export function crearCache(nombre = 'alertabarrio-offline-v1') {
  let conexion: ReturnType<typeof openDB<DatosOffline>> | undefined
  const abrir = () => {
    conexion ??= openDB<DatosOffline>(nombre, 1, {
      upgrade(db) {
        db.createObjectStore('consultas')
      },
    }).catch((error) => {
      conexion = undefined
      throw error
    })
    return conexion
  }

  const validar = (valor: unknown): ConsultaGuardada | undefined => {
    const resultado = consultaGuardadaSchema.safeParse(valor)
    if (
      !resultado.success ||
      !mismaUbicacion(resultado.data.consulta, resultado.data.respuesta.punto)
    )
      return
    const dato = resultado.data
    // Nunca se abre una URL arbitraria que haya sido alterada en el almacenamiento.
    if (dato.evacuacion && dato.respuesta.punto_seguro)
      dato.evacuacion.enlace_google = construirUrlGoogle(dato.respuesta.punto_seguro, dato.evacuacion.origen)
    return dato
  }

  return {
    async guardar(
      consulta: Coordenada,
      respuesta: Riesgo,
      origen: Coordenada | null = consulta,
    ): Promise<ConsultaGuardada> {
      const normalizada = normalizarCoordenada(consulta)
      const datos = riesgoSchema.parse(respuesta)
      if (!mismaUbicacion(normalizada, datos.punto))
        throw new Error('La consulta corresponde a otra ubicación.')
      const guardada = {
        consulta: normalizada,
        respuesta: datos,
        guardado_en: new Date().toISOString(),
        ...(datos.punto_seguro ? { evacuacion: { origen, enlace_google: construirUrlGoogle(datos.punto_seguro, origen) } } : {}),
      }
      const db = await abrir()
      const tx = db.transaction('consultas', 'readwrite')
      await tx.store.put(guardada, claveConsulta(normalizada))
      const todas = (await tx.store.getAll())
        .map(validar)
        .filter((v): v is ConsultaGuardada => !!v)
      todas.sort((a, b) => b.guardado_en.localeCompare(a.guardado_en))
      for (const vieja of todas.slice(MAX_CONSULTAS))
        await tx.store.delete(claveConsulta(vieja.consulta))
      await tx.done
      return guardada
    },
    async leer(consulta: Coordenada): Promise<ConsultaGuardada | undefined> {
      const db = await abrir()
      const valor = validar(await db.get('consultas', claveConsulta(consulta)))
      return valor && claveConsulta(valor.consulta) === claveConsulta(consulta)
        ? valor
        : undefined
    },
    async listar(): Promise<ConsultaGuardada[]> {
      const db = await abrir()
      return (await db.getAll('consultas'))
        .map(validar)
        .filter((v): v is ConsultaGuardada => !!v)
        .sort((a, b) => b.guardado_en.localeCompare(a.guardado_en))
    },
    async borrar(): Promise<void> {
      await (await abrir()).clear('consultas')
    },
    async cerrar(): Promise<void> {
      ;(await conexion)?.close()
      conexion = undefined
    },
  }
}

export const cacheRiesgo = crearCache()

export function extraerPuntos(consultas: ConsultaGuardada[]) {
  const unicos = new Map<
    string,
    { punto: NonNullable<Riesgo['punto_seguro']>; consulta: ConsultaGuardada }
  >()
  for (const consulta of [...consultas].sort((a, b) =>
    b.guardado_en.localeCompare(a.guardado_en),
  )) {
    const punto = consulta.respuesta.punto_seguro
    if (punto && !unicos.has(punto.punto_seguro_id))
      unicos.set(punto.punto_seguro_id, { punto, consulta })
  }
  return [...unicos.values()]
}
