import { useEffect, useState } from 'react'
import { obtenerTiempoActual, type Ciudad, type TiempoActual } from '../lib/api'

export function useTiempoActual(ciudad: Ciudad) {
  const [registro, setRegistro] = useState<TiempoActual | null>(null)
  const [error, setError] = useState('')
  const [cargando, setCargando] = useState(true)
  const [revision, setRevision] = useState(0)
  const [ahora, setAhora] = useState(Date.now())
  useEffect(() => {
    const reloj = setInterval(() => setAhora(Date.now()), 30000)
    const consulta = setInterval(() => setRevision((n) => n + 1), 300000)
    return () => { clearInterval(reloj); clearInterval(consulta) }
  }, [])
  useEffect(() => {
    const controlador = new AbortController()
    setRegistro(null); setError(''); setCargando(true)
    void obtenerTiempoActual(ciudad, controlador.signal).then((d) => { if (!controlador.signal.aborted) setRegistro(d) })
      .catch((e: Error) => { if (!controlador.signal.aborted) setError(e.message) })
      .finally(() => { if (!controlador.signal.aborted) { setCargando(false); setAhora(Date.now()) } })
    return () => controlador.abort()
  }, [ciudad, revision])
  // No mostrar datos de la ciudad anterior mientras termina de cambiar el efecto.
  return { datos: registro?.ciudad === ciudad ? registro : null, error, cargando, ahora, actualizar: () => setRevision((n) => n + 1) }
}
