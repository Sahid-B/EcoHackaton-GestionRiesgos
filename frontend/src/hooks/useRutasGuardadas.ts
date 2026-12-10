import { useEffect, useState } from 'react'
import { almacenRutas, type NuevaRutaGuardada, type RutaGuardada } from '../lib/rutas-guardadas'

export function useRutasGuardadas() {
  const [rutas, setRutas] = useState<RutaGuardada[]>([])
  const [error, setError] = useState('')
  const [cargando, setCargando] = useState(true)
  useEffect(() => {
    let vigente = true
    void almacenRutas.listar().then((datos) => { if (vigente) setRutas(datos) })
      .catch(() => { if (vigente) setError('No pudimos leer las rutas guardadas en este dispositivo.') })
      .finally(() => { if (vigente) setCargando(false) })
    return () => { vigente = false }
  }, [])
  async function actualizar(accion: () => Promise<unknown>) {
    try {
      await accion()
      setRutas(await almacenRutas.listar())
      setError('')
    } catch (fallo) {
      const mensaje = fallo instanceof Error && fallo.message.startsWith('Ya tienes 50')
        ? fallo.message : 'No pudimos cambiar las rutas guardadas. Revisa el almacenamiento del navegador e inténtalo de nuevo.'
      setError(mensaje)
      throw new Error(mensaje)
    }
  }
  return { rutas, error, cargando,
    guardar: (ruta: NuevaRutaGuardada) => actualizar(() => almacenRutas.guardar(ruta)),
    eliminar: (id: string) => actualizar(() => almacenRutas.eliminar(id)),
    borrar: () => actualizar(() => almacenRutas.borrar()),
  }
}
