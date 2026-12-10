import { useEffect, useState } from 'react'
import { obtenerPronostico, type Ciudad, type PronosticoCiudad } from '../lib/api'
import { ciudades, formatearFecha } from '../lib/riesgo'

export function Pronostico({ ciudadInicial, compacto = false }: { ciudadInicial: Ciudad; compacto?: boolean }) {
  const [ciudad, setCiudad] = useState(ciudadInicial)
  const [datos, setDatos] = useState<PronosticoCiudad | null>(null)
  const [error, setError] = useState('')
  const [revision, setRevision] = useState(0)
  const [ahora, setAhora] = useState(Date.now())
  useEffect(() => setCiudad(ciudadInicial), [ciudadInicial])
  useEffect(() => { const id=setInterval(()=>setAhora(Date.now()),60000); return ()=>clearInterval(id) }, [])
  useEffect(() => {
    let activo=true; setDatos(null); setError('')
    obtenerPronostico(ciudad).then(d=>activo && setDatos(d)).catch(e=>activo && setError(e.message))
    return ()=>{activo=false}
  }, [ciudad,revision])
  const vigente=datos && Date.parse(datos.valido_hasta)>ahora
  return <section className={`tarjeta pronostico ${compacto?'pronostico-compacto':''}`} aria-label="Pronóstico de lluvia">
    <div className="pronostico-cabecera"><div><p className="etiqueta">ANTES DE LA LLUVIA</p><h2>Pronóstico de las próximas 24 h</h2></div>
      {!compacto && <label>Ciudad<select value={ciudad} onChange={e=>setCiudad(e.target.value as Ciudad)}>{Object.entries(ciudades).map(([v,n])=><option key={v} value={v}>{n}</option>)}</select></label>}
      <button className="enlace" onClick={()=>setRevision(v=>v+1)}>Actualizar pronóstico</button></div>
    {!datos && !error && <p role="status">Consultando el pronóstico de {ciudades[ciudad]}…</p>}
    {error && <p role="alert" className="error-formulario">Pronóstico no disponible. {error}</p>}
    {datos && !vigente && <p role="status">Este pronóstico caducó. Actualízalo antes de usarlo.</p>}
    {datos && vigente && <><div className="pronostico-cifras"><div><strong>{datos.lluvia_pronostico_mm_24h.toLocaleString('es-EC')} <small>mm</small></strong><span>Lluvia prevista · {ciudades[ciudad]}</span></div>
      <div><strong>{datos.lluvia_mm_24h.toLocaleString('es-EC')} <small>mm</small></strong><span>Estimación de las últimas 24 h</span></div></div>
      <p className={datos.aviso_preventivo?'aviso aviso-offline':'pronostico-aviso'}>{datos.aviso_preventivo ? `Aviso preventivo: el pronóstico supera el umbral de ${datos.umbral_mm_24h} mm. Revisa los avisos oficiales y prepara tus desplazamientos.` : `No se supera el umbral preventivo configurado de ${datos.umbral_mm_24h} mm.`}</p>
      <p className="subtle">Pronóstico del centro urbano hasta {formatearFecha(datos.horizonte_hasta)}. No confirma inundaciones ni el riesgo de una calle.</p>
      <p className="pronostico-fuente">Fuente: <a href="https://open-meteo.com/" target="_blank" rel="noopener noreferrer">Open-Meteo</a> · Datos modelados · Actualizado {formatearFecha(datos.medido_en)}</p></>}
  </section>
}
