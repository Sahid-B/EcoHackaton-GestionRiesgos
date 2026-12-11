import {useState,useEffect,type FormEvent} from 'react'
import {registrarIncidenteFuente,tiposRiesgo,categoriasReporte,type Incidente,type Sesion,type Ciudad,type TipoRiesgo,type CategoriaReporte} from '../lib/api'
export function RegistrarFuenteIncidente({sesion,ciudad,punto,alRegistrar}:{sesion:Sesion;ciudad:Ciudad;punto:{lat:number;lon:number}|null;alRegistrar:(i:Incidente)=>void}) {
 const [lat,setLat]=useState(''),[lon,setLon]=useState(''),[tipo,setTipo]=useState<TipoRiesgo>('socavon'),[categoria,setCategoria]=useState<CategoriaReporte>('peligro'),[lugar,setLugar]=useState(''),[fecha,setFecha]=useState(''),[fuente,setFuente]=useState(''),[url,setUrl]=useState(''),[nota,setNota]=useState(''),[mensaje,setMensaje]=useState(''),[enviando,setEnviando]=useState(false)
 useEffect(()=>{if(punto){setLat(String(punto.lat));setLon(String(punto.lon))}},[punto])
 useEffect(()=>{setLat('');setLon('');setMensaje('')},[ciudad])
 async function enviar(e:FormEvent){e.preventDefault();setEnviando(true);setMensaje('')
  try{const i=await registrarIncidenteFuente(sesion,{ciudad,tipo_riesgo:tipo,categoria,lat:Number(lat),lon:Number(lon),lugar,observado_en:new Date(fecha).toISOString(),precision_fecha:'hora',fuente_nombre:fuente,fuente_url:url,nota_publica:nota});setMensaje('Evidencia registrada. Revisa su situación antes de confirmarla.');alRegistrar(i)}
  catch(e){setMensaje(e instanceof Error?e.message:'No se registró el incidente.')}finally{setEnviando(false)}
 }
 return <details className="incidente-editor" id="registrar-fuente"><summary>Registrar un incidente documentado · autoridad</summary><form className="formulario" onSubmit={enviar}>
  <p>Usa una ubicación comprobada y una fuente específica. El registro queda pendiente hasta revisar su situación actual. No uses el centro de un barrio para representar una calle que no has localizado.</p>
  <label>Tipo de peligro<select value={tipo} onChange={e=>setTipo(e.target.value as TipoRiesgo)}>{Object.entries(tiposRiesgo).map(([v,n])=><option key={v} value={v}>{n}</option>)}</select></label>
  <label>Categoría<select value={categoria} onChange={e=>setCategoria(e.target.value as CategoriaReporte)}>{Object.entries(categoriasReporte).map(([v,n])=><option key={v} value={v}>{n}</option>)}</select></label>
  <label>Lugar o calle<input required maxLength={160} value={lugar} onChange={e=>setLugar(e.target.value)}/></label>
  <label>Latitud comprobada<input required type="number" step="any" min={-5.2} max={1.5} value={lat} onChange={e=>setLat(e.target.value)}/></label>
  <label>Longitud comprobada<input required type="number" step="any" min={-81.2} max={-75} value={lon} onChange={e=>setLon(e.target.value)}/></label>
  <label>Fecha y hora de la observación<input required type="datetime-local" value={fecha} onChange={e=>setFecha(e.target.value)}/></label>
  <label>Nombre de la fuente<input required maxLength={160} value={fuente} onChange={e=>setFuente(e.target.value)}/></label>
  <label>Enlace HTTPS de la evidencia<input required type="url" value={url} onChange={e=>setUrl(e.target.value)}/></label>
  <label>Nota pública<textarea required maxLength={500} value={nota} onChange={e=>setNota(e.target.value)}/></label>
  {mensaje&&<p role="status">{mensaje}</p>}<button className="boton boton-principal" disabled={enviando}>{enviando?'Registrando…':'Registrar evidencia'}</button>
 </form></details>
}
