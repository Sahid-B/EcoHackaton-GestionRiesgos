import { configuracion } from './config.js'
import { iniciarServicio } from './servicio.js'
import { log } from './errores.js'

try {
  const servicio = await iniciarServicio(configuracion())
  let cerrando = false
  const cerrar = async () => {
    if (cerrando) return
    cerrando = true
    await servicio.cerrar()
  }
  process.on('SIGINT', () => {
    void cerrar().catch(() => {
      process.exitCode = 1
    })
  })
  process.on('SIGTERM', () => {
    void cerrar().catch(() => {
      process.exitCode = 1
    })
  })
} catch {
  // Las excepciones de clientes HTTP pueden contener URLs con tokens: nunca se imprimen.
  log('arranque_fallido_revisar_configuracion_y_dependencias')
  process.exitCode = 1
}
