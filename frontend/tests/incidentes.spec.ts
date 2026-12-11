import {expect,test} from '@playwright/test'
import sesionEjemplo from '../../docs/ejemplos/rest/sesion_respuesta.json' with {type:'json'}
const id='54fb2e13-d994-4352-a994-15b8ffbb0828',otro='64fb2e13-d994-4352-a994-15b8ffbb0828'
const vacia={type:'FeatureCollection',features:[]}
function incidente(cambios:Record<string,unknown>={}){return {reporte_id:id,ciudad:'santo-domingo',tipo_riesgo:'socavon',categoria:'peligro',lat:-.251,lon:-79.173,estado:'confirmado',verificacion:'confirmado_autoridad',situacion:'activo',lugar:'Socavón de prueba con evidencia',observado_en:new Date(Date.now()-20*86400000).toISOString(),creado_en:new Date(Date.now()-20*86400000).toISOString(),actualizado_en:new Date().toISOString(),revisado_en:new Date().toISOString(),fuente_nombre:'Fuente de prueba',fuente_url:'https://ejemplo.test/evidencia',foto_url:null,nota_publica:'Registro de prueba: no representa un incidente real.',precision_fecha:'hora',...cambios}}
function pagina(items:unknown[],referencias:string[]=[]){return {items,total:items.length,hay_mas:false,consultado_en:new Date().toISOString(),referencias_gestionadas:referencias}}
function oficiales(items:unknown[]=[]){return {ciudad:'santo-domingo',items,hay_mas:false,consultado_en:new Date().toISOString(),ventana_dias:7,fuente:'SNGR de prueba',fuente_url:'https://ejemplo.test/capa',estado_fuente:'consultada',alcance:'Datos simulados solo para esta prueba'}}
test.setTimeout(90000)
test.beforeEach(async({page,context})=>{
 await page.emulateMedia({reducedMotion:'reduce'})
 await context.route(/tile.openstreetmap.org|cesium.com/,r=>r.abort())
 await context.route('**/api/riesgo/capas/**',r=>r.fulfill({json:vacia}))
 await context.route('**/api/riesgo/hundimientos/**',r=>r.fulfill({json:{...vacia,total:0,limite:2000,truncado:false,advertencia:'Sin datos de prueba'}}))
 await context.route('**/api/monitoreo/**',r=>r.fulfill({status:503,json:{detail:'Fuente no disponible en esta prueba'}}))
 await context.route('**/api/reportes/incidentes?**',r=>r.fulfill({json:pagina([])}))
})
test('conserva un incidente antiguo, muestra evidencia y filtra por revisión y resolución',async({page,context},info)=>{
 const activo=incidente(),pendiente=incidente({reporte_id:otro,lugar:'Observación pendiente de prueba',estado:'pendiente',verificacion:'pendiente',situacion:'resuelto'})
 await context.route('**/api/reportes/incidentes?**',r=>r.fulfill({json:pagina(new URL(r.request().url()).searchParams.get('incluir_resueltos')==='true'?[activo,pendiente]:[activo])}))
 await page.goto('/#mapa');const mapa=page.locator('#mapa')
 await mapa.getByRole('button',{name:'Santo Domingo',exact:true}).click()
 await expect(mapa.locator('.reportes-lista button')).toHaveCount(1)
 await mapa.locator('.reportes-lista button').first().click()
 await mapa.getByRole('button',{name:'Ver evidencia y seguimiento'}).click()
 const detalle=mapa.getByRole('region',{name:'Evidencia y seguimiento del incidente'})
 await expect(detalle).toContainText('Sin observación de las últimas 24 horas')
 await expect(detalle.getByRole('link',{name:'Consultar evidencia original'})).toHaveAttribute('href','https://ejemplo.test/evidencia')
 await expect(detalle).toContainText('Revisado por autoridad')
 await expect(detalle.getByText('Revisar y actualizar · autoridad')).toHaveCount(0)
 await detalle.screenshot({path:info.outputPath('incidente-evidencia.png')})
 await mapa.getByRole('checkbox',{name:'Incluir resueltos'}).check()
 await expect(mapa.locator('.reportes-lista button')).toHaveCount(2)
 await mapa.getByRole('checkbox',{name:'Solo revisados por autoridad'}).check()
 await expect(mapa.locator('.reportes-lista button')).toHaveCount(1)
})
test('una observación oficial mantiene precisión de día y no afirma vigencia actual',async({page,context},info)=>{
 const i=incidente({tipo_riesgo:'inundacion',verificacion:'registro_oficial',estado:'pendiente',situacion:'sin_actualizar',precision_fecha:'dia',lugar:'Anegamiento de prueba',observado_en:new Date(Date.now()-2*86400000).toISOString(),revisado_en:null})
 await context.route('**/api/monitoreo/incidentes-oficiales/**',r=>r.fulfill({json:{...oficiales([i]),ciudad:new URL(r.request().url()).pathname.split('/').at(-1),items:new URL(r.request().url()).pathname.endsWith('santo-domingo')?[i]:[]}}))
 await page.goto('/#mapa');const mapa=page.locator('#mapa');await mapa.getByRole('button',{name:'Santo Domingo',exact:true}).click()
 await mapa.locator('.reportes-lista button').first().click();await mapa.getByRole('button',{name:'Ver evidencia y seguimiento'}).click()
 const detalle=mapa.locator('#detalle-incidente');await expect(detalle).toContainText('hora no informada');await expect(detalle).toContainText('vigencia por comprobar')
 await detalle.screenshot({path:info.outputPath('fuente-oficial.png')})
 await mapa.getByRole('checkbox',{name:'Solo revisados por autoridad'}).check()
 await expect(mapa.locator('.reportes-lista button')).toHaveCount(0)
 await expect(mapa.getByText('Esto no confirma que no existan inundaciones',{exact:false})).toBeVisible()
})
test('una autoridad documenta una resolución y una consulta fallida no muestra ausencia de peligro',async({page,context})=>{
 const sesion={...sesionEjemplo,expira_en:new Date(Date.now()+3600000).toISOString(),usuario:{...sesionEjemplo.usuario,rol:'autoridad'}}
 await context.addInitScript(s=>sessionStorage.setItem('alertabarrio-sesion',JSON.stringify(s)),sesion)
 let i=incidente(),cuerpo:Record<string,unknown>|undefined,fallo=false
 await context.route('**/api/reportes/incidentes?**',r=>fallo?r.fulfill({status:503,json:{detail:'Fuente de seguimiento no disponible'}}):r.fulfill({json:pagina([i])}))
 await context.route('**/api/reportes/*/seguimiento',r=>{cuerpo=r.request().postDataJSON();i={...i,...cuerpo,actualizado_en:new Date(Date.now()+1000).toISOString()};return r.fulfill({json:i})})
 await page.goto('/#mapa');const mapa=page.locator('#mapa');await mapa.getByRole('button',{name:'Santo Domingo',exact:true}).click()
 await mapa.locator('.reportes-lista button').first().click();await mapa.getByRole('button',{name:'Ver evidencia y seguimiento'}).click()
 const detalle=mapa.locator('#detalle-incidente');await detalle.getByText('Revisar y actualizar · autoridad').click()
 await detalle.getByRole('combobox',{name:'Situación',exact:true}).selectOption('resuelto')
 await detalle.getByLabel('Fecha y hora de la observación',{exact:true}).fill('2026-12-08T10:00')
 await detalle.getByRole('button',{name:'Guardar revisión'}).click()
 await expect.poll(()=>cuerpo?.situacion).toBe('resuelto')
 expect(cuerpo?.actualizado_esperado).toBeTruthy()
 fallo=true;await mapa.getByRole('button',{name:'Actualizar puntos'}).click()
 await expect(mapa.getByRole('alert').filter({hasText:'Fuente de seguimiento no disponible'})).toBeVisible()
 await expect(mapa.getByText('Esto no confirma que no existan inundaciones',{exact:false})).toHaveCount(0)
})

