import { z } from 'zod'
import type { Coordenada } from './riesgo'
import { distanciaHaversine } from './evacuacion'
import { obtenerRepartoCuantico } from './api'

export const fuenteRutas = 'https://routing.openstreetmap.de/about.html'
const servicio = 'https://routing.openstreetmap.de/routed-foot/'
const coordenadas = z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)])
const acceso = z.object({ location: coordenadas })
const tablaSchema = z.object({
  code: z.literal('Ok'),
  distances: z.array(z.array(z.number().nonnegative().nullable())),
  sources: z.array(acceso),
  destinations: z.array(acceso),
})
const tramoSchema = z.object({
  code: z.literal('Ok'),
  waypoints: z.array(acceso).length(2),
  routes: z.array(z.object({
    distance: z.number().nonnegative(),
    duration: z.number().nonnegative(),
    geometry: z.object({ type: z.literal('LineString'), coordinates: z.array(coordenadas).min(2) }),
  })).min(1),
})

export type RutaPeatonal = {
  destino: number
  distancia: number
  duracion: number
  linea: [number, number][]
  accesos: [number, number]
  reparto?: { sitios: [number, number]; ocupacion: [number, number]; mediciones: number }
}

export type RepartoDeGrupos = {
  sectores: [Coordenada, Coordenada]
  personas: [number, number, number]
  plazas: [number, number]
}

let ultimaConsulta = 0
async function pedir(ruta: string, signal: AbortSignal) {
  // El operador público admite una petición por segundo.
  while (Date.now() - ultimaConsulta < 1100) {
    await new Promise<void>((resolve) => window.setTimeout(resolve, 1100 - (Date.now() - ultimaConsulta)))
    signal.throwIfAborted()
  }
  signal.throwIfAborted()
  ultimaConsulta = Date.now()
  const respuesta = await fetch(servicio + ruta, { signal: AbortSignal.any([signal, AbortSignal.timeout(12_000)]), cache: 'no-store' })
  if (!respuesta.ok) throw new Error('El servicio peatonal no respondió. Intenta nuevamente.')
  return respuesta.json() as Promise<unknown>
}

const par = ({ lon, lat }: Coordenada) => `${lon.toFixed(5)},${lat.toFixed(5)}`
const ubicacion = ([lon, lat]: [number, number]) => ({ lat, lon })

export async function calcularRutaPeatonal(
  origen: Coordenada, destinos: readonly Coordenada[], signal: AbortSignal, grupos?: RepartoDeGrupos,
): Promise<RutaPeatonal> {
  const origenes = grupos ? [origen, ...grupos.sectores] : [origen]
  const puntos = [...origenes, ...destinos].map(par).join(';')
  const fuentes = origenes.map((_, i) => i).join(';')
  const indices = destinos.map((_, i) => i + origenes.length).join(';')
  const tabla = tablaSchema.parse(await pedir(`table/v1/driving/${puntos}?sources=${fuentes}&destinations=${indices}&annotations=distance`, signal))
  if (tabla.distances.length !== origenes.length || tabla.sources.length !== origenes.length
      || tabla.distances.some((fila) => fila.length !== destinos.length) || tabla.destinations.length !== destinos.length) {
    throw new Error('El servicio devolvió una comparación incompleta.')
  }
  if (distanciaHaversine(origen, ubicacion(tabla.sources[0].location)) > 200) {
    throw new Error('Tu origen está lejos de la red peatonal cartografiada. Elige un punto cerca de una calle.')
  }
  if (grupos?.sectores.some((punto, i) => distanciaHaversine(punto, ubicacion(tabla.sources[i + 1].location)) > 300)) {
    throw new Error('Algún grupo de referencia queda fuera de la red peatonal. Puedes calcular la ruta más cercana para tu grupo.')
  }
  const candidatos = destinos.flatMap((destino, i) => {
    const distancia = tabla.distances[0][i]
    const accesoM = distanciaHaversine(destino, ubicacion(tabla.destinations[i].location))
    const accesibleParaTodos = tabla.distances.every((fila) => fila[i] !== null && fila[i]! <= 100_000)
    return distancia === null || accesoM > 150 || (grupos && !accesibleParaTodos) ? [] : [{ i, distancia }]
  }).sort((a, b) => a.distancia - b.distancia)
  if (!candidatos.length) throw new Error('El mapa peatonal no encontró un trayecto hasta los alojamientos de esta ciudad.')

  let indice = candidatos[0].i
  let reparto: RutaPeatonal['reparto']
  if (grupos) {
    if (candidatos.length < 2) throw new Error('El reparto necesita dos alojamientos conectados con los tres grupos. Puedes calcular la ruta más cercana.')
    const sitios: [number, number] = [candidatos[0].i, candidatos[1].i]
    const respuesta = await obtenerRepartoCuantico({
      personas: grupos.personas,
      plazas: grupos.plazas,
      distancias_m: tabla.distances.map((fila) => sitios.map((i) => Math.round(fila[i]!))),
    }, signal)
    const ocupacion: [number, number] = [0, 0]
    respuesta.destinos.forEach((i, grupo) => { ocupacion[i] += grupos.personas[grupo] })
    if (ocupacion.some((n, i) => n !== respuesta.ocupacion[i] || n > grupos.plazas[i])) {
      throw new Error('El reparto recibido no cumple los cupos del escenario.')
    }
    indice = sitios[respuesta.destinos[0]]
    reparto = { sitios, ocupacion, mediciones: respuesta.mediciones }
  }

  const destino = destinos[indice]
  const tramo = tramoSchema.parse(await pedir(`route/v1/driving/${par(origen)};${par(destino)}?overview=full&geometries=geojson&steps=false`, signal))
  const accesos: [number, number] = [
    distanciaHaversine(origen, ubicacion(tramo.waypoints[0].location)),
    distanciaHaversine(destino, ubicacion(tramo.waypoints[1].location)),
  ]
  if (accesos[0] > 200 || accesos[1] > 150) throw new Error('El recorrido no pudo conectarse con tu origen o con el alojamiento.')
  const ruta = tramo.routes[0]
  return { destino: indice, distancia: ruta.distance, duracion: ruta.duration, linea: ruta.geometry.coordinates, accesos, reparto }
}
