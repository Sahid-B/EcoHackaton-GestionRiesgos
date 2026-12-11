import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import type { Ciudad } from '../lib/api'
import type { ResultadoCuantico } from '../lib/cuantico'
import {
  catalogoTerritorial,
  coloresTerritorio,
  distanciaLegible,
  ocupacionTerritorial,
  rutasDelResultado,
  rutasMasCercanas,
} from '../lib/territorio-cuantico'
import pruebasJSON from '../../../docs/evidencias/cuantico-territorio-simulador.json'
import { AVISO_RUTA_GUARDADA, claveRuta, type NuevaRutaGuardada, type RutaGuardada } from '../lib/rutas-guardadas'
import { Icono } from './Icono'
import './laboratorio-territorial.css'

const MapaReal = lazy(() => import('./cuantico/MapaCuanticoReal'))
const PruebaAnterior = lazy(() => import('./LaboratorioCuantico'))
type Trabajo = {
  id: string
  estado: string
  job_id: string | null
  backend: string | null
  resultado: ResultadoCuantico | null
  error: string | null
}
type Salud = { ibm_configurado: boolean; envio_habilitado: boolean }
const pruebas = pruebasJSON as Record<Ciudad, ResultadoCuantico>
const listaCiudades = Object.entries(catalogoTerritorial.ciudades) as [
  Ciudad,
  (typeof catalogoTerritorial.ciudades)[Ciudad],
][]

async function pedir<T>(ruta: string, opciones?: RequestInit): Promise<T> {
  const r = await fetch(`/laboratorio-api/${ruta}`, {
    ...opciones,
    cache: 'no-store',
  })
  const d = await r.json().catch(() => null)
  if (!r.ok)
    throw new Error(
      typeof d?.detail === 'string'
        ? d.detail
        : (d?.detail?.mensaje ??
          'El laboratorio no respondió. Puedes seguir explorando el mapa y la prueba guardada.'),
    )
  return d as T
}

