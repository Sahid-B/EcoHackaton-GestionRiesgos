import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { notificacionSchema, formatearPronostico } from '../src/contratos.js'
import { Repositorio } from '../src/repositorio.js'
const ahora=new Date().toISOString();const vence=new Date(Date.now()+3600000).toISOString()
const evento=()=>({evento_id:randomUUID(),tipo:'pronostico_lluvia',version:1,ocurrido_en:ahora,origen:'monitoreo-python',datos:{ciudad:'guayaquil',nivel:'naranja',alcance:'ciudad',lluvia_pronostico_mm_24h:100,umbral_mm_24h:80,medido_en:ahora,expira_en:vence,fuente:'open-meteo'}})
test('valida pronóstico y lo diferencia de peligro confirmado',()=>{
 const e=notificacionSchema.parse(evento());const texto=formatearPronostico(e)
 assert.match(texto,/AVISO PREVENTIVO/);assert.match(texto,/no confirma/);assert.doesNotMatch(texto,/PELIGRO INMINENTE/)
})
test('rechaza pronóstico sin umbral superado, vencimiento inválido y origen falso',()=>{
 let e=evento();e.datos.lluvia_pronostico_mm_24h=1;assert.equal(notificacionSchema.safeParse(e).success,false)
 e=evento();e.datos.expira_en=ahora;assert.equal(notificacionSchema.safeParse(e).success,false)
 e=evento();e.origen='frontend';assert.equal(notificacionSchema.safeParse(e).success,false)
})
test('aviso por ciudad respeta bajas, ciudad y nivel mínimo',()=>{
 const repo=Object.create(Repositorio.prototype);const d=evento().datos
 const s={activa:true,ciudad:'guayaquil',nivel_minimo:'naranja',lat:-2.2,lon:-79.9,radio_m:500}
 assert.equal(repo.elegible(s,d),true)
 assert.equal(repo.elegible({...s,activa:false},d),false)
 assert.equal(repo.elegible({...s,ciudad:'babahoyo'},d),false)
 assert.equal(repo.elegible({...s,nivel_minimo:'rojo'},d),false)
})
