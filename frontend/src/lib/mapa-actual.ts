import type { TiempoActual } from './api'

export function tiempoVigente(datos: TiempoActual | null, ahora = Date.now()) {
  if (!datos) return false
  const fecha = Date.parse(datos.medido_en), fin = Date.parse(datos.valido_hasta)
  return fecha <= ahora + 300000 && ahora - fecha < 1800000 && fin > ahora && fin <= fecha + 1800000
}
export function estadoCielo(datos: TiempoActual | null, ahora = Date.now()): 'lluvia' | 'nublado' | 'despejado' | 'sin-datos' {
  if (!datos || !tiempoVigente(datos, ahora)) return 'sin-datos'
  if (datos.precipitacion_mm > 0) return 'lluvia'
  return datos.nubosidad_porcentaje >= 50 ? 'nublado' : 'despejado'
}
export function alcanceCapa(fuente?: string | null) {
  if (!fuente) return 'Fuente no documentada; no confirma un incidente actual.'
  if (/semilla|sintétic|sintetic|demostraci|ejemplo/i.test(fuente)) return 'Datos de ejemplo; no son registros reales.'
  if (/insar|mintpy/i.test(fuente)) return 'Indicador satelital de deformación; no confirma un socavón.'
  if (/pysheds|copernicus.*dem|ladera|pendiente/i.test(fuente)) return 'Susceptibilidad del terreno; no confirma un deslave o una inundación actual.'
  return 'Análisis geográfico o satelital; no acredita un incidente en curso.'
}
export const ALTURA_SIMBOLO_METEO_M = 1600
