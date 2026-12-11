import { useEffect, useState, type FormEvent } from 'react'
import {
  ciudadMasCercana,
  categoriasReporte,
  type CategoriaReporte,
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
import { obtenerUbicacion } from '../lib/ubicacion'
import { Icono } from './Icono'

/** Reporte ciudadano: foto de la cámara, ubicación GPS y tipo de peligro (POST /reportes). */
export function Reporte({
  sesion,
  puntoInicial,
  onCaducada,
}: {
  sesion: Sesion
  puntoInicial?: Coordenada | null
  onCaducada: () => void
}) {
  const [foto, setFoto] = useState<File | null>(null)
  const [vista, setVista] = useState('')
  const [punto, setPunto] = useState<Coordenada | null>(null)
  const [ciudad, setCiudad] = useState<Ciudad>(sesion.usuario.ciudad)
  const [tipo, setTipo] = useState<TipoRiesgo>('inundacion')
  const [categoria, setCategoria] = useState<CategoriaReporte>('peligro')
  const [latManual, setLatManual] = useState('')
  const [lonManual, setLonManual] = useState('')
  const [lugar,setLugar]=useState('')
  const [observado,setObservado]=useState('')
  const [descripcion, setDescripcion] = useState('')
  const [localizando, setLocalizando] = useState(false)
  const [enviando, setEnviando] = useState(false)
  const [error, setError] = useState('')
  const [creado, setCreado] = useState<ReporteCreado | null>(null)

  useEffect(()=>{
    if(puntoInicial){setPunto(puntoInicial);setLatManual(String(puntoInicial.lat));setLonManual(String(puntoInicial.lon));setCiudad(ciudadMasCercana(puntoInicial));setCreado(null)}
  },[puntoInicial])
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

  async function localizar() {
    setError('');setLocalizando(true)
    try {
      const c=await obtenerUbicacion()
      const nuevo={lat:c.latitude,lon:c.longitude}
      if(!coordenadaSchema.safeParse(nuevo).success) throw new Error('Ubicación fuera de Ecuador continental.')
      setPunto(nuevo);setCiudad(ciudadMasCercana(nuevo));setLatManual(String(nuevo.lat));setLonManual(String(nuevo.lon))
    } catch(e){setError(e instanceof Error?e.message:'No se pudo obtener la ubicación.')}finally{setLocalizando(false)}
  }
  function aplicarCoordenadas() {
    if(!latManual.trim() || !lonManual.trim()){setError('Completa latitud y longitud.');return}
    const d=coordenadaSchema.safeParse({lat:Number(latManual),lon:Number(lonManual)})
    if(!d.success){setError('Revisa las coordenadas de Ecuador continental.');return}
    setPunto(d.data);setCiudad(ciudadMasCercana(d.data));setError('')
  }

  async function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault()
    if (!foto) return setError('Toma o elige una foto del peligro.')
    if (!punto) return setError('Agrega la ubicación con GPS, coordenadas o seleccionando el lugar en el mapa.')
    if(!observado || new Date(observado).getTime()>Date.now()+300000) return setError('Indica una fecha de observación válida, sin fechas futuras.')
    setEnviando(true)
    setError('')
    try {
      setCreado(await enviarReporte(sesion, { foto, tipo_riesgo: tipo, ciudad, punto, descripcion, categoria, lugar, observado_en:new Date(observado).toISOString() }))
      setFoto(null)
      setDescripcion('');setObservado('');setLugar('')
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
        <h3>{creado.estado === 'confirmado' ? 'Foto clasificada automáticamente' : 'Reporte recibido'}</h3>
        <p>
          {creado.estado === 'confirmado'
            ? 'La clasificación de la foto no confirma que el incidente siga activo. Queda pendiente de revisión humana.'
            : 'Guardamos tu reporte. Queda pendiente hasta que se revise.'}
        </p>
        <button className="boton boton-secundario" onClick={() => setCreado(null)}>
          Enviar otro reporte
        </button>
      </div>
    )

  return (
    <form className="formulario formulario-reporte" onSubmit={(e) => void enviar(e)}>
      <label>¿Qué necesitas reportar?<select value={categoria} onChange={e=>setCategoria(e.target.value as CategoriaReporte)}>{Object.entries(categoriasReporte).map(([v,n])=><option value={v} key={v}>{n}</option>)}</select></label>
      {categoria==='ayuda' && <p className="aviso">Este reporte hace visible la necesidad de ayuda; no confirma el envío de equipos de emergencia.</p>}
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

      <details className="coordenadas-reporte">
        <summary>Ubicar con coordenadas o mapa</summary>
        <div className="grid grid-cols-2 gap-3">
          <label>Latitud del incidente<input type="number" step="any" value={latManual} onChange={e=>setLatManual(e.target.value)} /></label>
          <label>Longitud del incidente<input type="number" step="any" value={lonManual} onChange={e=>setLonManual(e.target.value)} /></label>
        </div>
        <button type="button" className="boton boton-secundario" onClick={aplicarCoordenadas}>Usar estas coordenadas</button>
        <a href="#mapa" className="enlace">Elegir el lugar en el mapa</a>
      </details>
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
      <label>Lugar o calle (sin datos personales)<input value={lugar} onChange={e=>setLugar(e.target.value)} maxLength={160} placeholder="Calle, cruce o referencia del lugar" /></label>
      <label>¿Cuándo observaste el incidente?<input type="datetime-local" value={observado} onChange={e=>setObservado(e.target.value)} /></label>
      <small>Usa la fecha de la observación o fotografía. El reporte quedará pendiente de revisión humana.</small>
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
