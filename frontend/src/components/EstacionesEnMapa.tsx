import type { EstacionesCiudad } from '../lib/api'
import { formatearFecha } from '../lib/riesgo'
type Estacion=EstacionesCiudad['estaciones'][number]
export function lecturaReciente(e:Estacion,ahora:number) {
  const m=e.mediciones[0],edad=m?ahora-Date.parse(m.observado_en):Infinity
  return !!m&&edad>=-300000&&edad<=7200000
}
export function EstacionesEnMapa({datos,error,cargando,ahora,actualizar,alUbicar}:{datos:EstacionesCiudad|null;error:string;cargando:boolean;ahora:number;actualizar:()=>void;alUbicar:(e:Estacion)=>void}) {
  return <details className="estaciones-panel"><summary>Mediciones de estaciones INAMHI {datos?'· '+datos.estaciones.length+' cercanas':''}</summary>
    <p>Mediciones puntuales de lluvia y nivel del agua. Una estación no permite saber en qué calles llueve ni confirma una inundación.</p>
    <button className="enlace" disabled={cargando} onClick={actualizar}>{cargando?'Consultando estaciones…':'Actualizar estaciones'}</button>
    {error&&<p className="aviso" role="status">{error}</p>}
    {datos&&<><p className="mapa-nota">Hasta 25 km del centro urbano · Catálogo consultado: {formatearFecha(datos.catalogo_consultado_en)} · Lecturas consultadas: {formatearFecha(datos.consultado_en)}.</p>
      {!datos.estaciones.length&&<p>El catálogo no devolvió estaciones dentro de este radio. No se interpreta como ausencia de lluvia.</p>}
      <div className="estaciones-lista">{datos.estaciones.map(e=><article key={e.id_estacion}><div className="incidente-cabecera"><button className="enlace" onClick={()=>alUbicar(e)}>Ubicar {e.codigo} ↗</button><small>{(e.distancia_m/1000).toFixed(1)} km del centro</small></div>
        <small>Operador: {e.propietario} · Catálogo: {e.estado_transmision}</small>
        {e.mediciones.map(m=><p key={m.tipo}><strong>{m.valor.toLocaleString('es-EC')} {m.unidad}</strong> · {m.periodo}<br/><small>Medición: {formatearFecha(m.observado_en)} · {lecturaReciente(e,ahora)?'Lectura reciente':'Lectura antigua; no describe el momento actual'}</small></p>)}
        {e.error_mediciones&&<p className="mapa-nota">{e.error_mediciones}</p>}
      </article>)}</div></>}
    <p><a href="https://inamhi.gob.ec/visor/" target="_blank" rel="noopener noreferrer">Abrir visor oficial INAMHI ↗</a> · <a href="https://www.gestionderiesgos.gob.ec/reportes-de-monitoreo-de-amenazas-y-eventos-peligrosos-2025/" target="_blank" rel="noopener noreferrer">Consultar boletines oficiales de Gestión de Riesgos ↗</a></p>
    <small>El nivel corresponde a la referencia local de la estación y no representa la profundidad de una inundación. Los boletines se consultan en su fuente; no se convierten automáticamente en puntos ni en incidentes confirmados.</small>
  </details>
}
