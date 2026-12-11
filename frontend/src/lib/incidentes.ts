import type { Incidente } from './api'
export const situacionesIncidente = {activo:'Activo reportado',en_reparacion:'En reparación',resuelto:'Resuelto',sin_actualizar:'Situación sin actualizar'} as const
export function verificacionIncidente(i:Incidente) {
  return i.verificacion==='registro_oficial'?'Registro de fuente oficial · vigencia por comprobar':i.verificacion==='confirmado_autoridad'?'Revisado por autoridad':i.verificacion==='revision_ia'?'Revisión automática de foto · falta revisión humana':'Pendiente de verificación'
}
/** La fecha de consulta nunca sustituye la fecha de observación. */
export function sinActualizacionReciente(i:Incidente,ahora=Date.now()) {
  const fecha=i.observado_en && Date.parse(i.observado_en)
  return !fecha || fecha>ahora+300000 || ahora-fecha>86400000
}
export function fechaLocalFormulario(fecha:string) {
  const d=new Date(fecha);return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16)
}

export function fechaObservacionIncidente(i:Incidente) {
  if(!i.observado_en)return 'No informada'
  return new Intl.DateTimeFormat('es-EC',{timeZone:'America/Guayaquil',day:'numeric',month:'short',year:'numeric',...(i.precision_fecha==='dia'?{}:{hour:'numeric',minute:'2-digit'})}).format(new Date(i.observado_en))+(i.precision_fecha==='dia'?' · hora no informada':'')
}
