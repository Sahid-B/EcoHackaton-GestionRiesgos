import { describe, expect, it } from 'vitest'
import type { TiempoActual } from './api'
import { alcanceCapa, estadoCielo, tiempoVigente } from './mapa-actual'
const ahora=Date.parse('2026-12-10T22:00:00Z')
const datos: TiempoActual={ciudad:'santo-domingo',fuente:'Open-Meteo',datos_modelados:true,lat:-.253,lon:-79.1754,medido_en:'2026-12-10T21:45:00Z',consultado_en:'2026-12-10T22:00:00Z',valido_hasta:'2026-12-10T22:15:00Z',intervalo_s:900,precipitacion_mm:.8,nubosidad_porcentaje:95,codigo_tiempo:61,alcance:'Centro urbano'}
describe('símbolos meteorológicos y alcance de las capas',()=>{
  it('solo representa lluvia cuando el dato reciente tiene precipitación',()=>{
    expect(estadoCielo(datos,ahora)).toBe('lluvia')
    expect(estadoCielo({...datos,precipitacion_mm:0},ahora)).toBe('nublado')
    expect(estadoCielo({...datos,precipitacion_mm:0,nubosidad_porcentaje:10},ahora)).toBe('despejado')
  })
  it('no confunde falta de datos con buen tiempo ni muestra lluvia caducada',()=>{
    expect(estadoCielo(null,ahora)).toBe('sin-datos')
    expect(estadoCielo(datos,ahora+1800000)).toBe('sin-datos')
    expect(tiempoVigente({...datos,medido_en:'2026-12-11T00:00:00Z'},ahora)).toBe(false)
    expect(tiempoVigente({...datos,valido_hasta:'2026-12-12T00:00:00Z'},ahora)).toBe(false)
  })
  it('distingue susceptibilidad, deformación y ejemplos de incidentes actuales',()=>{
    expect(alcanceCapa('Copernicus DEM GLO-30, análisis pysheds')).toContain('Susceptibilidad')
    expect(alcanceCapa('Sentinel-1 InSAR + MintPy')).toContain('no confirma un socavón')
    expect(alcanceCapa('Semilla de demostración')).toContain('no son registros reales')
    expect(alcanceCapa()).toContain('Fuente no documentada')
  })
})
