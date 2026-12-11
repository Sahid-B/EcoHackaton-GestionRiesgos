import { useEffect,useState } from 'react'
import { obtenerEstaciones,type Ciudad,type EstacionesCiudad } from '../lib/api'
export function useEstaciones(ciudad:Ciudad) {
  const [datos,setDatos]=useState<EstacionesCiudad|null>(null),[error,setError]=useState(''),[revision,setRevision]=useState(0),[cargando,setCargando]=useState(false),[ahora,setAhora]=useState(Date.now())
  useEffect(()=>{const id=setInterval(()=>setRevision(r=>r+1),300000),reloj=setInterval(()=>setAhora(Date.now()),30000);return()=>{clearInterval(id);clearInterval(reloj)}},[])
  useEffect(()=>{const c=new AbortController();setDatos(null);setError('');setCargando(true)
    obtenerEstaciones(ciudad,c.signal).then(d=>{if(!c.signal.aborted)setDatos(d)}).catch(e=>{if(!c.signal.aborted)setError(e.message)})
      .finally(()=>{if(!c.signal.aborted){setCargando(false);setAhora(Date.now())}})
    return()=>c.abort()
  },[ciudad,revision])
  const vigentes=datos?.ciudad===ciudad && ahora-Date.parse(datos.consultado_en)<=1800000?datos:null
  return {datos:vigentes,error:error||(!vigentes&&datos?'La consulta de estaciones caducó.':''),cargando,ahora,actualizar:()=>setRevision(r=>r+1)}
}
