import { useEffect, useState } from 'react'
import { obtenerRutaEvacuacion, type RutaEvacuacion } from '../lib/api'
import { distanciaHaversine } from '../lib/evacuacion'
import type { ConsultaGuardada } from '../lib/riesgo'

export function useRutaEvacuacion(consulta?: ConsultaGuardada) {
  const origen=consulta?.evacuacion?.origen
  const destino=consulta?.respuesta.punto_seguro
  const clave=origen&&destino?`${origen.lat},${origen.lon}/${destino.punto_seguro_id}`:''
  const [estado,setEstado]=useState<{clave:string;ruta:RutaEvacuacion|null;cargando:boolean}>({clave:'',ruta:null,cargando:false})
  useEffect(()=>{
    if(!clave || !origen || !destino) return
    let vigente=true, controlador:AbortController
    async function calcular() {
      controlador?.abort()
      if(!navigator.onLine){setEstado({clave,ruta:null,cargando:false});return}
      controlador=new AbortController()
      const actual=controlador
      const reloj=setTimeout(()=>actual.abort(),14000)
      setEstado({clave,ruta:null,cargando:true})
      try {
        const ruta=await obtenerRutaEvacuacion(origen!,actual.signal)
        const puntos=ruta.geometry.coordinates
        const primero={lon:puntos[0][0],lat:puntos[0][1]}, ultimo={lon:puntos.at(-1)![0],lat:puntos.at(-1)![1]}
        if(ruta.properties.punto_seguro_id!==destino!.punto_seguro_id||distanciaHaversine(primero,origen!)>2||distanciaHaversine(ultimo,destino!)>2)
          throw new Error('La ruta corresponde a otros puntos.')
        if(vigente&&!actual.signal.aborted)setEstado({clave,ruta,cargando:false})
      } catch { if(vigente&&!actual.signal.aborted)setEstado({clave,ruta:null,cargando:false}) }
      finally {clearTimeout(reloj);if(vigente&&actual===controlador&&actual.signal.aborted)setEstado({clave,ruta:null,cargando:false})}
    }
    void calcular()
    const intervalo=setInterval(()=>void calcular(),60000)
    const sinRed=()=>{controlador?.abort();setEstado({clave,ruta:null,cargando:false})}
    window.addEventListener('offline',sinRed)
    window.addEventListener('online',calcular)
    return()=>{vigente=false;controlador?.abort();clearInterval(intervalo);window.removeEventListener('offline',sinRed);window.removeEventListener('online',calcular)}
  },[clave])
  return estado.clave===clave?estado:{clave,ruta:null,cargando:false}
}
