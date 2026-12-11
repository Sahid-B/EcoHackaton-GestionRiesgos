import { expect, test, type Page } from '@playwright/test'
import riesgo from '../../docs/ejemplos/rest/riesgo_respuesta.json' with { type: 'json' }
import sesionEjemplo from '../../docs/ejemplos/rest/sesion_respuesta.json' with { type: 'json' }

// El ejemplo del contrato ya caducó: se usa una expiración futura.
const sesion = { ...sesionEjemplo, expira_en: new Date(Date.now() + 3_600_000).toISOString() }
// JPEG mínimo: solo importa el tipo y que no esté vacío.
const jpeg = Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/2Q==', 'base64')

async function entrar(page: Page) {
  await page.getByLabel('Correo').fill('maria.perez@example.com')
  await page.getByLabel('Contraseña').fill('Clave-Segura-2026')
  await page.getByRole('button', { name: 'Entrar a mi cuenta' }).click()
}

test('reporta un peligro con foto y GPS tras iniciar sesión', async ({ page, context }) => {
  await context.grantPermissions(['geolocation'])
  await context.setGeolocation({ latitude: -0.25304, longitude: -79.17529, accuracy: 10 })
  await context.route('**/api/usuarios/auth/login', (route) => route.fulfill({ json: sesion }))
  let peticion: { auth?: string; cuerpo: string } | undefined
  await context.route('**/api/reportes', (route) => {
    peticion = {
      auth: route.request().headers().authorization,
      cuerpo: route.request().postDataBuffer()!.toString('latin1'),
    }
    return route.fulfill({
      status: 201,
      json: { reporte_id: '7c9e6679-7425-40de-944b-e07fc1f90ae7', estado: 'confirmado' },
    })
  })

  await page.goto('/#reportar')
  const seccion = page.locator('#reportar')
  await entrar(page)
  await expect(seccion.getByRole('button', { name: /Salir \(María Pérez\)/ })).toBeVisible()

  // Sin foto ni ubicación no se envía nada.
  await seccion.getByRole('button', { name: 'Enviar reporte' }).click()
  await expect(seccion.getByRole('alert')).toHaveText('Toma o elige una foto del peligro.')

  await seccion.locator('input[name=foto]').setInputFiles({ name: 'hueco.jpg', mimeType: 'image/jpeg', buffer: jpeg })
  await expect(seccion.getByRole('img', { name: 'Vista previa de la foto' })).toBeVisible()
  await seccion.getByRole('button', { name: 'Ubicar el peligro con GPS' }).click()
  await expect(seccion.getByText('Ubicación: -0.253040, -79.175290')).toBeVisible()
  await expect(seccion.getByLabel('Ciudad')).toHaveValue('santo-domingo')
  await seccion.getByLabel('¿Qué tipo de peligro es?').selectOption('socavon')
  await seccion.getByLabel('¿Cuándo observaste el incidente?').fill('2026-12-08T09:30')
  await seccion.getByLabel('Descripción (opcional)').fill('Hueco junto a la alcantarilla')
  await seccion.getByRole('button', { name: 'Enviar reporte' }).click()

  await expect(seccion.getByRole('heading', { name: 'Foto clasificada automáticamente' })).toBeVisible()
  expect(peticion?.auth).toBe(`Bearer ${sesion.token}`)
  for (const [campo, valor] of [
    ['tipo_riesgo', 'socavon'],
    ['ciudad', 'santo-domingo'],
    ['lat', '-0.25304'],
    ['lon', '-79.17529'],
    ['descripcion', 'Hueco junto a la alcantarilla'],
  ])
    expect(peticion?.cuerpo).toContain(`name="${campo}"\r\n\r\n${valor}\r\n`)
  expect(peticion?.cuerpo).toContain('filename="hueco.jpg"')
})

test('si la sesión caducó al reportar, vuelve a pedir el acceso', async ({ page, context }) => {
  await context.grantPermissions(['geolocation'])
  await context.setGeolocation({ latitude: -2.170998, longitude: -79.922359, accuracy: 10 })
  await context.route('**/api/usuarios/auth/login', (route) => route.fulfill({ json: sesion }))
  await context.route('**/api/reportes', (route) =>
    route.fulfill({
      status: 401,
      contentType: 'application/problem+json',
      body: JSON.stringify({ codigo: 'no_autenticado', detail: 'Token caducado.' }),
    }),
  )
  await page.goto('/#reportar')
  const seccion = page.locator('#reportar')
  await entrar(page)
  await seccion.getByLabel('¿Cuándo observaste el incidente?').fill('2026-12-08T09:30')
  await seccion.locator('input[name=foto]').setInputFiles({ name: 'a.jpg', mimeType: 'image/jpeg', buffer: jpeg })
  await seccion.getByRole('button', { name: 'Ubicar el peligro con GPS' }).click()
  await seccion.getByRole('button', { name: 'Enviar reporte' }).click()
  await expect(seccion.getByText('Entra o crea tu cuenta para enviar un reporte')).toBeVisible()
})

test('se suscribe a las alertas del punto consultado', async ({ page, context }) => {
  await context.route('**/api/riesgo?*', (route) => route.fulfill({ json: riesgo }))
  await context.route('**/api/usuarios/auth/login', (route) => route.fulfill({ json: sesion }))
  let cuerpo: unknown
  await context.route('**/api/alertas/suscripciones', (route) => {
    cuerpo = route.request().postDataJSON()
    return route.fulfill({ status: 201, json: {
      suscripcion_id: '7c9e6679-7425-40de-944b-e07fc1f90ae7', activa: false,
      enlace_telegram: 'https://t.me/AlertaBarrioEC_bot?start=7c9e6679-7425-40de-944b-e07fc1f90ae7',
    } })
  })

  await page.goto('/')
  await page.getByRole('button', { name: 'Introducir coordenadas' }).click()
  await page.getByRole('spinbutton', { name: 'Latitud' }).fill('-2.170998')
  await page.getByRole('spinbutton', { name: 'Longitud' }).fill('-79.922359')
  await page.getByRole('button', { name: 'Consultar coordenadas', exact: true }).click()
  await expect(page.getByTestId('consulta').getByText('Peligro inminente · Inundación')).toBeVisible()

  await page.getByRole('button', { name: 'Recibir alertas de esta zona' }).click()
  const dialogo = page.getByRole('dialog', { name: 'Recibe avisos de esta zona' })
  await expect(dialogo.getByText('Entra para activar las alertas')).toBeVisible()
  await dialogo.getByLabel('Correo').fill('maria.perez@example.com')
  await dialogo.getByLabel('Contraseña').fill('Clave-Segura-2026')
  await dialogo.getByRole('button', { name: 'Entrar a mi cuenta' }).click()
  await dialogo.getByLabel('ID de chat de Telegram').fill('123456789')
  await dialogo.getByRole('button', { name: 'Activar alertas' }).click()

  await expect(dialogo.getByRole('status')).toContainText('hasta confirmar no recibirás alertas')
  await expect(dialogo.getByRole('link', { name: 'Confirmar en Telegram' })).toHaveAttribute('href', 'https://t.me/AlertaBarrioEC_bot?start=7c9e6679-7425-40de-944b-e07fc1f90ae7')
  expect(cuerpo).toEqual({
    chat_id: '123456789',
    ciudad: 'guayaquil',
    lat: -2.170998,
    lon: -79.922359,
    radio_m: 1000,
    nivel_minimo: 'naranja',
  })
})
