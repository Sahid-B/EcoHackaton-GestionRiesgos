import {describe,it,expect} from 'vitest'
import {incidenteSchema} from './api'
import {sinActualizacionReciente,verificacionIncidente,fechaObservacionIncidente} from './incidentes'
const i=incidenteSchema.parse({reporte_id:'54fb2e13-d994-4352-a994-15b8ffbb0828',ciudad:'santo-domingo',tipo_riesgo:'socavon',categoria:'peligro',lat:-.25,lon:-79.17,estado:'confirmado',verificacion:'revision_ia',situacion:'activo',lugar:null,observado_en:null,creado_en:'2026-12-01T10:00:00.000Z',actualizado_en:'2026-12-10T10:00:00.000Z',revisado_en:null,fuente_nombre:'Reporte ciudadano',fuente_url:null,foto_url:null,nota_publica:null})
describe('incidentes con evidencia',()=>{
 it('una clasificación automática no se presenta como revisión humana',()=>expect(verificacionIncidente(i)).toContain('falta revisión humana'))
 it('la hora de consulta no rejuvenece una observación antigua o ausente',()=>{
   expect(sinActualizacionReciente(i)).toBe(true)
   expect(sinActualizacionReciente({...i,observado_en:'2026-12-01T10:00:00.000Z'},Date.parse('2026-12-10T11:00:00Z'))).toBe(true)
   expect(sinActualizacionReciente({...i,observado_en:'2026-12-10T10:00:00.000Z'},Date.parse('2026-12-10T11:00:00Z'))).toBe(false)
 })
 it('una fecha de día no inventa la hora del evento',()=>expect(fechaObservacionIncidente({...i,precision_fecha:'dia',observado_en:'2026-12-09T05:00:00.000Z'})).toContain('hora no informada'))
 it('rechaza enlaces ejecutables y fotos externas en la proyección pública',()=>{
   expect(incidenteSchema.safeParse({...i,fuente_url:'javascript:alert(1)'}).success).toBe(false)
   expect(incidenteSchema.safeParse({...i,foto_url:'https://otro.test/foto'}).success).toBe(false)
 })
})
