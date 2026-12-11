import {describe,it,expect} from 'vitest'
import {formatearPeriodoReferencia,buscarReferenciaEnMaps,referenciasSocavones} from './referencias-socavones'
describe('precisión de las referencias aportadas',()=>{
 it('conserva un mes sin inventar día ni hora',()=>{expect(formatearPeriodoReferencia('2026-12')).toBe('diciembre de 2026 · día no precisado');expect(formatearPeriodoReferencia('2026-10')).toBe('octubre de 2026 · día no precisado')})
 it('conserva el día indicado sin asignar una hora',()=>expect(formatearPeriodoReferencia('2026-12-05')).toBe('5 de diciembre de 2026'))
 it('mantiene sin coordenadas ni confirmación las referencias por ubicar',()=>{expect(referenciasSocavones.items.every(r=>r.coordenadas===null&&r.revision==='pendiente')).toBe(true);expect(referenciasSocavones.items[0].gravedad_aportada).toBe('Grave')})
 it('abre una búsqueda de lugar y no una ruta hacia un punto inventado',()=>{const u=new URL(buscarReferenciaEnMaps('Niño de Belén y pasaje La Paz'));expect(u.pathname).toBe('/maps/search/');expect(u.searchParams.get('query')).toContain('Niño de Belén')})
})