test('estaciones muestran valores y fecha de observación sin convertir lecturas antiguas en tiempo actual',async({page,context})=>{
 await context.route('**/api/monitoreo/estaciones/**',r=>r.fulfill({json:{ciudad:new URL(r.request().url()).pathname.split('/').at(-1),fuente:'INAMHI de prueba',fuente_url:'https://ejemplo.test/visor',radio_m:25000,consultado_en:new Date().toISOString(),catalogo_consultado_en:new Date().toISOString(),alcance:'Puntual',estaciones:[{id_estacion:1,codigo:'MTEST',lat:-.25,lon:-79.17,distancia_m:1000,estado_transmision:'TRANSMITIENDO',propietario:'Fuente de prueba',error_mediciones:null,mediciones:[{tipo:'precipitacion',valor:.4,unidad:'mm',periodo:'Acumulado horario de prueba',observado_en:new Date(Date.now()-5*3600000).toISOString(),reciente:false}]}]}}))
 await page.goto('/#mapa');const mapa=page.locator('#mapa');await mapa.getByRole('button',{name:'Santo Domingo',exact:true}).click()
 await mapa.locator('.estaciones-panel summary').click()
 await expect(mapa.locator('.estaciones-panel')).toContainText('Lectura antigua; no describe el momento actual')
 await expect(mapa.getByRole('button',{name:'Ubicar MTEST'})).toBeVisible()
 await expect(mapa.locator('.estaciones-panel')).toContainText('ni confirma una inundación')
})
