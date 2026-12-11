import { devices, expect, test, type Page } from '@playwright/test'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, dirname, resolve } from 'node:path'
import ejemplo from '../../docs/ejemplos/rest/riesgo_respuesta.json' with { type: 'json' }

async function preparar(page: Page) {
  await page.goto('/')
  await expect(
    page.getByText('App lista sin conexión', { exact: true }),
  ).toBeVisible({ timeout: 30_000 })
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready
    if (!navigator.serviceWorker.controller) {
      await new Promise<void>((resolve) =>
        navigator.serviceWorker.addEventListener(
          'controllerchange',
          () => resolve(),
          { once: true },
        ),
      )
    }
  })
}

async function consultar(page: Page, lat = '-2.170998', lon = '-79.922359') {
  if (!(await page.getByRole('spinbutton', { name: 'Latitud' }).isVisible())) {
    await page.getByRole('button', { name: 'Introducir coordenadas' }).click()
  }
  await page.getByRole('spinbutton', { name: 'Latitud' }).fill(lat)
  await page.getByRole('spinbutton', { name: 'Longitud' }).fill(lon)
  await page
    .getByRole('button', { name: 'Consultar coordenadas', exact: true })
    .click()
}

test('manifest, iconos y service worker permiten la instalación', async ({
  playwright,
}, info) => {
  test.setTimeout(60_000)
  // Un contexto normal temporal permite comprobar instalación; el incógnito la impide.
  // CacheStorage genera rutas largas: un perfil corto evita MAX_PATH en Windows.
  const perfil = await mkdtemp(resolve(tmpdir(), 'alertabarrio-pwa-'))
  if (
    dirname(perfil) !== resolve(tmpdir()) ||
    !basename(perfil).startsWith('alertabarrio-pwa-')
  )
    throw new Error('Perfil fuera de la carpeta temporal prevista')
  const dispositivo = devices['Pixel 7']
  const movil = info.project.name === 'android'
  const contexto = await playwright.chromium.launchPersistentContext(perfil, {
    headless: true,
    channel: process.env.PLAYWRIGHT_CHANNEL,
    baseURL: 'http://127.0.0.1:4173',
    viewport: movil ? dispositivo.viewport : { width: 1440, height: 1000 },
    ...(movil
      ? {
          userAgent: dispositivo.userAgent,
          isMobile: true,
          hasTouch: true,
          deviceScaleFactor: dispositivo.deviceScaleFactor,
        }
      : {}),
  })
  try {
    const page = contexto.pages()[0] ?? (await contexto.newPage())
    await preparar(page)
    const manifest = await page.evaluate(async () => {
      const href =
        document.querySelector<HTMLLinkElement>('link[rel=manifest]')!.href
      return fetch(href).then((r) => r.json())
    })
    expect(manifest.name).toBe('AlertaBarrio EC')
    expect(manifest.display).toBe('standalone')
    expect(manifest.scope).toBe('/')
    for (const icono of manifest.icons as { src: string; sizes: string }[]) {
      const size = await page.evaluate(async (src) => {
        const respuesta = await fetch(src)
        const imagen = await createImageBitmap(await respuesta.blob())
        return `${imagen.width}x${imagen.height}`
      }, icono.src)
      expect(size).toBe(icono.sizes)
    }
    const cdp = await contexto.newCDPSession(page)
    const { installabilityErrors } = await cdp.send(
      'Page.getInstallabilityErrors',
    )
    expect(installabilityErrors).toEqual([])
    await cdp.detach()
  } finally {
    await contexto.close()
    await rm(perfil, {
      recursive: true,
      force: true,
      maxRetries: 5,
      retryDelay: 200,
    })
  }
})