export default function LaboratorioTerritorial({ conectado = true, alGuardarRuta, rutasGuardadas = [], integrado = false, ciudadInicial = 'esmeraldas', visible = true }: {
  conectado?: boolean
  integrado?: boolean
  ciudadInicial?: Ciudad
  visible?: boolean
  alGuardarRuta?: (ruta: NuevaRutaGuardada) => Promise<void>
  rutasGuardadas?: RutaGuardada[]
}) {
  const [guardandoRuta, setGuardandoRuta] = useState(false)
  const [mensajeRuta, setMensajeRuta] = useState('')
  const [ciudadId, setCiudadId] = useState<Ciudad>(ciudadInicial)
  const ciudad = catalogoTerritorial.ciudades[ciudadId]
  const [modo, setModo] = useState<'cercano' | 'cuantico'>('cercano')
  const [seleccionado, setSeleccionado] = useState<number | null>(null)
  const [satelite, setSatelite] = useState(true)
  const [encuadre, setEncuadre] = useState(0)
  const [presentacion, setPresentacion] = useState(false)
  const [resultado, setResultado] = useState<ResultadoCuantico | null>(
    pruebas[ciudadInicial],
  )
  const [guardado, setGuardado] = useState(true)
  const [capacidades, setCapacidades] = useState([60, 60])
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState('')
  const [trabajo, setTrabajo] = useState<Trabajo | null>(null)
  const [salud, setSalud] = useState<Salud | null>(null)
  const [operador, setOperador] = useState('')
  const [confirmado, setConfirmado] = useState(false)
  const [idTrabajo, setIdTrabajo] = useState('')
  const [anterior, setAnterior] = useState(false)
  const [animacion, setAnimacion] = useState(true)
  const [reducir, setReducir] = useState(
    () => window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  )
  const panel = useRef<HTMLDivElement>(null)
  const cerrar = useRef<HTMLButtonElement>(null)
  const turno = useRef(0)
  const activo =
    !!trabajo &&
    !['DONE', 'ERROR', 'CANCELLED', 'ENVIO_INCIERTO'].includes(trabajo.estado)
  const bloqueado = ocupado || activo
  const geografico =
    resultado?.escenario.ciudad === ciudadId &&
    resultado?.datos?.version_catalogo === catalogoTerritorial.version &&
    resultado?.datos?.sha256_catalogo ===
      pruebas[ciudadId].datos?.sha256_catalogo
  const cercanas = useMemo(() => rutasMasCercanas(ciudad), [ciudad])
  const cuanticas = useMemo(
    () => rutasDelResultado(ciudad, geografico ? resultado : null),
    [ciudad, resultado, geografico],
  )
  const rutas = modo === 'cercano' ? cercanas : cuanticas
  const ocupacion = ocupacionTerritorial(ciudad, rutas)
  const realIBM =
    !!resultado && resultado.origen === 'ibm_hardware' && geografico
  const completa = rutas.length === ciudad.barrios.length
  const excedidos = ocupacion.some((n, j) => n > capacidades[j])
  const rutaElegida = rutas.find((r) => r.barrio === seleccionado)
  const referencia: NuevaRutaGuardada | null = rutaElegida ? {
    ciudad: ciudadId, ciudad_nombre: ciudad.nombre, version_catalogo: catalogoTerritorial.version,
    origen: ciudad.barrios[rutaElegida.barrio], destino: ciudad.refugios[rutaElegida.refugio],
    metodo: modo, distancia_m: rutaElegida.distancia_m, duracion_s: rutaElegida.duracion_s,
    geometry: { type: 'LineString', coordinates: rutaElegida.geometry.coordinates.map(([lon, lat]) => [lon, lat]) },
    fuente: rutaElegida.fuente, descargado_en: rutaElegida.descargado_en,
  } : null
  const yaGuardada = referencia && rutasGuardadas.some((r) => r.id === claveRuta(referencia))
  const claveElegida = referencia ? claveRuta(referencia) : ''
  useEffect(() => { setMensajeRuta('') }, [claveElegida, modo])
  async function guardarReferencia() {
    if (!referencia || !alGuardarRuta || guardandoRuta) return
    setGuardandoRuta(true)
    setMensajeRuta('')
    try { await alGuardarRuta(referencia); setMensajeRuta('Ruta guardada en este dispositivo.') }
    catch (fallo) { setMensajeRuta(fallo instanceof Error ? fallo.message : 'No pudimos guardar la ruta. Inténtalo de nuevo.') }
    finally { setGuardandoRuta(false) }
  }
  const lista =
    seleccionado === null
      ? rutas
      : rutas.filter((r) => r.barrio === seleccionado)

  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)')
    const cambio = () => setReducir(media.matches)
    media.addEventListener('change', cambio)
    return () => media.removeEventListener('change', cambio)
  }, [])
  useEffect(() => {
    let vigente = true
    void pedir<Salud>('salud')
      .then((d) => {
        if (vigente) setSalud(d)
      })
      .catch(() => {})
    return () => {
      vigente = false
    }
  }, [])
  useEffect(() => {
    if (!presentacion) return
    const previo =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    cerrar.current?.focus()
    const teclado = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPresentacion(false)
      if (e.key !== 'Tab') return
      const controles = [
        ...(panel.current?.querySelectorAll<HTMLElement>(
          'button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled), summary',
        ) ?? []),
      ].filter((el) => el.getClientRects().length)
      const primero = controles[0],
        ultimo = controles[controles.length - 1]
      if (e.shiftKey && document.activeElement === primero) {
        e.preventDefault()
        ultimo?.focus()
      } else if (!e.shiftKey && document.activeElement === ultimo) {
        e.preventDefault()
        primero?.focus()
      }
    }
    document.addEventListener('keydown', teclado)
    return () => {
      document.body.style.overflow = overflow
      document.removeEventListener('keydown', teclado)
      previo?.focus({ preventScroll: true })
    }
  }, [presentacion])

  function aceptar(d: ResultadoCuantico, guardada = false) {
    if (
      d.escenario.ciudad !== ciudadId ||
      d.datos?.version_catalogo !== catalogoTerritorial.version ||
      d.datos?.sha256_catalogo !== pruebas[ciudadId].datos?.sha256_catalogo
    ) {
      throw new Error(
        'Ese resultado pertenece a otro escenario. La prueba anterior de IBM está disponible al pie de esta página; no se aplica a este mapa.',
      )
    }
    setResultado(d)
    setGuardado(guardada)
    setCapacidades([d.escenario.capacidad_a, d.escenario.capacidad_b])
    setModo('cuantico')
    setEncuadre((n) => n + 1)
  }

  useEffect(() => {
    if (!activo || !trabajo) return
    let vigente = true
    const timer = window.setInterval(() => {
      void pedir<Trabajo>(`trabajos/${trabajo.id}`)
        .then((d) => {
          if (!vigente) return
          setTrabajo(d)
          setError(d.error ?? '')
          if (d.resultado) {
            try {
              aceptar(d.resultado)
            } catch (e) {
              setError((e as Error).message)
            }
          }
        })
        .catch((e: Error) => {
          if (vigente) setError(e.message)
        })
    }, 10000)
    return () => {
      vigente = false
      window.clearInterval(timer)
    }
  }, [trabajo?.id, activo, ciudadId])

  function cambiarCiudad(id: Ciudad) {
    turno.current++
    setCiudadId(id)
    setSeleccionado(null)
    setModo('cercano')
    setResultado(pruebas[id])
    setGuardado(true)
    setCapacidades(catalogoTerritorial.ciudades[id].capacidades_ensayo)
    setError('')
    setTrabajo(null)
    setConfirmado(false)
    setEncuadre((n) => n + 1)
  }
  function comparar() {
    if (!resultado || !geografico) return
    setModo('cuantico')
    setEncuadre((n) => n + 1)
  }
  async function ejecutar(ibm: boolean) {
    const t = ++turno.current
    setOcupado(true)
    setError('')
    setResultado(null)
    setGuardado(false)
    setModo('cuantico')
    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      }
      if (ibm) {
        headers['X-Cuantico-Operador'] = operador
        headers['X-Solicitud-Id'] = crypto.randomUUID()
      }
      const opciones = {
        method: 'POST',
        headers,
        body: JSON.stringify({
          capacidad_a: capacidades[0],
          capacidad_b: capacidades[1],
          ciudad: ciudadId,
        }),
      }
      if (ibm) {
        const d = await pedir<Trabajo>('trabajos', opciones)
        if (t !== turno.current) return
        setTrabajo(d)
        setIdTrabajo(d.id)
        setConfirmado(false)
      } else {
        const d = await pedir<ResultadoCuantico>('simulaciones', opciones)
        if (t !== turno.current) return
        setTrabajo(null)
        aceptar(d)
      }
    } catch (e) {
      if (t === turno.current) setError((e as Error).message)
    } finally {
      if (t === turno.current) setOcupado(false)
    }
  }
  async function recuperar() {
    setOcupado(true)
    setError('')
    try {
      if (!/^[0-9a-f-]{36}$/i.test(idTrabajo))
        throw new Error('Introduce el ID completo del laboratorio.')
      const d = await pedir<Trabajo>(`trabajos/${idTrabajo}`)
      if (d.resultado) aceptar(d.resultado)
      setTrabajo(d)
      if (d.error) setError(d.error)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setOcupado(false)
    }
  }

  return (
    <section className={`qt-laboratorio${integrado ? ' qt-integrado' : ''}`} aria-labelledby="territorio-titulo">
      <header className="qt-intro">
        <div>
          {!integrado && <a href="#rutas" className="qt-volver">
            ← Rutas de emergencia
          </a>}
          <p className="qt-kicker">
            ENSAYO TERRITORIAL
          </p>
          {integrado ? <h2 id="territorio-titulo">Un mapa para comparar destinos</h2> : <h1 id="territorio-titulo">Laboratorio cuántico</h1>}
          <p>Compara recorridos de ejemplo y un reparto experimental por plazas supuestas.</p>
          <p className="qt-aviso-intro">{AVISO_RUTA_GUARDADA}</p>
        </div>
        <button className="qt-proyectar" onClick={() => setPresentacion(true)}>
          Ver en grande <span>↗</span>
        </button>
      </header>

      <div
        ref={panel}
        className={`qt-explorador ${presentacion ? 'qt-presentacion' : ''}`}
        role={presentacion ? 'dialog' : undefined}
        aria-modal={presentacion || undefined}
        aria-label={
          presentacion
            ? 'Demostración territorial de computación cuántica'
            : undefined
        }
      >
        <div className="qt-barra-superior">
          <div className="qt-marca">
            <span>✧</span>
            <div>
              VYLO <b>LABORATORIO CUÁNTICO</b>
            </div>
          </div>
          <span className="qt-origen">
            <i />{' '}
            {modo === 'cuantico'
              ? activo
                ? 'IBM · esperando hardware'
                : ocupado
                  ? 'Qiskit · calculando'
                  : !resultado
                    ? 'Escenario sin resultado'
                    : realIBM
                      ? 'Resultado de hardware IBM'
                      : guardado
                        ? 'Qiskit · simulación guardada'
                        : 'Qiskit · simulación local'
              : 'Geografía real · recorrido peatonal'}
          </span>
          {presentacion ? (
            <button
              ref={cerrar}
              className="qt-cerrar"
              aria-label="Salir del modo presentación"
              onClick={() => setPresentacion(false)}
            >
              Cerrar ×
            </button>
          ) : (
            <button
              className="qt-cerrar"
              aria-label="Ampliar mapa"
              onClick={() => setPresentacion(true)}
            >
              ↗
            </button>
          )}
        </div>
        <nav className="qt-ciudades" aria-label="Ciudades del laboratorio">
          {listaCiudades.map(([id, c]) => (
            <button
              key={id}
              aria-pressed={id === ciudadId}
              disabled={bloqueado}
              onClick={() => cambiarCiudad(id)}
            >
              {c.nombre}
            </button>
          ))}
        </nav>

        <div
          className="qt-escenario"
          data-testid="territorio-escenario"
          data-ciudad={ciudadId}
          data-modo={modo}
        >
          <div className="qt-lienzo">
            <Suspense
              fallback={
                <div className="qt-cargando-mapa" role="status">
                  Abriendo la vista satelital…
                </div>
              }
            >
              {conectado && visible ? <MapaReal
                ciudad={ciudad}
                rutas={rutas}
                seleccionado={seleccionado}
                satelite={satelite}
                movimiento={!reducir && animacion}
                encuadre={encuadre}
                alElegirBarrio={setSeleccionado}
              /> : <div className="qt-cargando-mapa" role="status">El mapa 3D necesita conexión. Puedes elegir un barrio en la lista y guardar su recorrido de referencia.</div>}
            </Suspense>
            <div className="qt-localidad">
              <span>ECUADOR / {ciudad.provincia}</span>
              <strong>{ciudad.nombre}</strong>
              <small>
                {seleccionado === null
                  ? 'Vista de los recorridos'
                  : ciudad.barrios[seleccionado].nombre}
              </small>
            </div>
            <div className="qt-capas" aria-label="Base del mapa">
              <button aria-pressed={satelite} onClick={() => setSatelite(true)}>
                Satélite
              </button>
              <button
                aria-pressed={!satelite}
                onClick={() => setSatelite(false)}
              >
                Calles
              </button>
            </div>
            <div className="qt-mapa-acciones">
              <button
                onClick={() => {
                  setSeleccionado(null)
                  setEncuadre((n) => n + 1)
                }}
              >
                ⌖ Ver ciudad
              </button>
              <button
                aria-pressed={animacion}
                onClick={() => setAnimacion((a) => !a)}
              >
                {animacion ? 'Ⅱ Pausar recorridos' : '▶ Animar recorridos'}
              </button>
            </div>
          </div>

          <aside
            className="qt-panel"
            aria-label="Comparación de barrios y destinos"
          >
            <div className="qt-panel-titulo">
              <span className="qt-kicker">DEL BARRIO AL LUGAR DE ACOGIDA</span>
              <h2>
                {modo === 'cercano'
                  ? '¿Cuál queda más cerca?'
                  : '¿Cómo repartimos las plazas?'}
              </h2>
              <p>
                {modo === 'cercano'
                  ? 'Comparamos las distancias por calles entre los dos sitios del catálogo.'
                  : 'El experimento busca un reparto que respete las plazas supuestas y reduzca el recorrido total.'}
              </p>
            </div>
            {ciudadId === 'san-vicente' && (
              <p className="qt-panel-aviso">
                Mercado: lugar cartografiado; su correspondencia con el albergue
                municipal está por confirmar.
              </p>
            )}
            <div className="qt-modos" aria-label="Comparación de métodos">
              <button
                aria-pressed={modo === 'cercano'}
                onClick={() => {
                  setModo('cercano')
                  setEncuadre((n) => n + 1)
                }}
              >
                Más cercano
              </button>
              <button
                aria-pressed={modo === 'cuantico'}
                disabled={!resultado || !geografico}
                onClick={comparar}
              >
                Reparto cuántico
              </button>
            </div>
            <div className="qt-barrios">
              {ciudad.barrios.map((b, i) => {
                const r = rutas.find((r) => r.barrio === i)
                const otra = ciudad.rutas.find(
                  (x) => x.barrio === i && x.refugio !== r?.refugio,
                )
                return (
                  <button
                    key={b.nombre}
                    className={`qt-barrio ${seleccionado === i ? 'qt-barrio-activo' : ''}`}
                    aria-pressed={seleccionado === i}
                    onClick={() => setSeleccionado(i)}
                    style={
                      {
                        '--qt-color': coloresTerritorio[i],
                      } as React.CSSProperties
                    }
                  >
                    <span className="qt-numero-barrio">
                      {String(i + 1).padStart(2, '0')}
                    </span>
                    <span>
                      <strong>{b.nombre}</strong>
                      <small>
                        {r
                          ? ciudad.refugios[r.refugio].nombre
                          : 'Sin reparto válido en este ensayo'}
                      </small>
                      {r && (
                        <span className="qt-distancia">
                          {distanciaLegible(r.distancia_m)}{' '}
                          <i>por la red peatonal</i>
                        </span>
                      )}
                      {otra && (
                        <span className="qt-alternativa">
                          Otro sitio: {distanciaLegible(otra.distancia_m)}
                        </span>
                      )}
                    </span>
                    <b aria-hidden="true">↗</b>
                  </button>
                )
              })}
            </div>
            <div className="qt-guardar-referencia">
              <span className="qt-kicker">TU RECORRIDO, A MANO</span>
              <p>{referencia ? <><strong>{referencia.origen.nombre}</strong> → {referencia.destino.nombre}</> : 'Selecciona un barrio en la lista o en el mapa para guardar su recorrido.'}</p>
              <button className="qt-guardar-ruta" disabled={!referencia || !alGuardarRuta || guardandoRuta || !!yaGuardada} onClick={() => void guardarReferencia()}>
                <Icono nombre={yaGuardada ? 'check' : 'guardado'} size={18} />
                {guardandoRuta ? 'Guardando…' : yaGuardada ? 'Ruta ya guardada' : 'Guardar ruta de referencia'}
              </button>
              <div role="status" className="qt-guardar-estado">{mensajeRuta}</div>
              <a href="#guardados">Ver rutas en Guardados →</a>
              <small>Solo en este dispositivo. El trazado guardado puede quedar desactualizado.</small>
            </div>
            <div className="qt-ocupacion" aria-label="Plazas del ensayo">
              <span>PLAZAS SUPUESTAS · NO ES DISPONIBILIDAD REAL</span>
              {ciudad.refugios.map((r, j) => (
                <div
                  key={r.nombre}
                  className={ocupacion[j] > capacidades[j] ? 'qt-saturado' : ''}
                >
                  <div>
                    <strong>{r.nombre}</strong>
                    <b>
                      {ocupacion[j]} / {capacidades[j]}
                    </b>
                  </div>
                  <div className="qt-barra">
                    <i
                      style={{
                        width: `${Math.min(100, (ocupacion[j] / Math.max(1, capacidades[j])) * 100)}%`,
                      }}
                    />
                  </div>
                  <small>
                    {ocupacion[j] > capacidades[j]
                      ? 'Supera las plazas del ensayo'
                      : 'Dentro de las plazas del ensayo'}
                  </small>
                </div>
              ))}
            </div>
            <div
              className={`qt-conclusion-mapa ${excedidos ? 'qt-necesita-reparto' : ''}`}
              role="status"
            >
              <span>
                {modo === 'cuantico' && !completa
                  ? '?'
                  : excedidos
                    ? '↗'
                    : '✓'}
              </span>
              <p>
                {modo === 'cuantico' && !completa
                  ? 'No hay una propuesta válida. Ajusta las plazas y vuelve a comparar.'
                  : excedidos
                    ? 'El sitio más cercano puede llenarse. Compara el reparto cuántico.'
                    : modo === 'cuantico'
                      ? 'Los tres grupos caben en las plazas del ensayo.'
                      : 'Las distancias se calculan sobre calles; no en línea recta.'}
              </p>
            </div>
          </aside>
        </div>
        <footer className="qt-pie-mapa">
          <span>
            ● Barrio o sector <b>⌂</b> Sitio catalogado <i>—</i> Calle calculada{' '}
            <i>┄</i> Acceso aproximado
          </span>
          <p>
            Recorridos de referencia, sin verificación de riesgos o cierres
            actuales. Confirma el destino con las autoridades.
            <br />
            Rutas © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> · <a href="https://www.openstreetmap.org/fixthemap" target="_blank" rel="noreferrer">Corregir mapa</a>
          </p>
        </footer>
      </div>

      {error && (
        <p className="qt-error" role="alert">
          {error}
        </p>
      )}
      {trabajo && (
        <p className="qt-estado-trabajo" role="status">
          IBM: {trabajo.estado} · ID del laboratorio: <code>{trabajo.id}</code>
          {trabajo.error && ` · ${trabajo.error}`}
        </p>
      )}
      <div className="qt-relato">
        <div>
          <span>01 / MIRAR EL TERRITORIO</span>
          <h3>Reconoce tu barrio.</h3>
          <p>
            Elige una ciudad y pulsa un sector para acercarte a su recorrido. En
            Esmeraldas también se muestran límites barriales de la SNGR.
          </p>
        </div>
        <div>
          <span>02 / COMPARAR DESTINOS</span>
          <h3>Cerca no siempre alcanza.</h3>
          <p>
            Primero ves el sitio más cercano. Después compara cómo cambia el
            reparto al limitar las plazas del ensayo.
          </p>
        </div>
        <div>
          <span>03 / VER EL EXPERIMENTO</span>
          <h3>La propuesta sobre el mapa.</h3>
          <p>
            Qiskit usa las distancias de estas calles. La simulación guardada
            puede repetirse sin gastar cupo de IBM.
          </p>
        </div>
      </div>

      <details className="qt-detalles">
        <summary>
          Los lugares y sus fuentes <span>Catálogos, coordenadas y fecha</span>
        </summary>
        <div className="qt-fuentes">
          <p>
            {catalogoTerritorial.aviso} El punto de salida representa un sector;
            no una vivienda ni toda su población. Fuera de Esmeraldas no
            dibujamos límites barriales sin datos.
          </p>
          {ciudad.nota && <p className="qt-nota-fuente">{ciudad.nota}</p>}
          <div>
            {ciudad.refugios.map((r) => (
              <article key={r.nombre}>
                <h3>{r.nombre}</h3>
                <p>{r.estado_fuente}</p>
                <small>Fecha de la fuente: {r.fecha_fuente}</small>
                <p>
                  <a href={r.fuente} target="_blank" rel="noreferrer">
                    Consultar registro ↗
                  </a>
                  {r.coordenadas_fuente && (
                    <>
                      {' '}
                      ·{' '}
                      <a
                        href={r.coordenadas_fuente}
                        target="_blank"
                        rel="noreferrer"
                      >
                        Origen de las coordenadas ↗
                      </a>
                    </>
                  )}
                </p>
              </article>
            ))}
          </div>
          <p>
            Recorridos: {catalogoTerritorial.atribucion_rutas}.{' '}
            <a
              href="https://routing.openstreetmap.de/about.html"
              target="_blank"
              rel="noreferrer"
            >
              Fuente y condiciones
            </a>{' '}
            ·{' '}
            <a
              href="https://www.openstreetmap.org/fixthemap"
              target="_blank"
              rel="noreferrer"
            >
              Corregir el mapa
            </a>
            . Imágenes satelitales de Esri World Imagery, con sus créditos en el
            mapa; no son imágenes en vivo.
          </p>
          <ul>
            {ciudad.barrios.map((b) => (
              <li key={b.nombre}>
                <a href={b.fuente} target="_blank" rel="noreferrer">
                  {b.nombre} · fuente geográfica
                </a>
              </li>
            ))}
          </ul>
          <p>
            Las líneas discontinuas son accesos aproximados entre el punto de
            referencia y la calle: hasta 300 m al salir de un sector y hasta 150
            m al llegar. No se han verificado a pie.
          </p>
        </div>
      </details>

      <details className="qt-detalles">
        <summary>
          Controles para el presentador{' '}
          <span>Simulación local o nueva ejecución en IBM</span>
        </summary>
        <div className="qt-controles">
          <article>
            <h3>Probar estas calles con otras plazas</h3>
            <p>
              Los 100 participantes y las plazas son supuestos. No representan
              aforo ni ocupación de los alojamientos reales.
            </p>
            {ciudad.refugios.map((r, j) => (
              <label key={r.nombre}>
                Plazas supuestas · {r.nombre}
                <input
                  type="number"
                  min="0"
                  max="300"
                  step="1"
                  disabled={bloqueado}
                  aria-label={`Capacidad del sitio ${j + 1}`}
                  value={capacidades[j]}
                  onChange={(e) => {
                    const n = Number(e.target.value)
                    setCapacidades((a) => a.map((v, k) => (k === j ? n : v)))
                    setResultado(null)
                    setTrabajo(null)
                  }}
                />
              </label>
            ))}
            <button
              className="qt-principal"
              disabled={
                bloqueado ||
                capacidades.some(
                  (n) => !Number.isInteger(n) || n < 0 || n > 300,
                )
              }
              onClick={() => void ejecutar(false)}
            >
              {ocupado ? 'Calculando…' : 'Comparar en simulador'}
            </button>
            <button
              className="qt-secundario"
              disabled={bloqueado}
              onClick={() => {
                setError('')
                aceptar(pruebas[ciudadId], true)
              }}
            >
              Restaurar prueba geográfica guardada
            </button>
          </article>
          <article>
            <h3>Ejecutar este escenario en hardware IBM</h3>
            <p>
              Un circuito de tres qubits y 1.024 mediciones. Requiere cupo
              gratuito Open Plan; la cola puede demorar.
            </p>
            <p>
              {salud?.ibm_configurado
                ? 'IBM configurado en el servidor.'
                : 'Servicio sin conexión. El mapa y las pruebas guardadas siguen disponibles.'}
            </p>
            <label>
              Clave local del operador
              <input
                type="password"
                autoComplete="off"
                value={operador}
                onChange={(e) => setOperador(e.target.value)}
              />
            </label>
            <label className="qt-confirmar">
              <input
                type="checkbox"
                checked={confirmado}
                onChange={(e) => setConfirmado(e.target.checked)}
              />
              Autorizo consumir cupo Open Plan para el escenario de{' '}
              {ciudad.nombre}.
            </label>
            <button
              className="qt-principal"
              disabled={
                bloqueado ||
                !salud?.ibm_configurado ||
                !salud?.envio_habilitado ||
                !confirmado ||
                !operador ||
                capacidades.some(
                  (n) => !Number.isInteger(n) || n < 0 || n > 300,
                )
              }
              onClick={() => void ejecutar(true)}
            >
              Enviar un circuito a IBM
            </button>
            <label>
              ID de un trabajo geográfico
              <input
                value={idTrabajo}
                onChange={(e) => setIdTrabajo(e.target.value)}
              />
            </label>
            <button
              className="qt-secundario"
              disabled={bloqueado}
              onClick={() => void recuperar()}
            >
              Recuperar trabajo
            </button>
          </article>
        </div>
      </details>

      <details className="qt-detalles">
        <summary>
          Comprobante del cálculo <span>Procedencia y comparación clásica</span>
        </summary>
        <div className="qt-comprobante">
          <h3>
            {realIBM
              ? 'Hardware IBM · escenario geográfico'
              : guardado
                ? 'Simulación Qiskit guardada · escenario geográfico'
                : 'Simulación Qiskit local'}
          </h3>
          <p>
            Estos resultados corresponden exclusivamente a las distancias del
            catálogo de {ciudad.nombre}. La prueba anterior de hardware IBM usó
            otras distancias y se conserva por separado.
          </p>
          {geografico && resultado ? (
            <>
              <p>
                {resultado.backend}
                {resultado.job_id && ` · job ${resultado.job_id}`}.{' '}
                {resultado.mediciones} mediciones.
              </p>
              <p>
                {resultado.cuantica
                  ? resultado.brecha_porcentaje === 0
                    ? 'La mejor muestra válida coincidió con el mejor reparto clásico.'
                    : 'La mejor muestra válida se compara con el óptimo clásico en la evidencia.'
                  : 'No se obtuvo una muestra válida.'}{' '}
                No se ha demostrado ventaja cuántica.
              </p>
              <details>
                <summary>Ver datos del experimento</summary>
                <pre>{JSON.stringify(resultado, null, 2)}</pre>
              </details>
            </>
          ) : (
            <p>
              Este escenario todavía no tiene resultado. No se conserva una
              propuesta anterior como válida.
            </p>
          )}
          <p>
            El método más cercano es un cálculo clásico de distancias. QAOA
            explora el reparto con capacidades; el posprocesamiento clásico
            selecciona la mejor muestra factible.
          </p>
        </div>
      </details>
      <details
        className="qt-detalles"
        onToggle={(e) => setAnterior(e.currentTarget.open)}
      >
        <summary>
          Prueba anterior en hardware IBM{' '}
          <span>Ejemplo sintético original; no se aplica a estos mapas</span>
        </summary>
        {anterior && (
          <Suspense fallback={<p>Cargando el comprobante anterior…</p>}>
            <PruebaAnterior />
          </Suspense>
        )}
      </details>
      <div className="qt-lista-accesible">
        <h2>Recorridos visibles</h2>
        <ul>
          {lista.map((r) => (
            <li key={r.barrio}>
              {ciudad.barrios[r.barrio].nombre} →{' '}
              {ciudad.refugios[r.refugio].nombre}:{' '}
              {distanciaLegible(r.distancia_m)}, recorrido peatonal de
              referencia.
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}
