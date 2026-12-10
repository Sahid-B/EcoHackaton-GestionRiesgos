import { expect, test } from '@playwright/test'
import riesgo from '../../docs/ejemplos/rest/riesgo_respuesta.json' with { type: 'json' }
import { mkdir } from 'node:fs/promises'

test.setTimeout(90_000)
test('orientación peatonal, línea y aviso por bloqueo; enlace disponible offline',async({page,context},info)=>{
  // Fondo neutro de prueba: no se descarga cartografía externa ni se inventan incidentes reales.
  await context.route(/tile\.openstreetmap\.org/,route=>route.fulfill({path:'tests/fixtures/tesela-neutra.png',contentType:'image/png'}))
  await context.route(/cesium\.com/,route=>route.abort())
  await context.route('**/api/riesgo?*',route=>route.fulfill({json:riesgo}))
  await context.route('**/api/riesgo/ruta-evacuacion?*',route=>route.fulfill({status:422,json:{codigo:'ruta_no_disponible'}}))
  await context.route('**/api/riesgo/capas/**',route=>route.fulfill({json:{type:'FeatureCollection',features:[]}}))
  await context.route('**/api/reportes/mapa?*',route=>route.fulfill({json:{hay_mas:false,items:[{
    reporte_id:'7c9e6679-7425-40de-944b-e07fc1f90ae7',ciudad:'guayaquil',tipo_riesgo:'deslave',categoria:'via_bloqueada',estado:'confirmado',
    lat:riesgo.punto.lat,lon:riesgo.punto.lon,creado_en:new Date().toISOString(),
  }]}}))
  await page.goto('/')
  await page.getByRole('button',{name:'Introducir coordenadas'}).click()
  await page.getByRole('spinbutton',{name:'Latitud',exact:true}).fill(String(riesgo.punto.lat))
  await page.getByRole('spinbutton',{name:'Longitud',exact:true}).fill(String(riesgo.punto.lon))
  await page.getByRole('button',{name:'Consultar coordenadas',exact:true}).click()
  const tarjeta=page.getByTestId('consulta')
  const url=`https://www.google.com/maps/dir/?api=1&origin=${riesgo.punto.lat},${riesgo.punto.lon}&destination=${riesgo.punto_seguro.lat},${riesgo.punto_seguro.lon}&travelmode=walking`
  await expect(tarjeta.getByRole('link',{name:'Cómo llegar al punto seguro'})).toHaveAttribute('href',url)
  await expect(tarjeta.getByRole('alert')).toContainText('Hay vías bloqueadas o zonas de riesgo cerca del camino.')
  await expect(page.getByText('App lista sin conexión',{exact:true})).toBeVisible({timeout:30000})
  if(info.project.name==='escritorio') {
    await mkdir('../docs/capturas/front005',{recursive:true})
    await tarjeta.screenshot({path:'../docs/capturas/front005/boton.png'})
  }
  await page.getByRole('link',{name:'Mapa 3D',exact:true}).first().click()
  const mapa=page.locator('#mapa')
  await expect(mapa.locator('canvas').first()).toBeVisible({timeout:45000})
  await expect(mapa.getByRole('link',{name:'Cómo llegar al punto seguro'})).toHaveAttribute('href',url)
  await expect(mapa.getByText('Dirección orientativa, no es una ruta verificada',{exact:true})).toBeVisible()
  await expect(mapa.locator('.mapa-lienzo')).toHaveAttribute('data-ruta-evacuacion','direccion')
  await expect(mapa.getByRole('alert').filter({hasText:'Hay vías bloqueadas'})).toBeVisible()
  if(info.project.name==='escritorio') {
    // CameraFlyTo dura 2,5 s; la captura debe mostrar el trayecto después del vuelo.
    await page.waitForTimeout(3000)
    await mapa.locator('.mapa-lienzo').screenshot({path:'../docs/capturas/front005/linea.png'})
    await mapa.getByRole('region',{name:'Orientación al punto seguro'}).screenshot({path:'../docs/capturas/front005/advertencia.png'})
  }
  await page.getByRole('link',{name:'Mi entorno',exact:true}).first().click()
  await expect(tarjeta.getByRole('link',{name:'Cómo llegar al punto seguro'})).toBeVisible()
  await context.setOffline(true)
  await expect(tarjeta.getByRole('link',{name:'Cómo llegar al punto seguro'})).toHaveAttribute('href',url)
  await page.reload()
  await expect(tarjeta.getByRole('link',{name:'Cómo llegar al punto seguro'})).toHaveAttribute('href',url)
  await expect(tarjeta.getByText('Consulta guardada.',{exact:true})).toBeVisible()
})

