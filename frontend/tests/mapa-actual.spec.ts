import { expect, test } from '@playwright/test'
import capa from '../../docs/ejemplos/rest/capa_geojson.json' with { type: 'json' }
const vacia={type:'FeatureCollection',features:[]}
const insarVacio={...vacia,total:0,limite:2000,truncado:false,advertencia:'Deformación InSAR; no confirma socavones.'}

test.setTimeout(90000)
test.beforeEach(async({context,page})=>{
  await page.emulateMedia({reducedMotion:'reduce'})
  await context.route(/tile\.openstreetmap\.org|cesium\.com/,r=>r.abort())
  await context.route('**/api/monitoreo/pronosticos/**',r=>r.fulfill({status:503,json:{detail:'Pronóstico no disponible en esta prueba'}}))
  await context.route('**/api/riesgo/capas/**',r=>r.fulfill({json:vacia}))
  await context.route('**/api/riesgo/hundimientos/**',r=>r.fulfill({json:insarVacio}))
  await context.route('**/api/monitoreo/estaciones/**',r=>r.fulfill({status:503,json:{detail:'Sin estaciones en esta prueba'}}))
  await context.route('**/api/monitoreo/incidentes-oficiales/**',r=>r.fulfill({status:503,json:{detail:'Sin fuente en esta prueba'}}))
  await context.route('**/api/reportes/incidentes?**',r=>r.fulfill({json:{items:[],hay_mas:false,total:0,referencias_gestionadas:[],consultado_en:new Date().toISOString()}}))
})
function meteo(ciudad:string,lluvia:number,edad=0){
  const fecha=Date.now()-edad
  return {ciudad,lat:-.25304,lon:-79.17529,fuente:'Open-Meteo',datos_modelados:true,
    medido_en:new Date(fecha).toISOString(),consultado_en:new Date().toISOString(),valido_hasta:new Date(fecha+1800000).toISOString(),
    intervalo_s:900,precipitacion_mm:lluvia,nubosidad_porcentaje:lluvia?95:10,codigo_tiempo:lluvia?61:0,alcance:'Centro urbano; no confirma inundaciones'}
}
test('lluvia reciente cambia las nubes y no usa datos vencidos',async({page,context})=>{
  let lluvia=.8,edad=0
  await context.route('**/api/monitoreo/tiempo-actual/**',r=>r.fulfill({json:meteo(new URL(r.request().url()).pathname.split('/').at(-1)!,lluvia,edad)}))
  const errores:string[]=[];page.on('pageerror',e=>errores.push(e.message))
  await page.goto('/#mapa')
  const mapa=page.locator('#mapa');await mapa.getByRole('button',{name:'Santo Domingo',exact:true}).click()
  await expect(mapa.locator('canvas')).toBeVisible()
  await expect(mapa.getByRole('region',{name:'Mapa 3D de Santo Domingo'})).toHaveAttribute('data-cielo','lluvia')
  await expect(mapa.getByRole('heading',{name:'Lluvia estimada en el centro urbano'})).toBeVisible()
  await expect(mapa.getByText('15 minutos anteriores al dato',{exact:false})).toBeVisible()
  await mapa.getByRole('checkbox',{name:'Nubes y lluvia modelada'}).uncheck()
  await expect(mapa.getByRole('region',{name:'Mapa 3D de Santo Domingo'})).toHaveAttribute('data-cielo','oculto')
  await mapa.getByRole('checkbox',{name:'Nubes y lluvia modelada'}).check()
  lluvia=0;await mapa.getByRole('button',{name:'Actualizar tiempo',exact:true}).click()
  await expect(mapa.getByRole('region',{name:'Mapa 3D de Santo Domingo'})).toHaveAttribute('data-cielo','despejado')
  lluvia=1;edad=1900000;await mapa.getByRole('button',{name:'Actualizar tiempo',exact:true}).click()
  await expect(mapa.getByRole('region',{name:'Mapa 3D de Santo Domingo'})).toHaveAttribute('data-cielo','sin-datos')
  await expect(mapa.getByText('El dato caducó.',{exact:false})).toBeVisible()
  expect(errores).toEqual([])
})
test('reportes e InSAR conservan su estado y no se inventan datos faltantes',async({page,context})=>{
  await context.route('**/api/monitoreo/tiempo-actual/**',r=>r.fulfill({status:503,json:{detail:'Sin datos recientes'}}))
  await context.route('**/api/riesgo/hundimientos/santo-domingo',r=>r.fulfill({json:{...insarVacio,total:1,features:[{type:'Feature',geometry:{type:'Point',coordinates:[-79.17,-.25]},properties:{hundimiento_id:'62f5ad88-5047-4f97-9b05-dad041f34447',ciudad:'santo-domingo',velocidad_mm_ano:-8,fuente:'Sentinel-1 InSAR HyP3 + MintPy',medido_en:new Date().toISOString()}}]}}))
  await context.route('**/api/reportes/incidentes?ciudad=santo-domingo&**',r=>r.fulfill({json:{total:1,referencias_gestionadas:[],consultado_en:new Date().toISOString(),hay_mas:false,items:[{reporte_id:'54fb2e13-d994-4352-a994-15b8ffbb0828',ciudad:'santo-domingo',lat:-.251,lon:-79.173,tipo_riesgo:'deslave',categoria:'via_bloqueada',estado:'confirmado',verificacion:'confirmado_autoridad',situacion:'activo',lugar:null,observado_en:null,revisado_en:null,actualizado_en:new Date().toISOString(),fuente_nombre:'Fuente de prueba',fuente_url:null,foto_url:null,nota_publica:null,creado_en:new Date().toISOString()}]}}))
  await page.goto('/#mapa');const mapa=page.locator('#mapa')
  await expect(mapa.getByText('Todavía no hay productos InSAR cargados',{exact:false})).toBeVisible()
  await mapa.getByRole('button',{name:'Santo Domingo',exact:true}).click()
  await expect(mapa.getByRole('region',{name:'Mapa 3D de Santo Domingo'})).toHaveAttribute('data-indicadores-insar','1')
  await mapa.locator('.insar-lista summary').click()
  await mapa.locator('.insar-lista button').first().click()
  await expect(mapa.locator('.mapa-zona')).toContainText('No confirma un socavón')
  await mapa.locator('.reportes-lista button').first().click()
  await expect(mapa.locator('.mapa-zona')).toContainText('Revisado por autoridad')
  await expect(mapa.getByRole('heading',{name:'Tiempo reciente no disponible'})).toBeVisible()
})
test('las capas grandes se dibujan por lotes sin romper el visor',async({page,context},info)=>{
  await context.route('**/api/monitoreo/tiempo-actual/**',r=>r.fulfill({status:503,json:{detail:'Sin datos recientes'}}))
  const features=Array.from({length:1001},(_,i)=>{const x=-79.91+(i%40)*.0003,y=-2.2+Math.floor(i/40)*.0003;return {...capa.features[0],geometry:{type:'Polygon',coordinates:[[[x,y],[x+.0002,y],[x+.0002,y+.0002],[x,y+.0002],[x,y]]]},properties:{...capa.features[0].properties,zona_id:'50fdb75b-a0c9-42e1-8270-'+String(i).padStart(12,'0'),fuente:'Ejemplo controlado para probar la carga gráfica'}}})
  await context.route('**/api/riesgo/capas/guayaquil/inundacion',r=>r.fulfill({json:{type:'FeatureCollection',features}}))
  const errores:string[]=[];page.on('pageerror',e=>errores.push(e.message))
  await page.goto('/#mapa')
  await expect(page.getByTestId('capa-lote-inundacion')).toHaveAttribute('data-estado','lista',{timeout:60000})
  await expect(page.locator('#mapa canvas')).toBeVisible()
  await page.screenshot({path:info.outputPath('capa-por-lotes.png')})
  expect(errores).toEqual([])
})
