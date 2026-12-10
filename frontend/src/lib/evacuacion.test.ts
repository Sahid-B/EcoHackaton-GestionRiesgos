import { describe, expect, it } from 'vitest'
import { construirUrlGoogle, detectarCercania, distanciaHaversine } from './evacuacion'
import type { Capa } from './api'

const a={lat:0,lon:-79}, b={lat:0,lon:-78.99}
const reporte={lat:.001,lon:-78.995,categoria:'via_bloqueada' as const,estado:'confirmado' as const}
const capa=(coordinates:number[][][],nivel='rojo')=>({type:'FeatureCollection',features:[{type:'Feature',properties:{nivel},geometry:{type:'Polygon',coordinates}}]}) as Capa
describe('orientación de evacuación',()=>{
  it('construye navegación a pie con y sin origen',()=>{
    expect(construirUrlGoogle(b,a)).toBe('https://www.google.com/maps/dir/?api=1&origin=0,-79&destination=0,-78.99&travelmode=walking')
    expect(construirUrlGoogle(b)).toBe('https://www.google.com/maps/dir/?api=1&destination=0,-78.99&travelmode=walking')
  })
  it('mide la distancia geodésica y el caso de puntos coincidentes',()=>{
    expect(distanciaHaversine(a,b)).toBeCloseTo(1111.95,1)
    expect(distanciaHaversine(a,a)).toBe(0)
    expect(distanciaHaversine(a,b)).toBe(distanciaHaversine(b,a))
  })
  it('solo advierte por bloqueos confirmados dentro de 300 m e incluye extremos',()=>{
    expect(detectarCercania(a,b,[reporte],[])).toBe(true)
    expect(detectarCercania(a,b,[{...reporte,lat:.003}],[])).toBe(false)
    expect(detectarCercania(a,b,[{...reporte,estado:'pendiente'}],[])).toBe(false)
    expect(detectarCercania(a,b,[{...reporte,categoria:'ayuda'}],[])).toBe(false)
    expect(detectarCercania(a,b,[{...reporte,lat:0,lon:-79.001}],[])).toBe(true)
    expect(detectarCercania(a,a,[{...reporte,lat:0,lon:-79}],[])).toBe(true)
  })
  it('detecta cruces, proximidad y un trayecto contenido en una zona roja',()=>{
    const poligono=[[[-78.996,-.002],[-78.994,-.002],[-78.994,.002],[-78.996,.002],[-78.996,-.002]]]
    expect(detectarCercania(a,b,[],[capa(poligono)])).toBe(true)
    expect(detectarCercania(a,b,[],[capa(poligono,'naranja')])).toBe(false)
    const arriba=poligono.map(r=>r.map(([x,y])=>[x,y+.004]))
    expect(detectarCercania(a,b,[],[capa(arriba)])).toBe(true)
    expect(detectarCercania(a,b,[],[capa(arriba.map(r=>r.map(([x,y])=>[x,y+.003])))])).toBe(false)
    const grande=[[[-79.1,-.1],[-78.9,-.1],[-78.9,.1],[-79.1,.1],[-79.1,-.1]]]
    expect(detectarCercania(a,b,[],[capa(grande)])).toBe(true)
    expect(detectarCercania(a,b,[],[capa([...grande,[[-79.05,-.05],[-78.95,-.05],[-78.95,.05],[-79.05,.05],[-79.05,-.05]]])])).toBe(false)
  })
})
