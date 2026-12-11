import { z } from 'zod'
import catalogo from '../../../data/referencias/socavones_santo_domingo.json'
const periodo=z.string().regex(/^20\d{2}-(0[1-9]|1[0-2])(?:-(0[1-9]|[12]\d|3[01]))?$/)
const referenciaSchema=z.object({id:z.string(),lugar:z.string(),fecha_aportada:periodo,gravedad_aportada:z.string().nullable(),revision:z.literal('pendiente'),coordenadas:z.null(),nota:z.string(),fuentes:z.array(z.object({nombre:z.string(),url:z.string().url().refine(v=>v.startsWith('https://')),publicado_en:periodo})).min(1)})
export const referenciasSocavones=z.object({ciudad:z.literal('santo-domingo'),recibido_en:periodo,origen:z.string(),items:z.array(referenciaSchema)}).parse(catalogo)
export function formatearPeriodoReferencia(valor:string){
 const [anio,mes,dia]=periodo.parse(valor).split('-')
 const nombre=['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'][Number(mes)-1]
 return dia?Number(dia)+' de '+nombre+' de '+anio:nombre+' de '+anio+' · día no precisado'
}
export function buscarReferenciaEnMaps(lugar:string){return 'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(lugar+', Santo Domingo, Ecuador')}