test('sin datos no muestra un nivel inventado y funciona el diálogo de instalación', async ({
  page,
}) => {
  const errores: string[] = []
  page.on('pageerror', (error) => errores.push(error.message))
  await page.addInitScript(() => {
    window.addEventListener(
      'beforeinstallprompt',
      (evento) => {
        evento.preventDefault()
        evento.stopImmediatePropagation()
      },
      { capture: true },
    )
  })
  await preparar(page)
  const consulta = page.getByTestId('consulta')
  await expect(consulta.getByText('Sin consulta disponible')).toBeVisible()
  await expect(consulta.getByText('Sin riesgo detectado')).toHaveCount(0)
  await page.getByRole('button', { name: 'Instalar app' }).click()
  await expect(
    page.getByRole('dialog', { name: 'Instala la aplicación' }),
  ).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true)
  expect(errores).toEqual([])
})

test('guarda semáforo y punto seguro y recarga completamente sin red', async ({
  page,
  context,
}) => {
  let peticiones = 0
  await context.route('**/api/riesgo?*', (route) => {
    peticiones++
    return route.fulfill({ json: ejemplo })
  })
  await preparar(page)
  await consultar(page)
  await expect(
    page.getByTestId('consulta').getByText('Peligro inminente'),
  ).toBeVisible()
  await page.getByRole('link', { name: 'Guardados', exact: true }).first().click()
  await expect(
    page.getByText('1 consulta guardada en este dispositivo', { exact: false }),
  ).toBeVisible()
  await page.getByRole('link', { name: 'Mi entorno', exact: true }).first().click()
  await context.setOffline(true)
  await page.reload()
  await expect(
    page.getByTestId('consulta').getByText('Peligro inminente'),
  ).toBeVisible()
  await expect(
    page
      .getByTestId('consulta')
      .getByText('Consulta guardada.', { exact: true }),
  ).toBeVisible()
  await expect(
    page.getByText('No representa el estado actual.', { exact: false }),
  ).toBeVisible()
  await expect(
    page.getByRole('heading', { name: 'Escuela Fiscal 24 de Mayo' }),
  ).toBeVisible()
  expect(peticiones).toBe(1)
  const urls = await page.evaluate(async () => {
    const almacenadas = await Promise.all(
      (await caches.keys()).map(async (nombre) =>
        (await (await caches.open(nombre)).keys()).map((r) => r.url),
      ),
    )
    return almacenadas.flat()
  })
  expect(urls.some((url) => new URL(url).pathname.startsWith('/api/'))).toBe(
    false,
  )
})

test('offline sin consulta previa conserva una pantalla útil', async ({
  page,
  context,
}) => {
  await preparar(page)
  await context.setOffline(true)
  await page.reload()
  await expect(page.getByText('Sin consulta disponible')).toBeVisible()
  await expect(
    page.getByText('Estás sin conexión.', { exact: false }),
  ).toBeVisible()
  await page.getByRole('link', { name: 'Guardados', exact: true }).first().click()
  await expect(page.getByText('Tus referencias aparecerán aquí.')).toBeVisible()
})

test('otra coordenada offline no hereda el semáforo de la anterior', async ({
  page,
  context,
}) => {
  await context.route('**/api/riesgo?*', (route) =>
    route.fulfill({ json: ejemplo }),
  )
  await preparar(page)
  await consultar(page)
  await expect(
    page.getByTestId('consulta').getByText('Peligro inminente'),
  ).toBeVisible()
  await context.setOffline(true)
  await consultar(page, '-2.2', '-79.9')
  await expect(page.getByRole('alert')).toContainText(
    'No hay una consulta guardada para estas coordenadas',
  )
  await expect(
    page.getByTestId('consulta').getByText('Peligro inminente'),
  ).toHaveCount(0)
})

