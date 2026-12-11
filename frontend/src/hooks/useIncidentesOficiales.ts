import { useEffect,useState } from 'react'
import { obtenerIncidentesOficiales,type Ciudad,type IncidentesOficiales } from '../lib/api'
export function useIncidentesOficiales(ciudad:Ciudad,revision:number) {
  const [datos,setDatos]=useState<IncidentesOficiales|null>(null),[error,setError]=useState(''),[cargando,setCargando]=useState(true)
  useEffect(()=>{const c=new AbortController();setDatos(null);setError('');setCargando(true)
    obtenerIncidentesOficiales(ciudad,c.signal).then(d=>{if(!c.signal.aborted)setDatos(d)}).catch(e=>{if(!c.signal.aborted)setError(e.message)}).finally(()=>{if(!c.signal.aborted)setCargando(false)})
    return()=>c.abort()
  },[ciudad,revision])
  return {cargando,datos:datos?.ciudad===ciudad?datos:null,error}
}
