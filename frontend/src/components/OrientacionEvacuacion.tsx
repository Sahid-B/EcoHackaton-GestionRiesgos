import { useAvisosEvacuacion } from '../hooks/useAvisosEvacuacion'
import { AVISO_DIRECCION, AVISO_OBSTACULOS, construirUrlGoogle, distanciaHaversine } from '../lib/evacuacion'
import type { ConsultaGuardada } from '../lib/riesgo'
import type { RutaEvacuacion } from '../lib/api'

export function OrientacionEvacuacion({consulta,ruta,cargandoRuta}: {consulta: ConsultaGuardada;ruta?:RutaEvacuacion|null;cargandoRuta?:boolean}) {
  const destino=consulta.respuesta.punto_seguro
  return destino ? <Detalle consulta={consulta} destino={destino} ruta={ruta} cargandoRuta={cargandoRuta}/> : null
}
function Detalle({consulta,destino,ruta,cargandoRuta}: {consulta:ConsultaGuardada;destino:NonNullable<ConsultaGuardada['respuesta']['punto_seguro']>;ruta?:RutaEvacuacion|null;cargandoRuta?:boolean}) {
  const origen=consulta.evacuacion?.origen??null
  const aviso=useAvisosEvacuacion(origen,destino)
  return <section className="evacuacion-detalle" aria-label="Orientación al punto seguro">
    <p className="etiqueta">PUNTO SEGURO REGISTRADO</p>
    <h3>{destino.nombre}</h3>
    <p>{destino.tipo.replaceAll('_',' ')} · {destino.lat.toFixed(6)}, {destino.lon.toFixed(6)}</p>
    {origen && <p>{Math.round(distanciaHaversine(origen,destino)).toLocaleString('es-EC')} m en línea recta desde el punto consultado.</p>}
    <p><strong>{ruta?'Ruta orientativa sobre calles de OpenStreetMap; no verificada.':AVISO_DIRECCION}</strong></p>
    {ruta && <><p>{ruta.properties.distancia_m.toLocaleString('es-EC')} m · {ruta.properties.tiempo_estimado_min} min a pie a 4,5 km/h. {ruta.properties.tramos_evitados} tramos excluidos en la red.</p><small>Incluye {ruta.properties.accesos_no_verificados_m} m de accesos en línea recta sin verificar. No contempla accesibilidad, pendientes ni cambios posteriores. Red descargada: {ruta.properties.red_descargada_en??'fecha no disponible'}.</small></>}
    {cargandoRuta!==undefined && !ruta && <small role="status">{cargandoRuta?'Buscando un recorrido por calles…':'No hay un recorrido calculado disponible. Se muestra la dirección en línea recta.'}</small>}
    <a className="boton boton-principal" href={construirUrlGoogle(destino,origen)} target="_blank" rel="noopener noreferrer">Cómo llegar al punto seguro</a>
    <small>Abre Google Maps a pie. La navegación externa no incorpora nuestros bloqueos. Sin conexión, abrir el enlace depende de la app instalada y sus mapas descargados.</small>
    {aviso.cerca && <p className="aviso evacuacion-advertencia" role="alert">{AVISO_OBSTACULOS}</p>}
    <small>{aviso.comprobando ? 'Comprobando reportes y zonas cercanas…' : aviso.incompleto ? 'No se pudo comprobar toda la información de obstáculos. La ausencia de avisos no confirma transitabilidad.' : 'La información disponible puede estar incompleta o cambiar. Confirma las indicaciones de las autoridades.'}</small>
  </section>
}
