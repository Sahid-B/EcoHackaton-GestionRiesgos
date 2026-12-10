import { useEffect, useState } from 'react'
import { ciudadMasCercana, obtenerCapa, obtenerReportesMapa, type Capa } from '../lib/api'
import { detectarCercania } from '../lib/evacuacion'
import type { Coordenada } from '../lib/riesgo'

export function useAvisosEvacuacion(origen: Coordenada | null, destino: Coordenada) {
  const [estado,setEstado]=useState({cerca:false, incompleto:true, comprobando:!!origen})
  useEffect(()=>{
    if(!origen) {setEstado({cerca:false,incompleto:true,comprobando:false});return}
    let vigente=true
    let controlador:AbortController
    const ciudad=ciudadMasCercana(origen)
    async function revisar() {
      controlador?.abort()
      controlador=new AbortController()
      const actual=controlador
      const reloj=setTimeout(()=>actual.abort(),10000)
      const resultados=await Promise.allSettled([obtenerReportesMapa(ciudad,actual.signal), ...(['inundacion','socavon','deslave'] as const).map(tipo=>obtenerCapa(ciudad,tipo,actual.signal))])
      clearTimeout(reloj)
      if(!vigente) return
      const r=resultados[0]
      const reportes=r.status==='fulfilled' && 'items' in r.value ? r.value : null
      const capas=resultados.slice(1).flatMap(v=>v.status==='fulfilled' && 'features' in v.value ? [v.value as Capa] : [])
      setEstado({cerca:detectarCercania(origen!,destino,reportes?.items??[],capas),incompleto:!reportes||reportes.hay_mas||capas.length!==3,comprobando:false})
    }
    setEstado({cerca:false,incompleto:true,comprobando:true})
    void revisar()
    const intervalo=setInterval(()=>void revisar(),60000)
    return ()=>{vigente=false;controlador?.abort();clearInterval(intervalo)}
  },[origen?.lat,origen?.lon,destino.lat,destino.lon])
  return estado
}
