import { useState, type FormEvent } from 'react'
import { registrarIncidenteFuente, revisarIncidente, tiposRiesgo, categoriasReporte, type Incidente, type Sesion, type SeguimientoIncidente } from '../lib/api'
import { formatearFecha } from '../lib/riesgo'
import { fechaObservacionIncidente, fechaLocalFormulario, situacionesIncidente, verificacionIncidente, sinActualizacionReciente } from '../lib/incidentes'

export function DetalleIncidente({incidente:i,sesion,alActualizar}:{incidente:Incidente;sesion?:Sesion|null;alActualizar:()=>void}) {
  return <section className="incidente-detalle" id="detalle-incidente" aria-label="Evidencia y seguimiento del incidente" tabIndex={-1}>
    <div className="incidente-cabecera"><div><small>EVIDENCIA Y SEGUIMIENTO</small><h3>{i.lugar || tiposRiesgo[i.tipo_riesgo]}</h3></div><span className={'incidente-insignia '+(i.verificacion==='confirmado_autoridad'?'revisado':'pendiente')}>{verificacionIncidente(i)}</span></div>
    <p>{tiposRiesgo[i.tipo_riesgo]} · {categoriasReporte[i.categoria]} · <strong>{situacionesIncidente[i.situacion]}</strong></p>
    {sinActualizacionReciente(i) && i.situacion!=='resuelto' && <p className="aviso">Sin observación de las últimas 24 horas. Su situación actual necesita comprobarse; sigue visible porque no consta como resuelto.</p>}
    <dl className="incidente-fechas"><div><dt>Fecha declarada de la evidencia</dt><dd>{fechaObservacionIncidente(i)}</dd></div><div><dt>Reporte recibido</dt><dd>{formatearFecha(i.creado_en)}</dd></div><div><dt>Última revisión humana</dt><dd>{i.revisado_en?formatearFecha(i.revisado_en):'Pendiente'}</dd></div><div><dt>Ubicación declarada</dt><dd>{i.lat.toFixed(6)}, {i.lon.toFixed(6)}</dd></div></dl>
    <p>Fuente: <strong>{i.fuente_nombre}</strong>{i.fuente_url && <> · <a href={i.fuente_url} target="_blank" rel="noopener noreferrer">Consultar evidencia original ↗</a></>}</p>
    {i.nota_publica && <p>{i.nota_publica}</p>}
    {i.foto_url && <details><summary>Ver foto aportada como evidencia</summary><img className="incidente-foto" src={i.foto_url} alt="Foto aportada con el reporte; revisa su fecha y verificación" loading="lazy" /></details>}
    <small>El marcador representa una ubicación reportada. No delimita una superficie inundada ni confirma que toda la calle esté afectada.</small>
    {sesion?.usuario.rol==='autoridad' && i.verificacion==='registro_oficial' && <ImportarFuente incidente={i} sesion={sesion} alActualizar={alActualizar}/>}
    {sesion?.usuario.rol==='autoridad' && i.verificacion!=='registro_oficial' && <EditorSeguimiento key={i.reporte_id+i.actualizado_en} incidente={i} sesion={sesion} alActualizar={alActualizar} />}
  </section>
}
function EditorSeguimiento({incidente:i,sesion,alActualizar}:{incidente:Incidente;sesion:Sesion;alActualizar:()=>void}) {
  const [datos,setDatos]=useState<SeguimientoIncidente>({actualizado_esperado:i.actualizado_en,estado:i.estado,situacion:i.situacion,nota_publica:i.nota_publica||'',lugar:i.lugar||'',fuente_nombre:i.fuente_nombre,fuente_url:i.fuente_url||i.foto_url||'',observado_en:i.observado_en&&i.precision_fecha!=='dia'?fechaLocalFormulario(i.observado_en):''})
  const [enviando,setEnviando]=useState(false),[error,setError]=useState(''),[mensaje,setMensaje]=useState('')
  function campo(k:keyof SeguimientoIncidente,v:string){setDatos(d=>({...d,[k]:v}));setMensaje('')}
  async function enviar(e:FormEvent){e.preventDefault();setError('');setMensaje('');setEnviando(true)
    try {await revisarIncidente(sesion,i.reporte_id,{...datos,observado_en:new Date(datos.observado_en).toISOString()});setMensaje('Revisión guardada con fecha, fuente y responsable.');alActualizar()}
    catch(e){setError(e instanceof Error?e.message:'No se guardó la revisión.')}
    finally{setEnviando(false)}
  }
  return <details className="incidente-editor"><summary>Revisar y actualizar · autoridad</summary><form className="formulario" onSubmit={enviar}>
    <p>Confirma únicamente lo que acredita la evidencia. La fecha debe corresponder a la observación, aunque revises el reporte hoy.</p>
    <label>Resultado de la revisión<select value={datos.estado} onChange={e=>campo('estado',e.target.value)}><option value="pendiente">Pendiente</option><option value="confirmado">Confirmado por autoridad</option><option value="descartado">Descartado</option></select></label>
    <label>Situación<select value={datos.situacion} onChange={e=>campo('situacion',e.target.value)}>{Object.entries(situacionesIncidente).map(([v,n])=><option key={v} value={v}>{n}</option>)}</select></label>
    <label>Lugar o calle<input required maxLength={160} value={datos.lugar} onChange={e=>campo('lugar',e.target.value)}/></label>
    <label>Fecha y hora de la observación<input required type="datetime-local" value={datos.observado_en} onChange={e=>campo('observado_en',e.target.value)}/></label>
    <label>Nombre de la fuente<input required maxLength={160} value={datos.fuente_nombre} onChange={e=>campo('fuente_nombre',e.target.value)}/></label>
    <label>Enlace de evidencia o foto adjunta<input required type="text" inputMode="url" value={datos.fuente_url} onChange={e=>campo('fuente_url',e.target.value)}/></label>
    <small>Usa un enlace HTTPS o la ruta de la foto ya adjunta a este reporte. No se acepta la foto de otro reporte.</small>
    <label>Nota pública de la revisión<textarea required maxLength={500} value={datos.nota_publica} onChange={e=>campo('nota_publica',e.target.value)}/></label>
    {error&&<p className="error-formulario" role="alert">{error}</p>}{mensaje&&<p role="status">{mensaje}</p>}
    <button className="boton boton-principal" disabled={enviando}>{enviando?'Guardando…':'Guardar revisión'}</button>
  </form></details>
}

function ImportarFuente({incidente,sesion,alActualizar}:{incidente:Incidente;sesion:Sesion;alActualizar:()=>void}) {
  const [mensaje,setMensaje]=useState(''),[enviando,setEnviando]=useState(false)
  return <div className="incidente-editor"><p>Esta observación proviene de la fuente oficial y aún no tiene seguimiento local. Puedes registrarla para revisar su situación y conservarla hasta su resolución.</p><button className="boton" disabled={enviando} onClick={async()=>{setEnviando(true);try{await registrarIncidenteFuente(sesion,incidente);setMensaje('Registrado para seguimiento. Revisa su situación actual antes de confirmarlo.');alActualizar()}catch(e){setMensaje(e instanceof Error?e.message:'No se pudo registrar.')}finally{setEnviando(false)}}}>Registrar para seguimiento</button>{mensaje&&<p role="status">{mensaje}</p>}</div>
}
