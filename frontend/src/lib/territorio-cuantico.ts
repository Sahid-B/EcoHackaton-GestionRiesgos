import catalogoJSON from '../../../services/cuantico-python/cuantico/catalogo_geografico.json'
import type { ResultadoCuantico } from './cuantico'
import type { Ciudad } from './api'

export type PuntoTerritorial = {
  nombre: string
  lon: number
  lat: number
  fuente: string
  coordenadas_fuente?: string
  fecha_fuente?: string
  estado_fuente?: string
  poligono?: { type: string; coordinates: number[][][] }
}
export type RutaTerritorial = {
  barrio: number
  refugio: number
  distancia_m: number
  duracion_s: number
  geometry: { type: string; coordinates: number[][] }
  extremos_red: number[][]
  accesos_m: number[]
  fuente: string
  perfil: string
  descargado_en: string
}
export type CiudadTerritorial = {
  nombre: string
  provincia: string
  barrios: PuntoTerritorial[]
  refugios: PuntoTerritorial[]
  rutas: RutaTerritorial[]
  personas_ensayo: number[]
  capacidades_ensayo: number[]
  nota?: string
}
export const catalogoTerritorial = catalogoJSON as {
  version: string
  consultado_en: string
  atribucion_rutas: string
  aviso: string
  ciudades: Record<Ciudad, CiudadTerritorial>
}
export const coloresTerritorio = ['#ffbb83', '#8acaff', '#d4c1ff']

/** Más cercano por longitud de red peatonal entre los sitios incluidos en el catálogo. */
export function rutasMasCercanas(c: CiudadTerritorial): RutaTerritorial[] {
  return c.barrios.flatMap((_, i) => {
    const posibles = c.rutas.filter(
      (r) => r.barrio === i && r.geometry.coordinates.length >= 2,
    )
    return posibles.length
      ? [posibles.reduce((a, b) => (a.distancia_m <= b.distancia_m ? a : b))]
      : []
  })
}

export function rutasDelResultado(
  c: CiudadTerritorial,
  resultado: ResultadoCuantico | null,
): RutaTerritorial[] {
  return c.barrios.flatMap((b, i) => {
    const asignada = resultado?.cuantica?.asignacion.find(
      (a) => a.barrio === b.nombre,
    )
    if (!asignada) return []
    const j = c.refugios.findIndex((r) => r.nombre === asignada.refugio)
    const ruta = c.rutas.find(
      (r) =>
        r.barrio === i &&
        r.refugio === j &&
        r.distancia_m === asignada.distancia_m,
    )
    return ruta ? [ruta] : []
  })
}

export function ocupacionTerritorial(
  c: CiudadTerritorial,
  rutas: RutaTerritorial[],
) {
  return c.refugios.map((_, j) =>
    rutas.reduce(
      (n, r) => n + (r.refugio === j ? c.personas_ensayo[r.barrio] : 0),
      0,
    ),
  )
}

export function distanciaLegible(m: number) {
  return m < 1000
    ? `${Math.round(m)} m`
    : `${(m / 1000).toLocaleString('es-EC', { maximumFractionDigits: 1 })} km`
}

/** Interpolación ponderada por longitud; el marcador recorre la calle, nunca su cuerda. */
export function prepararRecorrido(coordenadas: number[][]) {
  const largos = [0]
  for (let i = 1; i < coordenadas.length; i++) {
    const a = coordenadas[i - 1],
      b = coordenadas[i]
    const dx = (b[0] - a[0]) * Math.cos(((a[1] + b[1]) * Math.PI) / 360)
    largos.push(largos[i - 1] + Math.hypot(dx, b[1] - a[1]))
  }
  return (fraccion: number): number[] => {
    if (!coordenadas.length) return [0, 0]
    const d = Math.max(0, Math.min(1, fraccion)) * largos[largos.length - 1]
    let i = 1
    while (i < largos.length - 1 && largos[i] < d) i++
    if (i >= coordenadas.length) return coordenadas[0]
    const a = coordenadas[i - 1],
      b = coordenadas[i]
    const t =
      largos[i] === largos[i - 1]
        ? 0
        : (d - largos[i - 1]) / (largos[i] - largos[i - 1])
    return [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]
  }
}
