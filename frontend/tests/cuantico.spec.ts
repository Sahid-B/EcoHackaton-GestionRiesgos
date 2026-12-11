import { expect, test } from '@playwright/test'
import pruebas from '../../docs/evidencias/cuantico-territorio-simulador.json' with { type: 'json' }

test.beforeEach(async ({ context, page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await context.route('**/laboratorio-api/salud', (route) =>
    route.fulfill({
      json: { ibm_configurado: false, envio_habilitado: false },
    }),
  )
  // La disponibilidad del satélite se comprueba en la revisión visual con conexión.
  await context.route('https://services.arcgisonline.com/**', (route) =>
    route.abort(),
  )
})

test('la demo geográfica usa simulador guardado y no consume IBM', async ({
  page,
  context,
}) => {
  let envios = 0
  await context.route('**/laboratorio-api/trabajos', (route) => {
    envios++
    return route.fulfill({ status: 403, json: { detail: 'No autorizado' } })
  })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/#laboratorio')
  await expect(
    page.getByRole('heading', { name: 'Laboratorio cuántico', exact: true }),
  ).toBeVisible()
  await expect(page.getByTestId('territorio-escenario')).toHaveAttribute(
    'data-ciudad',
    'esmeraldas',
  )
  await expect(page.locator('.qt-barrio')).toHaveCount(3)
  await expect(page.locator('.qt-barrio').first()).toContainText('Las Palmas')
  await expect(
    page.getByRole('textbox', { name: 'Clave local del operador' }),
  ).not.toBeVisible()
  await page
    .getByRole('button', { name: 'Reparto cuántico', exact: true })
    .click()
  await expect(page.locator('.qt-origen')).toHaveText(
    'Qiskit · simulación guardada',
  )
  await expect(page.locator('.qt-conclusion-mapa')).toContainText(
    'Los tres grupos caben',
  )
  expect(envios).toBe(0)
})

test('las cinco ciudades actualizan barrios y recorridos', async ({ page }) => {
  // Inicializa Cesium y recorre cinco ciudades; en CI las cinco transiciones
  // pueden tardar más que una prueba aislada, aunque el estado sea correcto.
  test.setTimeout(120_000)
  await page.goto('/#laboratorio')
  for (const [nombre, id, barrio] of [
    ['Guayaquil', 'guayaquil', 'El Cisne II'],
    ['Santo Domingo', 'santo-domingo', 'Zaracay'],
    ['Esmeraldas', 'esmeraldas', 'Las Palmas'],
    ['San Vicente', 'san-vicente', 'Barrio Santa Martha'],
    ['Babahoyo', 'babahoyo', 'Barreiro'],
  ]) {
    await page.getByRole('button', { name: nombre, exact: true }).click()
    await expect(page.getByTestId('territorio-escenario')).toHaveAttribute(
      'data-ciudad',
      id,
    )
    await expect(page.locator('.qt-barrio').first()).toContainText(barrio)
    const reparto = page.getByRole('button', {
      name: 'Reparto cuántico',
      exact: true,
    })
    await expect(reparto).toBeEnabled()
    await reparto.click()
    await expect(page.locator('.qt-saturado')).toHaveCount(0)
    await page.locator('.qt-barrio').first().click()
    await expect(page.locator('.qt-localidad')).toContainText(barrio)
  }
})

test('el reparto cambia Las Palmas y elimina la sobrecapacidad supuesta', async ({
  page,
}) => {
  await page.goto('/#laboratorio')
  await expect(page.locator('.qt-saturado')).toHaveCount(1)
  await expect(page.locator('.qt-barrio').first()).toContainText(
    'Unidad Educativa Margarita Cortés',
  )
  await page
    .getByRole('button', { name: 'Reparto cuántico', exact: true })
    .click()
  await expect(page.locator('.qt-barrio').first()).toContainText(
    'Ex Escuela Guillermina Díaz de Plaza',
  )
  await expect(page.locator('.qt-saturado')).toHaveCount(0)
  await expect(page.locator('.qt-ocupacion')).toContainText('60 / 60')
  await expect(page.locator('.qt-ocupacion')).toContainText('40 / 60')
})

test('la presentación sale con Escape y devuelve el foco', async ({ page }) => {
  await page.goto('/#laboratorio')
  const abrir = page.getByRole('button', {
    name: 'Ver en grande',
    exact: false,
  })
  await abrir.click()
  const dialogo = page.getByRole('dialog', {
    name: 'Demostración territorial de computación cuántica',
  })
  await expect(dialogo).toBeVisible()
  await expect(
    page.getByRole('button', { name: 'Salir del modo presentación' }),
  ).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(dialogo).toHaveCount(0)
  await expect(abrir).toBeFocused()
})

test('un fallo de imágenes permite recuperar el mapa sin perder la comparación', async ({
  page,
}) => {
  await page.goto('/#laboratorio')
  await expect(
    page.getByRole('button', { name: 'Reintentar mapa' }),
  ).toBeVisible({ timeout: 20000 })
  await expect(page.locator('.qt-mapa-estado')).toContainText(
    'El proveedor del mapa no respondió',
  )
  await expect(page.locator('.qt-barrio')).toHaveCount(3)
  await page
    .getByText('Los lugares y sus fuentes', { exact: false })
    .first()
    .click()
  await expect(
    page.getByRole('link', { name: 'Consultar registro' }).first(),
  ).toBeVisible()
})

test('una simulación inviable elimina la propuesta previa', async ({
  page,
  context,
}) => {
  await context.route('**/laboratorio-api/simulaciones', (route) =>
    route.fulfill({
      status: 422,
      json: {
        detail: 'No existe una asignación válida para estas capacidades.',
      },
    }),
  )
  await page.goto('/#laboratorio')
  await page
    .getByText('Controles para el presentador', { exact: false })
    .first()
    .click()
  await page
    .getByRole('spinbutton', { name: 'Capacidad del sitio 1' })
    .fill('10')
  await page
    .getByRole('spinbutton', { name: 'Capacidad del sitio 2' })
    .fill('10')
  await page
    .getByRole('button', { name: 'Comparar en simulador', exact: true })
    .click()
  await expect(page.getByRole('alert')).toHaveText(
    'No existe una asignación válida para estas capacidades.',
  )
  await expect(page.locator('.qt-origen')).toHaveText('Escenario sin resultado')
  await expect(page.locator('.qt-conclusion-mapa')).toContainText(
    'No hay una propuesta válida',
  )
  await expect(page.locator('.qt-barrio').first()).not.toContainText(
    'por la red peatonal',
  )
})

test('una evidencia de otra ciudad no se aplica al mapa actual', async ({
  page,
  context,
}) => {
  await context.route('**/laboratorio-api/simulaciones', (route) =>
    route.fulfill({ json: pruebas.babahoyo }),
  )
  await page.goto('/#laboratorio')
  await page
    .getByText('Controles para el presentador', { exact: false })
    .first()
    .click()
  await page
    .getByRole('button', { name: 'Comparar en simulador', exact: true })
    .click()
  await expect(page.getByRole('alert')).toContainText(
    'pertenece a otro escenario',
  )
  await expect(page.getByTestId('territorio-escenario')).toHaveAttribute(
    'data-ciudad',
    'esmeraldas',
  )
  await expect(page.locator('.qt-barrio').first()).toContainText(
    'Sin reparto válido',
  )
})
