import { useMemo } from 'react'
import { Icono } from './Icono'
import { AVISO_RUTA_GUARDADA, type RutaGuardada as Referencia } from '../lib/rutas-guardadas'
import { construirUrlGoogle } from '../lib/evacuacion'
import { formatearFecha } from '../lib/riesgo'

export function RutaGuardada({ ruta, alEliminar }: { ruta: Referencia; alEliminar: () => void }) {
  const puntos = useMemo(() => {
    const coordenadas = ruta.geometry.coordinates
    const coseno = Math.cos(ruta.origen.lat * Math.PI / 180)
    const xs = coordenadas.map(([lon]) => lon * coseno)
    const ys = coordenadas.map(([, lat]) => -lat)
    const minX = xs.reduce((a, b) => Math.min(a, b), Infinity), minY = ys.reduce((a, b) => Math.min(a, b), Infinity)
    const escala = Math.min(272 / Math.max(0.000001, xs.reduce((a, b) => Math.max(a, b), -Infinity) - minX), 132 / Math.max(0.000001, ys.reduce((a, b) => Math.max(a, b), -Infinity) - minY))
    return coordenadas.map((_, i) => [(xs[i] - minX) * escala + 24, (ys[i] - minY) * escala + 24])
  }, [ruta])
  return <article className="tarjeta ruta-guardada">
    <div className="ruta-guardada-cabecera"><span className="etiqueta">{ruta.ciudad_nombre} · REFERENCIA GUARDADA</span>
      <button className="boton-icono" aria-label={`Eliminar ruta de ${ruta.origen.nombre} a ${ruta.destino.nombre}`} onClick={alEliminar}><Icono nombre="eliminar" size={18} /></button></div>
    <h3>{ruta.origen.nombre} <span aria-hidden="true">→</span> {ruta.destino.nombre}</h3>
    <svg className="ruta-guardada-trazado" viewBox="0 0 320 180" role="img" aria-label={`Trazado orientativo desde ${ruta.origen.nombre} hasta ${ruta.destino.nombre}; sin mapa de calles`}>
      <polyline points={puntos.map((p) => p.join(',')).join(' ')} fill="none" stroke="currentColor" strokeWidth="3" strokeLinejoin="round" />
      <circle cx={puntos[0][0]} cy={puntos[0][1]} r="5" fill="#e8bb70" />
      <circle cx={puntos.at(-1)![0]} cy={puntos.at(-1)![1]} r="6" fill="currentColor" />
    </svg>
    <p className="ruta-guardada-medidas"><strong>{(ruta.distancia_m / 1000).toLocaleString('es-EC', { maximumFractionDigits: 2 })} km</strong> por la red peatonal del catálogo</p>
    <small>Desde el sector indicado, no desde tu ubicación. Trazado esquemático, sin mapa de calles.</small>
    <p className="ruta-guardada-aviso">{AVISO_RUTA_GUARDADA}</p>
    <details><summary>Datos del recorrido</summary>
      <p>Salida: {ruta.origen.lat}, {ruta.origen.lon}<br />Destino: {ruta.destino.lat}, {ruta.destino.lon}</p>
      <p>Método: {ruta.metodo === 'cercano' ? 'Destino más cercano del catálogo' : 'Reparto cuántico con plazas supuestas'}. Fuente del trazado: {ruta.fuente}.</p>
      <p>Trazado consultado: {formatearFecha(ruta.descargado_en)}<br />Guardado: {formatearFecha(ruta.guardado_en)}</p>
    </details>
    <a className="boton boton-secundario" href={construirUrlGoogle(ruta.destino, ruta.origen)} target="_blank" rel="noreferrer">Abrir indicaciones a pie <Icono nombre="flecha" size={17} /></a>
    <small>Google Maps puede calcular otro recorrido. Sin conexión, depende de la app y sus mapas descargados.</small>
  </article>
}
