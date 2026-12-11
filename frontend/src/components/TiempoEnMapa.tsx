import type { TiempoActual } from '../lib/api'
import { estadoCielo, tiempoVigente } from '../lib/mapa-actual'
import { formatearFecha } from '../lib/riesgo'

export function TiempoEnMapa({ datos, ahora, error, cargando, actualizar }: {
  datos: TiempoActual | null; ahora: number; error: string; cargando: boolean; actualizar: () => void
}) {
  const estado = estadoCielo(datos, ahora)
  return <section className={'tiempo-en-mapa tiempo-' + estado} aria-label="Tiempo reciente en el mapa" data-estado={estado}>
    <div className="tiempo-en-mapa-icono" aria-hidden="true">{estado === 'lluvia' ? '🌧' : estado === 'nublado' ? '☁' : estado === 'despejado' ? '☀' : '—'}</div>
    <div className="tiempo-en-mapa-datos"><p className="etiqueta">TIEMPO RECIENTE · DATOS MODELADOS</p>
      <h3>{estado === 'lluvia' ? 'Lluvia estimada en el centro urbano' : estado === 'nublado' ? 'Cielo nublado según el modelo' : estado === 'despejado' ? 'Sin precipitación estimada en este intervalo' : cargando ? 'Consultando el tiempo reciente…' : 'Tiempo reciente no disponible'}</h3>
      {datos && tiempoVigente(datos, ahora) ? <><p><strong>{datos.precipitacion_mm.toLocaleString('es-EC')} mm</strong> en los {Math.round(datos.intervalo_s / 60)} minutos anteriores al dato · Nubosidad {datos.nubosidad_porcentaje}%</p>
        <small>Dato: {formatearFecha(datos.medido_en)} · <a href="https://open-meteo.com/en/docs" target="_blank" rel="noreferrer">Open-Meteo</a></small>
        <small>La nube es un símbolo del centro consultado; no muestra la extensión real de la lluvia ni confirma inundaciones. Su altura y tamaño son ilustrativos.</small></>
        : <p role="status">{error || (datos ? 'El dato caducó. Actualízalo antes de usarlo.' : 'Sin datos recientes no dibujamos lluvia en la ciudad.')}</p>}
    </div>
    <button className="boton boton-secundario" onClick={actualizar} disabled={cargando}>Actualizar tiempo</button>
  </section>
}
