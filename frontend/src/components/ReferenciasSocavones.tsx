import {referenciasSocavones,formatearPeriodoReferencia,buscarReferenciaEnMaps} from '../lib/referencias-socavones'
export function ReferenciasSocavones(){return <details className="referencias-socavones"><summary>Cinco referencias de socavones por ubicar · Santo Domingo</summary>
 <p>Referencias recibidas el {formatearPeriodoReferencia(referenciasSocavones.recibido_en)} y contrastadas con publicaciones. Pendientes de comprobar ubicación, situación actual y posibles duplicados.</p>
 <p>Las coordenadas están pendientes. Estas referencias se conservan en la lista; no generan marcadores ni alertas. Buscar el lugar en Maps abre una búsqueda de referencia.</p>
 <div className="referencias-socavones-grid">{referenciasSocavones.items.map((r,i)=><article key={r.id} data-referencia-socavon={r.id}>
   <div className="incidente-cabecera"><h4>{i+1}. {r.lugar}</h4><span className="incidente-insignia pendiente">Pendiente de ubicación y revisión</span></div>
   <small>Fecha aportada: {formatearPeriodoReferencia(r.fecha_aportada)}</small>
   {r.gravedad_aportada&&<p>Gravedad indicada por el usuario: <strong>{r.gravedad_aportada}</strong>. Pendiente de valoración.</p>}
   <p>{r.nota}</p><ul>{r.fuentes.map(f=><li key={f.url}><a href={f.url} target="_blank" rel="noopener noreferrer">{f.nombre} · publicación del {formatearPeriodoReferencia(f.publicado_en)} ↗</a></li>)}</ul>
   <a href={buscarReferenciaEnMaps(r.lugar)} target="_blank" rel="noopener noreferrer">Buscar la referencia en Maps ↗</a>
 </article>)}</div><small>La fecha de una publicación puede ser distinta de la fecha del incidente. Una noticia no confirma que el peligro siga activo hoy.</small>
 </details>}
