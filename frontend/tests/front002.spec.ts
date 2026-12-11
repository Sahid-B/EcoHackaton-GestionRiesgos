import { expect, test } from '@playwright/test'
import capa from '../../docs/ejemplos/rest/capa_geojson.json' with { type: 'json' }

// Cesium debe descargar e inicializar el visor 3D en el runner de CI.
// El test Android pasa dentro del límite normal; en escritorio frío puede
// superar 30 s sin que haya un fallo funcional.
test.setTimeout(90_000)

test('el mapa 3D vuela entre ciudades y enciende las capas de BACK-004', async ({
  page,
  context,
}) => {
  // Las teselas externas no deben depender de la red de CI.
  await context.route(/tile\.openstreetmap\.org|cesium\.com/, (route) => route.abort())
  const pedidas: string[] = []
  await context.route('**/api/riesgo/capas/**', (route) => {
    const ruta = new URL(route.request().url()).pathname
    pedidas.push(ruta)
    if (ruta.endsWith('/socavon'))
      return route.fulfill({
        status: 503,
        contentType: 'application/problem+json',
        json: { detail: 'El servicio solicitado no está disponible.', codigo: 'servicio_no_disponible' },
      })
    return route.fulfill({ contentType: 'application/geo+json', json: capa })
  })

  await page.goto('/#mapa')
  const seccion = page.locator('#mapa')
  // Entrar a la sección abre el mapa; no hace falta un segundo clic.

  await expect(seccion.getByRole('region', { name: 'Mapa 3D de Guayaquil' })).toBeVisible({
    timeout: 45_000,
  })
  await expect(seccion.locator('canvas')).toBeVisible({ timeout: 30_000 })
  const inundacion = seccion.getByRole('checkbox', { name: 'Inundación' })
  await expect(inundacion).toBeChecked()
  await expect(inundacion.locator('..').getByText('1 zona', { exact: true })).toBeVisible()
  expect(pedidas).toEqual(expect.arrayContaining(['/api/riesgo/capas/guayaquil/inundacion', '/api/riesgo/capas/guayaquil/deslave', '/api/riesgo/capas/guayaquil/socavon']))

  // Una capa que falla lo dice sin romper el mapa.
  await seccion.getByRole('checkbox', { name: 'Socavón o hundimiento' }).check()
  await expect(seccion.getByText('El servicio solicitado no está disponible.', { exact: true })).toBeVisible()

  await seccion.getByRole('button', { name: 'Esmeraldas' }).click()
  await expect(seccion.getByRole('button', { name: 'Esmeraldas' })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await expect(seccion.getByRole('region', { name: 'Mapa 3D de Esmeraldas' })).toBeVisible()
  await expect
    .poll(() => pedidas)
    .toEqual(
      expect.arrayContaining([
        '/api/riesgo/capas/esmeraldas/inundacion',
        '/api/riesgo/capas/esmeraldas/socavon',
      ]),
    )

  // Apagar una capa no vuelve a pedirla; volver a Guayaquil usa la ya descargada.
  await inundacion.uncheck()
  await seccion.getByRole('button', { name: 'Guayaquil' }).click()
  await inundacion.check()
  await expect(inundacion.locator('..').getByText('1 zona', { exact: true })).toBeVisible()
  expect(pedidas.filter((p) => p === '/api/riesgo/capas/guayaquil/inundacion')).toHaveLength(1)
})

test('el simulador de lluvia y marea sube el agua en el mapa', async ({ page, context }) => {
  await context.route(/tile\.openstreetmap\.org|cesium\.com/, (route) => route.abort())
  await context.route('**/api/riesgo/capas/**', (route) =>
    route.fulfill({ contentType: 'application/geo+json', json: capa }),
  )
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  await page.goto('/#mapa')
  const seccion = page.locator('#mapa')
  await expect(seccion.locator('canvas')).toBeVisible({ timeout: 30_000 })

  const simulador = seccion.getByRole('complementary', { name: '¿Qué pasa si llueve más?' })
  await expect(simulador.getByText('cota de agua: 2.4 m')).toBeVisible()
  await simulador.getByRole('slider', { name: 'Lluvia en milímetros' }).fill('160')
  await simulador.getByRole('slider', { name: 'Marea en metros' }).fill('4')
  await expect(simulador.getByText('cota de agua: 4.4 m')).toBeVisible()
  await expect(simulador.locator('dd').first()).toHaveText('5.200')

  await simulador.getByRole('checkbox', { name: 'Ver el agua simulada en el mapa' }).check()
  // La zona roja del ejemplo se inunda con la cota máxima.
  await expect(seccion.getByText('Cota 4.4 m · 1 zona bajo el agua')).toBeVisible()
  await seccion.getByRole('button', { name: /Girar/ }).click()
  await expect(seccion.getByRole('button', { name: /Detener giro/ })).toHaveAttribute('aria-pressed', 'true')
  await seccion.getByRole('button', { name: /Recentrar/ }).click()
  await expect(seccion.getByRole('button', { name: /Girar/ })).toHaveAttribute('aria-pressed', 'false')
  await seccion.getByRole('button', { name: 'Babahoyo' }).click()
  await expect(seccion.getByRole('region', { name: 'Mapa 3D de Babahoyo' })).toBeVisible()
  expect(errores).toEqual([])
})

test('sin conexión el mapa 3D no se ofrece', async ({ page, context }) => {
  await page.goto('/#mapa')
  await context.setOffline(true)
  const seccion = page.locator('#mapa')
  await expect(seccion.getByRole('button', { name: 'Abrir mapa 3D' })).toBeDisabled()
  await expect(seccion.getByText('El mapa 3D necesita conexión.')).toBeVisible()
})