test('un 503 recupera solo la consulta guardada y no la presenta como actual', async ({
  page,
  context,
}) => {
  let responde = true
  await context.route('**/api/riesgo?*', (route) =>
    route.fulfill(
      responde
        ? { json: ejemplo }
        : { status: 503, json: { codigo: 'dependencia_caida' } },
    ),
  )
  await preparar(page)
  await consultar(page)
  await expect(
    page.getByTestId('consulta').getByText('Peligro inminente'),
  ).toBeVisible()
  responde = false
  await consultar(page)
  await expect(
    page
      .getByTestId('consulta')
      .getByText('Consulta guardada.', { exact: true }),
  ).toBeVisible()
  await expect(page.getByRole('alert')).toContainText('No se pudo actualizar')
})

test('respuesta sin punto seguro no inventa lugares y se pueden eliminar los datos', async ({
  page,
  context,
}) => {
  await context.route('**/api/riesgo?*', (route) =>
    route.fulfill({ json: { ...ejemplo, punto_seguro: null } }),
  )
  await preparar(page)
  await consultar(page)
  await expect(
    page.getByText('Sin punto seguro registrado para esta consulta'),
  ).toBeVisible()
  await page.getByRole('link', { name: 'Guardados', exact: true }).first().click()
  await expect(page.getByText('Tus referencias aparecerán aquí.')).toBeVisible()
  await page.getByRole('button', { name: 'Eliminar datos guardados' }).click()
  await page
    .getByRole('button', { name: 'Eliminar datos', exact: true })
    .click()
  await page.getByRole('link', { name: 'Mi entorno', exact: true }).first().click()
  await page.reload()
  await expect(page.getByText('Sin consulta disponible')).toBeVisible()
  await page.getByRole('link', { name: 'Guardados', exact: true }).first().click()
  await expect(
    page.getByText('0 consultas guardadas', { exact: false }),
  ).toBeVisible()
})

test('consulta la ubicación solo después de pulsar el botón', async ({
  page,
  context,
}) => {
  let peticiones = 0
  await context.grantPermissions(['geolocation'])
  await context.setGeolocation({
    latitude: ejemplo.punto.lat,
    longitude: ejemplo.punto.lon,
    accuracy: 10,
  })
  await context.route('**/api/riesgo?*', (route) => {
    peticiones++
    return route.fulfill({ json: ejemplo })
  })
  await preparar(page)
  expect(peticiones).toBe(0)
  await page.getByRole('button', { name: 'Usar mi ubicación' }).click()
  await expect(
    page.getByTestId('consulta').getByText('Peligro inminente'),
  ).toBeVisible()
  expect(peticiones).toBe(1)
})

test('sin almacenamiento disponible mantiene la consulta online y avisa', async ({
  page,
  context,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'indexedDB', {
      get() {
        throw new DOMException('No disponible', 'SecurityError')
      },
    })
  })
  await context.route('**/api/riesgo?*', (route) =>
    route.fulfill({ json: ejemplo }),
  )
  await preparar(page)
  await consultar(page)
  await expect(
    page.getByTestId('consulta').getByText('Peligro inminente'),
  ).toBeVisible()
  await expect(
    page.getByText('No se pueden guardar consultas en este navegador.', {
      exact: false,
    }),
  ).toBeVisible()
  await page.getByRole('link', { name: 'Guardados', exact: true }).first().click()
  await expect(
    page.getByText('0 consultas guardadas', { exact: false }),
  ).toBeVisible()
})

test('una ubicación fuera de cobertura no se confunde con un fallo de almacenamiento', async ({
  page,
  context,
}) => {
  let peticiones = 0
  await context.grantPermissions(['geolocation'])
  await context.setGeolocation({ latitude: 40, longitude: -74 })
  await context.route('**/api/riesgo?*', (route) => {
    peticiones++
    return route.fulfill({ json: ejemplo })
  })
  await preparar(page)
  await page.getByRole('button', { name: 'Usar mi ubicación' }).click()
  await expect(page.getByRole('alert')).toContainText('fuera de la cobertura')
  await expect(
    page.getByText('No se pueden guardar consultas en este navegador.', {
      exact: false,
    }),
  ).toHaveCount(0)
  expect(peticiones).toBe(0)
})