test('usa el recorrido calculado y vuelve a la dirección si falla el servicio',async({page,context})=>{
  await context.route(/tile\.openstreetmap\.org|cesium\.com/,route=>route.abort())
  await context.route('**/api/riesgo?*',route=>route.fulfill({json:riesgo}))
  await context.route('**/api/riesgo/capas/**',route=>route.fulfill({json:{type:'FeatureCollection',features:[]}}))
  await context.route('**/api/reportes/mapa?*',route=>route.fulfill({json:{items:[],hay_mas:false}}))
  let falla=false
  await context.route('**/api/riesgo/ruta-evacuacion?*',route=>falla?route.fulfill({status:422,json:{codigo:'ruta_no_disponible'}}):route.fulfill({json:{
    type:'Feature',geometry:{type:'LineString',coordinates:[[riesgo.punto.lon,riesgo.punto.lat],[-79.922359,-2.166120],[riesgo.punto_seguro.lon,riesgo.punto_seguro.lat]]},
    properties:{punto_seguro_id:riesgo.punto_seguro.punto_seguro_id,distancia_m:950,tiempo_estimado_min:12.7,tramos_evitados:2,advertencia:'Ruta orientativa, no verificada.',fuente:'OpenStreetMap',calculado_en:new Date().toISOString(),red_descargada_en:'2026-12-09T12:00:00.000Z',accesos_no_verificados_m:10},
  }}))
  await page.goto('/')
  await page.getByRole('button',{name:'Introducir coordenadas'}).click()
  await page.getByRole('spinbutton',{name:'Latitud',exact:true}).fill(String(riesgo.punto.lat))
  await page.getByRole('spinbutton',{name:'Longitud',exact:true}).fill(String(riesgo.punto.lon))
  await page.getByRole('button',{name:'Consultar coordenadas',exact:true}).click()
  await expect(page.getByTestId('consulta').getByRole('link',{name:'Cómo llegar al punto seguro'})).toBeVisible()
  await page.getByRole('link',{name:'Mapa 3D',exact:true}).first().click()
  const mapa=page.locator('#mapa')
  await expect(mapa.locator('.mapa-lienzo')).toHaveAttribute('data-ruta-evacuacion','calculada',{timeout:45000})
  await expect(mapa.getByText('Ruta orientativa sobre calles de OpenStreetMap; no verificada.')).toBeVisible()
  await expect(mapa.getByText(/950 m · 12.7 min a pie/)).toBeVisible()
  falla=true
  await page.getByRole('link',{name:'Mi entorno',exact:true}).first().click()
  await page.getByRole('link',{name:'Mapa 3D',exact:true}).first().click()
  await expect(mapa.locator('.mapa-lienzo')).toHaveAttribute('data-ruta-evacuacion','direccion')
  await expect(mapa.getByText('No hay un recorrido calculado disponible. Se muestra la dirección en línea recta.')).toBeVisible()
})

test('un centro urbano no se usa como ubicación personal',async({page,context})=>{
  await context.route('**/api/riesgo?*',route=>{
    const url=new URL(route.request().url())
    return route.fulfill({json:{...riesgo,punto:{lat:Number(url.searchParams.get('lat')),lon:Number(url.searchParams.get('lon'))}}})
  })
  await page.goto('/')
  await page.getByLabel('O elige una ciudad').selectOption('guayaquil')
  const enlace=page.getByTestId('consulta').getByRole('link',{name:'Cómo llegar al punto seguro'})
  await expect(enlace).toHaveAttribute('href',`https://www.google.com/maps/dir/?api=1&destination=${riesgo.punto_seguro.lat},${riesgo.punto_seguro.lon}&travelmode=walking`)
})
