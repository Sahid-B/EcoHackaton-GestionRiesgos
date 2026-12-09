import { readdir } from 'node:fs/promises'
import { spawnSync } from 'node:child_process'
import { join } from 'node:path'

async function comprobar(carpeta) {
  for (const entrada of await readdir(carpeta, { withFileTypes: true })) {
    const ruta = join(carpeta, entrada.name)
    if (entrada.isDirectory()) await comprobar(ruta)
    else if (entrada.name.endsWith('.js')) {
      const resultado = spawnSync(process.execPath, ['--check', ruta], {
        stdio: 'inherit',
      })
      if (resultado.status !== 0) process.exit(resultado.status ?? 1)
    }
  }
}
await comprobar('src')
