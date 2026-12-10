import { expect, test } from '@playwright/test'

test.beforeEach(async ({ context }) => {
  await context.route('**/laboratorio-api/salud', (route) =>
    route.fulfill({
      json: { ibm_configurado: false, envio_habilitado: false },
    }),
  )
})

test('la demostración pública usa la evidencia guardada sin enviar circuitos', async ({
  page,
  context,
}) => {
  let envios = 0
  await context.route('**/laboratorio-api/trabajos', (route) => {
    envios++
    return route.fulfill({
      status: 403,
      json: { detail: 'Envío no autorizado en esta prueba' },
    })
  })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/#laboratorio')
  await expect(
    page.getByRole('heading', { name: 'Un lugar para todos.' }),
  ).toBeVisible()
  await expect(
    page.getByRole('textbox', { name: 'Clave local del operador' }),
  ).not.toBeVisible()
  await page
    .getByRole('button', { name: 'Ver la demostración', exact: true })
    .click()
  await expect(page.getByTestId('cuantico-escena')).toHaveAttribute(
    'data-fase',
    'resultado',
  )
  await expect(
    page.getByRole('heading', { name: 'Cada barrio encuentra su lugar.' }),
  ).toBeVisible()
  await expect(
    page.getByText('Prueba real de IBM · guardada', { exact: true }),
  ).toBeVisible()
  await expect(
    page.getByRole('heading', { name: 'Dos métodos. El mismo mejor reparto.' }),
  ).toBeVisible()
  expect(envios).toBe(0)
})

test('la historia pasa del refugio sobrecargado a un reparto que cabe', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.goto('/#laboratorio')
  const escena = page.getByTestId('cuantico-escena')
  await expect(escena.locator('.q-excedido')).toHaveCount(1)
  await page
    .getByRole('button', { name: 'Ver la demostración', exact: true })
    .click()
  await expect(escena).toHaveAttribute('data-fase', 'opciones', {
    timeout: 10000,
  })
  await expect(escena).toHaveAttribute('data-fase', 'resultado', {
    timeout: 10000,
  })
  await expect(escena.locator('.q-excedido')).toHaveCount(0)
  await expect(escena.locator('.q-confirmado')).toHaveCount(2)
})

test('el modo presentación se puede cerrar con Escape y devuelve el foco', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/#laboratorio')
  const abrir = page.getByRole('button', {
    name: 'Ver en grande',
    exact: true,
  })
  await abrir.click()
  const dialogo = page.getByRole('dialog', {
    name: 'Demostración visual de computación cuántica',
  })
  await expect(dialogo).toBeVisible()
  await expect(
    page.getByRole('button', { name: 'Salir del modo presentación' }),
  ).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(dialogo).toHaveCount(0)
  await expect(abrir).toBeFocused()
})

test('una simulación fallida no conserva la propuesta anterior como resultado válido', async ({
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
  await page.getByText('Controles para el presentador', { exact: true }).click()
  await page
    .getByRole('spinbutton', { name: 'Capacidad del refugio A', exact: true })
    .fill('10')
  await page
    .getByRole('spinbutton', { name: 'Capacidad del refugio B', exact: true })
    .fill('10')
  await page
    .getByRole('button', { name: 'Comparar en simulador', exact: true })
    .click()
  await expect(page.getByRole('alert')).toHaveText(
    'No existe una asignación válida para estas capacidades.',
  )
  await expect(page.getByTestId('cuantico-escena')).toHaveAttribute(
    'data-fase',
    'reto',
  )
  await expect(page.locator('.q-confirmado')).toHaveCount(0)
  await expect(
    page.getByText('Tu escenario de prueba', { exact: true }),
  ).toBeVisible()
})
