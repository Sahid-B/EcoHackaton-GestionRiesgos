// Exporta el segundo logo aprobado a los iconos de instalación de la PWA.
import { chromium } from '@playwright/test'
import { mkdir, readFile, writeFile } from 'node:fs/promises'

const logo = (await readFile(new URL('../public/logo-alertabarrio.png', import.meta.url))).toString('base64')
const carpeta = new URL('../public/icons/', import.meta.url)
await mkdir(carpeta, { recursive: true })
const browser = await chromium.launch({
  channel: process.env.PLAYWRIGHT_CHANNEL || 'chromium',
})
try {
  const page = await browser.newPage()
  for (const [nombre, size] of [
    ['icon-192', 192],
    ['icon-512', 512],
    ['icon-maskable-512', 512],
    ['apple-touch-icon', 180],
  ]) {
    const png = await page.evaluate(
      async ({ logo, size }) => {
        const image = new Image()
        image.src = 'data:image/png;base64,' + logo
        await image.decode()
        const canvas = document.createElement('canvas')
        canvas.width = size
        canvas.height = size
        const ctx = canvas.getContext('2d')
        ctx.fillStyle = '#183e35'
        ctx.fillRect(0, 0, size, size)
        ctx.drawImage(image, 0, 0, size, size)
        return canvas.toDataURL('image/png').split(',')[1]
      },
      { logo, size },
    )
    await writeFile(
      new URL(`${nombre}.png`, carpeta),
      Buffer.from(png, 'base64'),
    )
    console.log(`${nombre}.png (${size}x${size})`)
  }
} finally {
  await browser.close()
}
