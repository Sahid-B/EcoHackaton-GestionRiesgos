import { expect, test } from '@playwright/test'
import riesgo from '../../docs/ejemplos/rest/riesgo_respuesta.json' with { type: 'json' }
import { mkdir } from 'node:fs/promises'

test.setTimeout(90_000)
test('orientación peatonal, línea y aviso por bloqueo; enlace disponible offline',async({page,context},info)=>{
  await context.route(/tile\.openstreetmap\.org|cesium\.com/,route=>route.abort())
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
  await expect(mapa.getByRole('alert').filter({hasText:'Hay vías bloqueadas'})).toBeVisible()
  if(info.project.name==='escritorio') {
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
