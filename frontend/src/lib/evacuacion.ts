import type { Capa, PuntoReporte } from './api'
import type { Coordenada } from './riesgo'

export const AVISO_DIRECCION = 'Dirección orientativa, no es una ruta verificada'
export const AVISO_OBSTACULOS = 'Hay vías bloqueadas o zonas de riesgo cerca del camino. Sigue las indicaciones de las autoridades.'
const R = 6_371_008.8
const rad = (n: number) => n * Math.PI / 180

export function construirUrlGoogle(destino: Coordenada, origen?: Coordenada | null) {
  const par = (p: Coordenada) => `${p.lat},${p.lon}`
  return `https://www.google.com/maps/dir/?api=1${origen ? `&origin=${par(origen)}` : ''}&destination=${par(destino)}&travelmode=walking`
}

export function distanciaHaversine(a: Coordenada, b: Coordenada) {
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lon - a.lon) / 2) ** 2
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)))
}

type XY = [number, number]
const proyectar = (p: Coordenada, base: Coordenada): XY => [R * rad(p.lon - base.lon) * Math.cos(rad(base.lat)), R * rad(p.lat - base.lat)]
const cruz = (a: XY, b: XY, c: XY) => (b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0])
function distanciaSegmento(p: XY, a: XY, b: XY) {
  const dx=b[0]-a[0], dy=b[1]-a[1], largo=dx*dx+dy*dy
  const t=largo ? Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dy)/largo)) : 0
  return Math.hypot(p[0]-a[0]-t*dx,p[1]-a[1]-t*dy)
}
function distanciaEntreSegmentos(a: XY,b: XY,c: XY,d: XY) {
  const opuestos = (x:number,y:number) => x*y < 0
  if (opuestos(cruz(a,b,c),cruz(a,b,d)) && opuestos(cruz(c,d,a),cruz(c,d,b))) return 0
  return Math.min(distanciaSegmento(a,c,d),distanciaSegmento(b,c,d),distanciaSegmento(c,a,b),distanciaSegmento(d,a,b))
}
function dentro(p: XY, anillo: XY[]) {
  let si=false
  for(let i=0,j=anillo.length-1;i<anillo.length;j=i++) {
    const a=anillo[i],b=anillo[j]
    if((a[1]>p[1])!==(b[1]>p[1]) && p[0]<(b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1])+a[0]) si=!si
  }
  return si
}

/** Aproximación métrica local para trayectos urbanos de Ecuador; incluye extremos y huecos. */
export function detectarCercania(origen: Coordenada, destino: Coordenada, reportes: Pick<PuntoReporte,'lat'|'lon'|'categoria'|'estado'>[], capas: Capa[], radioM=300) {
  const a:XY=[0,0], b=proyectar(destino,origen)
  const bloqueo=reportes.some(r=>r.categoria==='via_bloqueada' && r.estado==='confirmado' && distanciaSegmento(proyectar(r,origen),a,b)<=radioM)
  const roja=capas.some(c=>c.features.some(f=>{
    if(f.properties.nivel!=='rojo') return false
    const poligonos=f.geometry.type==='Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates
    return poligonos.some(poligono=>{
      const anillos=poligono.map(anillo=>anillo.map(p=>proyectar({lon:p[0],lat:p[1]},origen)))
      const enPoligono=(p:XY)=>dentro(p,anillos[0])&&!anillos.slice(1).some(h=>dentro(p,h))
      return enPoligono(a)||enPoligono(b)||anillos.some(anillo=>anillo.some((p,i)=>i>0&&distanciaEntreSegmentos(a,b,anillo[i-1],p)<=radioM))
    })
  }))
  return bloqueo || roja
}
