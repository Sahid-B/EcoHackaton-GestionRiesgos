import { lazy, Suspense, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { alojamientos, fuentesSinUbicacion, sectoresDeOrigen } from '../lib/alojamientos'
import { centrosCiudades, ciudadMasCercana, type Ciudad } from '../lib/api'
import { distanciaHaversine } from '../lib/evacuacion'
import { calcularRutaPeatonal, fuenteRutas, type RepartoDeGrupos, type RutaPeatonal } from '../lib/ruta-peatonal'
import { ciudades, coordenadaSchema, type Coordenada } from '../lib/riesgo'
import { distanciaLegible, type RutaTerritorial } from '../lib/territorio-cuantico'
import type { NuevaRutaGuardada, RutaGuardada } from '../lib/rutas-guardadas'
import { Icono } from './Icono'
import './laboratorio-territorial.css'
import './rutas-emergencia.css'

const Mapa = lazy(() => import('./cuantico/MapaCuanticoReal'))
const Comparacion = lazy(() => import('./LaboratorioTerritorial'))
const rutasVacias: RutaTerritorial[] = []
const nombreCiudades = Object.keys(ciudades) as Ciudad[]

export default function RutasEmergencia({ conectado, alGuardarRuta, rutasGuardadas }: {
  conectado: boolean
  alGuardarRuta?: (ruta: NuevaRutaGuardada) => Promise<void>
  rutasGuardadas?: RutaGuardada[]
}) {
  const [apartado, setApartado] = useState<'personal' | 'comparacion'>('personal')
  const [comparacionAbierta, setComparacionAbierta] = useState(false)
  const [satelite, setSatelite] = useState(true)
  const [ciudad, setCiudad] = useState<Ciudad>('esmeraldas')
  const [origen, setOrigen] = useState<Coordenada | null>(null)
  const [nombreOrigen, setNombreOrigen] = useState('')
  const [ruta, setRuta] = useState<RutaPeatonal | null>(null)
  const [metodo, setMetodo] = useState<'cercano' | 'cuantico'>('cercano')
  const [personasGrupo, setPersonasGrupo] = useState('1')
  const [plazasCercano, setPlazasCercano] = useState('60')
  const [plazasAlternativa, setPlazasAlternativa] = useState('60')
  const [marcando, setMarcando] = useState(false)
  const [estado, setEstado] = useState<'gps' | 'calculando' | null>(null)
  const [error, setError] = useState('')
  const [encuadre, setEncuadre] = useState(0)
  const [mostrarTodos, setMostrarTodos] = useState(false)
  const [latitud, setLatitud] = useState('')
  const [longitud, setLongitud] = useState('')
  const consulta = useRef<AbortController | null>(null)
  const seleccion = useRef(0)
  const sitios = alojamientos[ciudad]
  const informe = fuentesSinUbicacion[ciudad]
  const sectores = sectoresDeOrigen[ciudad]
  const candidatos = sitios.flatMap((sitio, indice) => sitio.solo_consulta ? [] : [{ sitio, indice }])
  const permiteReparto = candidatos.length >= 2
  const referencias = origen ? sectores.filter((sector) => distanciaHaversine(origen, sector) > 200).slice(0, 2) : sectores.slice(0, 2)
  const vista = useMemo(() => ({ nombre: ciudades[ciudad], barrios: [], refugios: alojamientos[ciudad] }), [ciudad])
  const destino = ruta ? sitios[ruta.destino] : null
  const repartoActual = ruta?.reparto

  function abrirApartado(id: 'personal' | 'comparacion') {
    setApartado(id)
    if (id === 'comparacion') setComparacionAbierta(true)
  }

  useEffect(() => () => {
    seleccion.current++
    consulta.current?.abort()
  }, [])

  function nuevaSeleccion() {
    seleccion.current++
    consulta.current?.abort()
    setEstado(null)
    setRuta(null)
    setMostrarTodos(false)
    setError('')
  }

  function elegirCiudad(id: Ciudad) {
    nuevaSeleccion()
    setCiudad(id)
    setOrigen(null)
    setNombreOrigen('')
    setMarcando(false)
    setLatitud('')
    setLongitud('')
    if (alojamientos[id].filter((sitio) => !sitio.solo_consulta).length < 2) setMetodo('cercano')
  }

  function fijarOrigen(punto: Coordenada, nombre: string, buscarCiudad = false) {
    nuevaSeleccion()
    setMarcando(false)
    const id = buscarCiudad ? ciudadMasCercana(punto) : ciudad
    const coberturaM = id === 'san-vicente' ? 8000 : 25_000
    if (distanciaHaversine(punto, centrosCiudades[id]) > coberturaM) {
      setError('El origen está fuera de la cobertura de esta ciudad. Elige otra ciudad o marca un punto dentro de la zona.')
      return
    }
    setCiudad(id)
    if (alojamientos[id].filter((sitio) => !sitio.solo_consulta).length < 2) setMetodo('cercano')
    setOrigen(punto)
    setNombreOrigen(nombre)
    setLatitud(punto.lat.toFixed(5))
    setLongitud(punto.lon.toFixed(5))
  }

  function obtenerGPS() {
    if (!navigator.geolocation) { setError('Este navegador no ofrece ubicación. Marca un punto o escribe las coordenadas.'); return }
    nuevaSeleccion()
    setMarcando(false)
    setEstado('gps')
    const turno = seleccion.current
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => { if (turno === seleccion.current) fijarOrigen({ lat: coords.latitude, lon: coords.longitude }, 'Mi ubicación GPS', true) },
      () => {
        if (turno !== seleccion.current) return
        setEstado(null)
        setError('No pudimos obtener tu ubicación. Revisa el permiso del navegador o marca el origen a mano.')
      },
      { enableHighAccuracy: true, maximumAge: 30_000, timeout: 12_000 },
    )
  }

  function usarCoordenadas(evento: FormEvent) {
    evento.preventDefault()
    const numero = (valor: string) => valor.trim() ? Number(valor.trim().replace(',', '.')) : NaN
    const punto = coordenadaSchema.safeParse({ lat: numero(latitud), lon: numero(longitud) })
    if (!punto.success) { setError('Escribe una latitud y longitud válidas.'); return }
    fijarOrigen(punto.data, 'Coordenadas ingresadas', true)
  }

  async function trazarRuta() {
    if (!origen || !conectado || estado) return
    nuevaSeleccion()
    setMarcando(false)
    let grupos: RepartoDeGrupos | undefined
    if (metodo === 'cuantico') {
      if (!permiteReparto || referencias.length < 2) {
        setError('El reparto cuántico necesita dos alojamientos y dos grupos de referencia además de tu grupo.')
        return
      }
      const valores = [personasGrupo, plazasCercano, plazasAlternativa]
      const [personas, cercano, alternativa] = valores.map(Number)
      if (valores.some((v) => !v.trim()) || ![personas, cercano, alternativa].every(Number.isInteger)
          || personas < 1 || personas > 300 || cercano < 0 || cercano > 300 || alternativa < 0 || alternativa > 300) {
        setError('Ingresa de 1 a 300 personas y de 0 a 300 plazas en cada alojamiento del ensayo.')
        return
      }
      grupos = { sectores: [referencias[0], referencias[1]], personas: [personas, 35, 25], plazas: [cercano, alternativa] }
    }
    const controlador = new AbortController()
    consulta.current = controlador
    setEstado('calculando')
    try {
      const calculada = await calcularRutaPeatonal(origen, candidatos.map(({ sitio }) => sitio), controlador.signal, grupos)
      if (controlador.signal.aborted) return
      const reparto = calculada.reparto
      setRuta({
        ...calculada,
        destino: candidatos[calculada.destino].indice,
        reparto: reparto && { ...reparto, sitios: [candidatos[reparto.sitios[0]].indice, candidatos[reparto.sitios[1]].indice] },
      })
    } catch (fallo) {
      if (!controlador.signal.aborted) setError(fallo instanceof Error && fallo.name === 'Error'
        ? fallo.message : 'No se pudo calcular el recorrido peatonal. Intenta nuevamente.')
    } finally {
      if (consulta.current === controlador) {
        consulta.current = null
        if (!controlador.signal.aborted) setEstado(null)
      }
    }
  }

  return (
    <section className="rutas-vylo" aria-labelledby="rutas-titulo">
      <header className="rutas-cabecera">
        <div><h1 id="rutas-titulo">Rutas de emergencia</h1>
          <p>Ubica alojamientos documentados y consulta cómo llegar a pie desde donde estás.</p></div>
        <a className="boton boton-secundario" href="#laboratorio">Laboratorio cuántico <Icono nombre="flecha" size={16} /></a>
      </header>

      <div className="rutas-apartados" role="tablist" aria-label="Apartados de rutas de emergencia"
        onKeyDown={(evento) => {
          if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(evento.key)) return
          evento.preventDefault()
          const siguiente = evento.key === 'Home' ? 'personal' : evento.key === 'End' ? 'comparacion' : apartado === 'personal' ? 'comparacion' : 'personal'
          abrirApartado(siguiente)
          document.getElementById(`rutas-tab-${siguiente}`)?.focus()
        }}>
        <button type="button" id="rutas-tab-personal" role="tab" aria-selected={apartado === 'personal'}
          aria-controls="rutas-panel-personal" tabIndex={apartado === 'personal' ? 0 : -1} onClick={() => abrirApartado('personal')}>
          <Icono nombre="ubicacion" size={19} /><span>Mi recorrido<small>Desde tu ubicación hasta un alojamiento</small></span>
        </button>
        <button type="button" id="rutas-tab-comparacion" role="tab" aria-selected={apartado === 'comparacion'}
          aria-controls="rutas-panel-comparacion" tabIndex={apartado === 'comparacion' ? 0 : -1} onClick={() => abrirApartado('comparacion')}>
          <Icono nombre="mapa" size={19} /><span>Comparar barrios<small>Mapa satelital y reparto experimental</small></span>
        </button>
      </div>

      <div id="rutas-panel-personal" role="tabpanel" aria-labelledby="rutas-tab-personal" className="rutas-contenido" hidden={apartado !== 'personal'}>
      <div className="rutas-ciudades" role="group" aria-label="Ciudad">
        {nombreCiudades.map((id) => <button type="button" key={id} aria-pressed={id === ciudad} onClick={() => elegirCiudad(id)}>{ciudades[id]}</button>)}
      </div>

      <div className="rutas-mapa-y-origen">
        <section className="rutas-tarjeta rutas-mapa" aria-label={`Mapa de alojamientos de ${ciudades[ciudad]}`}>
          <div className="rutas-mapa-cabecera"><h2>{ciudades[ciudad]}</h2>
            <button type="button" className="boton boton-secundario" onClick={() => {
              if (ruta) setMostrarTodos((todos) => !todos)
              setEncuadre((n) => n + 1)
            }} disabled={!conectado}>{ruta ? (mostrarTodos ? 'Ver recorrido' : 'Ver alojamientos') : 'Recentrar'}</button>
          </div>
          <div className="rutas-lienzo">
            {conectado && apartado === 'personal' ? <Suspense fallback={<p role="status">Abriendo el mapa…</p>}>
              <Mapa ciudad={vista} rutas={rutasVacias} seleccionado={null} satelite={satelite} movimiento={false} encuadre={encuadre}
                origen={origen} rutaPersonal={ruta} enfocarRecorrido={!mostrarTodos} alMarcarOrigen={marcando ? (punto) => fijarOrigen(punto, 'Punto marcado en el mapa') : undefined} />
            </Suspense> : <p role="status">El mapa necesita conexión. Puedes consultar el listado de alojamientos.</p>}
            {conectado && <div className="rutas-base" role="group" aria-label="Base del mapa de mi recorrido">
              <button type="button" aria-pressed={satelite} onClick={() => setSatelite(true)}>Satélite</button>
              <button type="button" aria-pressed={!satelite} onClick={() => setSatelite(false)}>Calles</button>
            </div>}
          </div>
          <p className="rutas-leyenda"><span>● Tu origen</span><span>⌂ Alojamiento documentado</span><span>━ Recorrido a pie</span>{ruta?.accesos.some((m) => m >= 5) && <span>┄ Acceso aproximado</span>}</p>
        </section>

        <section className="rutas-tarjeta rutas-origen" aria-labelledby="rutas-origen-titulo">
          <h2 id="rutas-origen-titulo">¿Desde dónde sales?</h2>
          <div className="rutas-controles">
            <button type="button" className="boton boton-secundario" onClick={obtenerGPS} disabled={estado === 'gps'}><Icono nombre="ubicacion" size={18} /> Usar mi ubicación</button>
            <button type="button" className="boton boton-secundario" disabled={!conectado} aria-pressed={marcando} onClick={() => setMarcando(!marcando)}><Icono nombre="mapa" size={18} /> {marcando ? 'Cancelar selección' : 'Marcar en el mapa'}</button>
          </div>
          {marcando && <p className="rutas-estado" role="status">Toca el mapa para marcar tu punto de partida.</p>}
          {estado === 'gps' && <p role="status">Buscando tu ubicación…</p>}
          <label className="rutas-campo">Barrio o sector de referencia
            <select value={sectores.some((sector) => sector.nombre === nombreOrigen) ? nombreOrigen : ''} onChange={(evento) => {
              const sector = sectores.find(({ nombre }) => nombre === evento.target.value)
              if (sector) fijarOrigen(sector, sector.nombre)
            }}>
              <option value="" disabled>Elige un sector</option>
              {sectores.map((sector) => <option key={sector.nombre}>{sector.nombre}</option>)}
            </select>
          </label>
          <details className="rutas-coordenadas">
            <summary>Ingresar coordenadas</summary>
            <form onSubmit={usarCoordenadas}>
              <label className="rutas-campo">Latitud<input inputMode="decimal" value={latitud} onChange={(e) => setLatitud(e.target.value)} /></label>
              <label className="rutas-campo">Longitud<input inputMode="decimal" value={longitud} onChange={(e) => setLongitud(e.target.value)} /></label>
              <button className="boton boton-secundario" type="submit">Usar coordenadas</button>
            </form>
          </details>
          {origen && <p className="rutas-estado" role="status"><strong>{nombreOrigen}</strong> · {origen.lat.toFixed(5)}, {origen.lon.toFixed(5)}</p>}
          <fieldset className="rutas-metodo">
            <legend>Método de cálculo</legend>
            <label><input type="radio" name="metodo-ruta" checked={metodo === 'cercano'} onChange={() => { nuevaSeleccion(); setMetodo('cercano') }} /> Más cercano</label>
            <label><input type="radio" name="metodo-ruta" checked={metodo === 'cuantico'} disabled={!permiteReparto} onChange={() => { nuevaSeleccion(); setMetodo('cuantico') }} /> Reparto cuántico</label>
          </fieldset>
          {!permiteReparto && <p className="rutas-nota">En esta ciudad hay un solo alojamiento habilitado para trazado en el catálogo. El reparto necesita dos.</p>}
          {metodo === 'cuantico' && <div className="rutas-parametros">
            <p className="rutas-nota">QAOA distribuye tu grupo y otros dos grupos de referencia entre dos alojamientos. Las plazas son supuestas.</p>
            {referencias.length === 2 && <p className="rutas-nota">Grupos de referencia: {referencias[0].nombre} (35 personas) y {referencias[1].nombre} (25 personas).</p>}
            <label className="rutas-campo">Personas de tu grupo<input type="number" min="1" max="300" value={personasGrupo} onChange={(e) => { nuevaSeleccion(); setPersonasGrupo(e.target.value) }} /></label>
            <div className="rutas-cupos">
              <label className="rutas-campo">Plazas del primero<input type="number" min="0" max="300" value={plazasCercano} onChange={(e) => { nuevaSeleccion(); setPlazasCercano(e.target.value) }} /></label>
              <label className="rutas-campo">Plazas del segundo<input type="number" min="0" max="300" value={plazasAlternativa} onChange={(e) => { nuevaSeleccion(); setPlazasAlternativa(e.target.value) }} /></label>
            </div>
          </div>}
          <p className="rutas-nota">Al calcular, las coordenadas del recorrido se envían a <a href={fuenteRutas} target="_blank" rel="noreferrer">FOSSGIS</a>.</p>
          <button type="button" className="boton boton-principal" disabled={!origen || !conectado || !!estado} onClick={() => void trazarRuta()}>
            <Icono nombre="ruta" size={18} /> {estado === 'calculando' ? 'Calculando ruta…' : metodo === 'cuantico' ? 'Calcular con reparto cuántico' : 'Calcular ruta más cercana'}
          </button>
          {error && <p className="error-mensaje" role="alert">{error}</p>}
          {ruta && destino && <div className="rutas-resultado" role="status">
            <span>{ruta.reparto ? 'Asignación de tu grupo · QAOA simulado' : 'Más cercano por calles entre los sitios comparados'}</span>
            <strong>{destino.nombre}</strong>
            <p>{distanciaLegible(ruta.distancia)} · {Math.max(1, Math.round(ruta.duracion / 60))} min estimados a pie</p>
            <p className="rutas-nota">{destino.estado_fuente}. Confirma el acceso antes de salir.</p>
            {repartoActual && <ul className="rutas-ocupacion">
              {repartoActual.sitios.map((indice, i) => <li key={indice}>{sitios[indice].nombre} · {repartoActual.ocupacion[i]}/{i === 0 ? plazasCercano : plazasAlternativa} plazas supuestas</li>)}
            </ul>}
          </div>}
        </section>
      </div>

      <section className="rutas-tarjeta rutas-sitios" aria-labelledby="rutas-sitios-titulo">
        <h2 id="rutas-sitios-titulo">Alojamientos documentados <span className="contador">{sitios.length}</span></h2>
        <p className="rutas-nota">Confirma la apertura, el cupo y el estado de las vías con las autoridades. El trazado es orientativo y usa la red de OpenStreetMap.</p>
        {informe && <p className="rutas-nota">{informe.texto} <a href={informe.fuente} target="_blank" rel="noreferrer">Ver informe</a></p>}
        <ul className="rutas-listado">
          {sitios.map((sitio) => <li key={sitio.nombre} className={sitio === destino ? 'rutas-sitio-elegido' : undefined}>
            <Icono nombre="escudo" size={20} />
            <div><strong>{sitio.nombre}</strong><p>{sitio.estado_fuente}</p>
              {sitio.solo_consulta && <p>Ubicación de consulta, excluida del cálculo.</p>}
              <div className="rutas-fuentes"><a href={sitio.fuente} target="_blank" rel="noreferrer">Fuente</a>{sitio.coordenadas_fuente && <a href={sitio.coordenadas_fuente} target="_blank" rel="noreferrer">Coordenadas</a>}</div>
            </div>
          </li>)}
        </ul>
        <p className="rutas-nota"><a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap</a> · <a href="https://www.openstreetmap.org/fixthemap" target="_blank" rel="noreferrer">Corregir mapa</a></p>
      </section>
      </div>

      <div id="rutas-panel-comparacion" role="tabpanel" aria-labelledby="rutas-tab-comparacion" className="rutas-contenido" hidden={apartado !== 'comparacion'}>
        {comparacionAbierta && <Suspense fallback={<p role="status">Abriendo la comparación de barrios…</p>}>
          <Comparacion integrado ciudadInicial={ciudad} conectado={conectado} visible={apartado === 'comparacion'}
            alGuardarRuta={alGuardarRuta} rutasGuardadas={rutasGuardadas} />
        </Suspense>}
      </div>
    </section>
  )
}
