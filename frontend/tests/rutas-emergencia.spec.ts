import { expect, test } from '@playwright/test'
import catalogo from '../../services/cuantico-python/cuantico/catalogo_geografico.json' with { type: 'json' }

test.beforeEach(async ({ page, context }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await context.route('https://services.arcgisonline.com/**', (r) => r.abort())
  await context.route('https://tile.openstreetmap.org/**', (r) => r.abort())
  await context.route('**/laboratorio-api/salud', (r) => r.fulfill({ json: { ibm_configurado: false, envio_habilitado: false } }))
})

test('la comparación está integrada y conserva el origen y los parámetros personales', async ({ page, context }) => {
  let enviosIBM = 0
  await context.route('**/laboratorio-api/trabajos', (r) => { enviosIBM++; return r.abort() })
  await page.goto('/#rutas')
  const personal = page.getByRole('tabpanel', { name: 'Mi recorrido', exact: false })
  await personal.getByRole('button', { name: 'Babahoyo', exact: true }).click()
  await personal.getByLabel('Barrio o sector de referencia').selectOption('Barreiro')
  await personal.getByRole('radio', { name: 'Reparto cuántico', exact: true }).check()
  await personal.getByRole('spinbutton', { name: 'Personas de tu grupo' }).fill('12')
  await page.getByRole('tab', { name: 'Comparar barrios', exact: false }).click()
  await expect(page).toHaveURL(/#rutas$/)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Rutas de emergencia')
  await expect(page.getByTestId('territorio-escenario')).toHaveAttribute('data-ciudad', 'babahoyo')
  await page.getByRole('button', { name: 'Reparto cuántico', exact: true }).click()
  await expect(page.locator('.qt-origen')).toHaveText('Qiskit · simulación guardada')
  await page.getByRole('tab', { name: 'Mi recorrido', exact: false }).click()
  await expect(personal.getByLabel('Barrio o sector de referencia')).toHaveValue('Barreiro')
  await expect(personal.getByRole('radio', { name: 'Reparto cuántico', exact: true })).toBeChecked()
  await expect(personal.getByRole('spinbutton', { name: 'Personas de tu grupo' })).toHaveValue('12')
  // Al volver, el resultado y la ciudad de la comparación también se conservan.
  await page.getByRole('tab', { name: 'Comparar barrios', exact: false }).click()
  await expect(page.locator('.qt-origen')).toHaveText('Qiskit · simulación guardada')
  const ampliar = page.getByRole('button', { name: 'Ver en grande', exact: false })
  await ampliar.click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(ampliar).toBeFocused()
  expect(enviosIBM).toBe(0)
})

test('el recorrido personal sigue calculando y no se pierde al cambiar de apartado', async ({ page, context }) => {
  const ciudad = catalogo.ciudades.esmeraldas
  const origen = ciudad.barrios[0]
  const destino = ciudad.refugios[0]
  let solicitudes = 0
  await context.route('https://routing.openstreetmap.de/routed-foot/**', (r) => {
    solicitudes++
    if (r.request().url().includes('/table/')) return r.fulfill({ json: {
      code: 'Ok', distances: [[3300, 4100, null, null, null]],
      sources: [{ location: [origen.lon, origen.lat] }],
      destinations: [destino, ciudad.refugios[1], destino, destino, destino].map((p) => ({ location: [p.lon, p.lat] })),
    } })
    return r.fulfill({ json: {
      code: 'Ok', waypoints: [{ location: [origen.lon, origen.lat] }, { location: [destino.lon, destino.lat] }],
      routes: [{ distance: 3300, duration: 2400, geometry: { type: 'LineString', coordinates: [[origen.lon, origen.lat], [destino.lon, destino.lat]] } }],
    } })
  })
  await page.goto('/#rutas')
  const personal = page.getByRole('tabpanel', { name: 'Mi recorrido', exact: false })
  await expect(personal.getByRole('button', { name: 'Satélite', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await personal.getByLabel('Barrio o sector de referencia').selectOption('Las Palmas')
  await personal.getByRole('button', { name: 'Calcular ruta más cercana', exact: true }).click()
  await expect(personal.locator('.rutas-resultado')).toContainText(destino.nombre)
  await expect(personal.locator('.rutas-resultado')).toContainText('3,3 km')
  await personal.getByRole('button', { name: 'Calles', exact: true }).click()
  await page.getByRole('tab', { name: 'Comparar barrios', exact: false }).click()
  await page.getByRole('tab', { name: 'Mi recorrido', exact: false }).click()
  await expect(personal.locator('.rutas-resultado')).toContainText(destino.nombre)
  await expect(personal.getByRole('button', { name: 'Calles', exact: true })).toHaveAttribute('aria-pressed', 'true')
  expect(solicitudes).toBe(2)
  // Teclado accesible: las flechas cambian el apartado y mueven el foco.
  await page.getByRole('tab', { name: 'Mi recorrido', exact: false }).press('ArrowRight')
  await expect(page.getByRole('tab', { name: 'Comparar barrios', exact: false })).toBeFocused()
})
