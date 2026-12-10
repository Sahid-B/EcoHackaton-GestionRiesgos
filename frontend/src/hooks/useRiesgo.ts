import { useEffect, useRef, useState } from 'react'
import { cacheRiesgo } from '../lib/cache'
import { construirUrlGoogle } from '../lib/evacuacion'
import {
  normalizarCoordenada,
  obtenerRiesgo,
  type ConsultaGuardada,
  type Coordenada,
} from '../lib/riesgo'

export type VistaConsulta = {
  consulta: ConsultaGuardada
  origen: 'red' | 'guardado'
}

export function useRiesgo() {
  const [vista, setVista] = useState<VistaConsulta | null>(null)
  const [consultas, setConsultas] = useState<ConsultaGuardada[]>([])
  const [cargando, setCargando] = useState(false)
  const [error, setError] = useState('')
  const [almacenamiento, setAlmacenamiento] = useState(true)
  const solicitud = useRef(0)
  const controlador = useRef<AbortController>()

  useEffect(() => {
    let activa = true
    void cacheRiesgo
      .listar()
      .then((datos) => {
        if (activa && solicitud.current === 0) {
          setConsultas(datos)
          if (datos[0]) setVista({ consulta: datos[0], origen: 'guardado' })
        }
      })
      .catch(() => {
        if (activa) setAlmacenamiento(false)
      })
    return () => {
      activa = false
      controlador.current?.abort()
    }
  }, [])

  async function consultar(punto: Coordenada, usarComoOrigen = true) {
    const id = ++solicitud.current
    controlador.current?.abort()
    const abortar = new AbortController()
    controlador.current = abortar
    const timeout = window.setTimeout(() => abortar.abort(), 12_000)
    setCargando(true)
    setError('')
    setVista(null)
    let consulta: Coordenada
    try {
      consulta = normalizarCoordenada(punto)
    } catch (fallo) {
      window.clearTimeout(timeout)
      setCargando(false)
      setError(
        fallo instanceof Error ? fallo.message : 'La ubicación no es válida.',
      )
      return
    }
    try {
      if (!navigator.onLine)
        throw new Error('No hay conexión para actualizar esta consulta.')
      const respuesta = await obtenerRiesgo(consulta, abortar.signal)
      if (id !== solicitud.current) return
      let guardada: ConsultaGuardada = {
        consulta,
        respuesta,
        guardado_en: new Date().toISOString(),
        ...(respuesta.punto_seguro ? { evacuacion: { origen: usarComoOrigen ? consulta : null, enlace_google: construirUrlGoogle(respuesta.punto_seguro, usarComoOrigen ? consulta : null) } } : {}),
      }
      try {
        guardada = await cacheRiesgo.guardar(consulta, respuesta, usarComoOrigen ? consulta : null)
        const datos = await cacheRiesgo.listar()
        if (id === solicitud.current) {
          setConsultas(datos)
          setAlmacenamiento(true)
        }
      } catch {
        if (id === solicitud.current) setAlmacenamiento(false)
      }
      if (id === solicitud.current)
        setVista({ consulta: guardada, origen: 'red' })
    } catch (fallo) {
      if (id !== solicitud.current) return
      let guardada: ConsultaGuardada | undefined
      try {
        guardada = await cacheRiesgo.leer(consulta)
      } catch {
        setAlmacenamiento(false)
      }
      if (id !== solicitud.current) return
      if (guardada) {
        setVista({ consulta: guardada, origen: 'guardado' })
        setError(
          'No se pudo actualizar. Mostramos una consulta guardada de esta ubicación.',
        )
      } else {
        setError(
          !navigator.onLine
            ? 'No hay una consulta guardada para estas coordenadas. Conéctate y consúltalas primero.'
            : fallo instanceof Error && fallo.name !== 'AbortError'
              ? fallo.message
              : 'La consulta tardó demasiado. Inténtalo de nuevo.',
        )
      }
    } finally {
      window.clearTimeout(timeout)
      if (id === solicitud.current) setCargando(false)
    }
  }

  async function borrar() {
    ++solicitud.current
    controlador.current?.abort()
    setCargando(false)
    try {
      await cacheRiesgo.borrar()
      setConsultas([])
      setVista(null)
      setError('')
      setAlmacenamiento(true)
    } catch {
      setError(
        'No se pudieron eliminar los datos guardados en este dispositivo.',
      )
    }
  }

  return {
    vista,
    consultas,
    cargando,
    error,
    almacenamiento,
    consultar,
    borrar,
  }
}
