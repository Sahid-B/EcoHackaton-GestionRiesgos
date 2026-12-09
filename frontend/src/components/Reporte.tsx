import { useEffect, useState, type FormEvent } from 'react'
import {
  ciudadMasCercana,
  enviarReporte,
  ErrorApi,
  tiposRiesgo,
  validarFoto,
  type Ciudad,
  type ReporteCreado,
  type Sesion,
  type TipoRiesgo,
} from '../lib/api'
import { ciudades, coordenadaSchema, type Coordenada } from '../lib/riesgo'
import { Icono } from './Icono'

/** Reporte ciudadano: foto de la cámara, ubicación GPS y tipo de peligro (POST /reportes). */
export function Reporte({
  sesion,
  onCaducada,
}: {
  sesion: Sesion
  onCaducada: () => void
}) {
  const [foto, setFoto] = useState<File | null>(null)
  const [vista, setVista] = useState('')
  const [punto, setPunto] = useState<Coordenada | null>(null)
  const [ciudad, setCiudad] = useState<Ciudad>(sesion.usuario.ciudad)
  const [tipo, setTipo] = useState<TipoRiesgo>('inundacion')
  const [descripcion, setDescripcion] = useState('')
  const [localizando, setLocalizando] = useState(false)
  const [enviando, setEnviando] = useState(false)
  const [error, setError] = useState('')
  const [creado, setCreado] = useState<ReporteCreado | null>(null)

  // La vista previa usa un object URL que hay que liberar.
  useEffect(() => {
    if (!foto) return setVista('')
    const url = URL.createObjectURL(foto)
    setVista(url)
    return () => URL.revokeObjectURL(url)
  }, [foto])

  function elegirFoto(archivo: File | undefined) {
    const problema = validarFoto(archivo)
    setError(problema ?? '')
    setFoto(problema ? null : archivo!)
  }

  function localizar() {
    setError('')
    if (!navigator.geolocation || !window.isSecureContext) {
      setError('La ubicación no está disponible en este navegador.')
      return
    }
    setLocalizando(true)
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setLocalizando(false)
        const nuevo = { lat: coords.latitude, lon: coords.longitude }
        if (!coordenadaSchema.safeParse(nuevo).success) {
          setError('Tu ubicación está fuera de las ciudades que cubre AlertaBarrio.')
          return
        }
        setPunto(nuevo)
        setCiudad(ciudadMasCercana(nuevo))
      },
      (fallo) => {
        setLocalizando(false)
        setError(
          fallo.code === fallo.PERMISSION_DENIED
            ? 'Necesitamos tu ubicación para ubicar el peligro. Actívala en el navegador.'
            : 'No pudimos obtener tu ubicación. Inténtalo de nuevo.',
        )
      },
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 0 },
    )
  }

  async function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault()
    if (!foto) return setError('Toma o elige una foto del peligro.')
    if (!punto) return setError('Agrega tu ubicación con el botón de GPS.')
    setEnviando(true)
    setError('')
    try {
      setCreado(await enviarReporte(sesion, { foto, tipo_riesgo: tipo, ciudad, punto, descripcion }))
      setFoto(null)
      setDescripcion('')
    } catch (fallo) {
      if (fallo instanceof ErrorApi && fallo.status === 401) onCaducada()
      setError(fallo instanceof Error ? fallo.message : 'No pudimos enviar el reporte.')
    } finally {
      setEnviando(false)
    }
  }

  if (creado)
    return (
      <div className="reporte-enviado" role="status">
        <span className="icono-cuadro">
          <Icono nombre="check" />
        </span>
        <h3>{creado.estado === 'confirmado' ? 'Peligro confirmado' : 'Reporte recibido'}</h3>
        <p>
          {creado.estado === 'confirmado'
            ? 'La foto confirmó el peligro. Avisaremos a los vecinos de la zona.'
            : 'Guardamos tu reporte. Queda pendiente hasta que se revise.'}
        </p>
        <button className="boton boton-secundario" onClick={() => setCreado(null)}>
          Enviar otro reporte
        </button>
      </div>
    )

  return (
    <form className="formulario formulario-reporte" onSubmit={(e) => void enviar(e)}>
      <label className="foto-campo">
        <span>Foto del peligro</span>
        {vista ? (
          <img src={vista} alt="Vista previa de la foto" />
        ) : (
          <span className="foto-vacia">
            <Icono nombre="camara" size={28} />
            Toca para abrir la cámara
          </span>
        )}
        {/* capture abre la cámara trasera en el móvil; en escritorio permite elegir un archivo. */}
        <input
          name="foto"
          type="file"
          accept="image/jpeg,image/png"
          capture="environment"
          onChange={(e) => elegirFoto(e.target.files?.[0])}
        />
      </label>

      <div className="ubicacion-campo">
        <button
          type="button"
          className="boton boton-secundario"
          onClick={localizar}
          disabled={localizando}
        >
          <Icono nombre="ubicacion" size={18} />
          {localizando ? 'Obteniendo ubicación…' : punto ? 'Volver a ubicar con GPS' : 'Ubicar el peligro con GPS'}
        </button>
        <p className="subtle" aria-live="polite">
          {punto
            ? `Ubicación: ${punto.lat.toFixed(6)}, ${punto.lon.toFixed(6)}`
            : 'Aún no se ha agregado la ubicación.'}
        </p>
      </div>

      <label>
        ¿Qué tipo de peligro es?
        <select value={tipo} onChange={(e) => setTipo(e.target.value as TipoRiesgo)}>
          {Object.entries(tiposRiesgo).map(([valor, nombre]) => (
            <option key={valor} value={valor}>
              {nombre}
            </option>
          ))}
        </select>
      </label>
      <label>
        Ciudad
        <select value={ciudad} onChange={(e) => setCiudad(e.target.value as Ciudad)}>
          {Object.entries(ciudades).map(([slug, nombre]) => (
            <option key={slug} value={slug}>
              {nombre}
            </option>
          ))}
        </select>
      </label>
      <label>
        Descripción (opcional)
        <textarea
          value={descripcion}
          maxLength={500}
          rows={3}
          placeholder="Ej.: Se abrió un hueco junto a la alcantarilla."
          onChange={(e) => setDescripcion(e.target.value)}
        />
      </label>

      {error && (
        <p className="error-formulario" role="alert">
          {error}
        </p>
      )}
      <button className="boton boton-principal" type="submit" disabled={enviando}>
        {enviando ? 'Enviando reporte…' : 'Enviar reporte'}
        <Icono nombre="flecha" size={17} />
      </button>
    </form>
  )
}
