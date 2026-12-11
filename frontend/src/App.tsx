import {
  Component,
  lazy,
  Suspense,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from 'react'
import { Acceso } from './components/Acceso'
import { Icono } from './components/Icono'
import { Reporte } from './components/Reporte'
import { Suscripcion } from './components/Suscripcion'
import { usePwa } from './hooks/usePwa'
import { useRiesgo } from './hooks/useRiesgo'
import { useRutasGuardadas } from './hooks/useRutasGuardadas'
import { RutaGuardada } from './components/RutaGuardada'
import {
  cerrarSesion,
  centrosCiudades,
  type Ciudad,
  ciudadMasCercana,
  leerSesion,
  tiposRiesgo,
  type Sesion,
} from './lib/api'
import { Pronostico } from './components/Pronostico'
import { OrientacionEvacuacion } from './components/OrientacionEvacuacion'
import { obtenerUbicacion } from './lib/ubicacion'
import { extraerPuntos } from './lib/cache'
import { ciudades, formatearFecha } from './lib/riesgo'

// Cesium pesa varios MB: se descarga solo al abrir el mapa y queda fuera del precache offline.
const Mapa3D = lazy(() => import('./components/Mapa3D'))
const RutasEmergencia = lazy(() => import('./components/RutasEmergencia'))
const LaboratorioTerritorial = lazy(() => import('./components/LaboratorioTerritorial'))

class LimiteMapa extends Component<{ children: ReactNode }, { fallo: boolean }> {
  state = { fallo: false }
  static getDerivedStateFromError() {
    return { fallo: true }
  }
  render() {
    return this.state.fallo ? (
      <p className="error-formulario" role="alert">
        No pudimos abrir el mapa 3D en este dispositivo (necesita conexión y WebGL). La
        consulta por ubicación sigue disponible.
      </p>
    ) : (
      this.props.children
    )
  }
}

const vistas: Record<string, string> = {
  '#laboratorio': 'Laboratorio cuántico',
  '#rutas': 'Rutas de emergencia',
  '#inicio': 'Mi entorno',
  '#mapa': 'Mapa 3D',
  '#reportar': 'Reportar un peligro',
  '#guardados': 'Guardados',
  '#ayuda': 'Cómo funciona',
  '#alertas': 'Alertas por Telegram',
}
const leerVista = () => window.location.hash in vistas ? window.location.hash : '#inicio'

const niveles = {
  verde: 'Sin riesgo detectado',
  amarillo: 'Riesgo bajo',
  naranja: 'Riesgo alto probable',
  rojo: 'Peligro inminente',
} as const

export function App() {
  const pwa = usePwa()
  const riesgo = useRiesgo()
  const rutasGuardadas = useRutasGuardadas()
  const instalarDialogo = useRef<HTMLDialogElement>(null)
  const borrarDialogo = useRef<HTMLDialogElement>(null)
  const alertasDialogo = useRef<HTMLDialogElement>(null)
  const [alertas, setAlertas] = useState(false)
  const [puntoReporte, setPuntoReporte] = useState<{lat:number;lon:number} | null>(null)
  const [mapa, setMapa] = useState(false)
  const [sesion, setSesion] = useState<Sesion | null>(() => leerSesion())
  const [lat, setLat] = useState('')
  const [lon, setLon] = useState('')
  const [manual, setManual] = useState(false)
  const [localizando, setLocalizando] = useState(false)
  const [errorUbicacion, setErrorUbicacion] = useState('')
  const [seccion, setSeccion] = useState(leerVista)
  const datos = riesgo.vista?.consulta.respuesta
  const guardada = riesgo.vista?.origen === 'guardado'
  const puntos = extraerPuntos(riesgo.consultas)
  const ocupada = riesgo.cargando || localizando

  useEffect(() => {
    const actualizar = () => setSeccion(leerVista())
    window.addEventListener('hashchange', actualizar)
    return () => window.removeEventListener('hashchange', actualizar)
  }, [])

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' })
    document.getElementById('contenido')?.focus({ preventScroll: true })
    document.title = `${vistas[seccion]} · Vylo`
  }, [seccion])

  useEffect(() => {
    if (seccion === '#mapa' && pwa.conectado) setMapa(true)
  }, [seccion, pwa.conectado])

  function salir() {
    cerrarSesion()
    setSesion(null)
  }

  function abrirAlertas() {
    setAlertas(true)
    alertasDialogo.current?.showModal()
  }

  async function instalar() {
    if (!(await pwa.instalar())) instalarDialogo.current?.showModal()
  }

  function consultar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault()
    setErrorUbicacion('')
    void riesgo.consultar({ lat: Number(lat), lon: Number(lon) })
  }

  async function localizar() {
    setErrorUbicacion('')
    setLocalizando(true)
    try {
      const coords = await obtenerUbicacion()
      const punto = { lat: coords.latitude, lon: coords.longitude }
      setLat(String(punto.lat))
      setLon(String(punto.lon))
      await riesgo.consultar(punto)
    } catch (fallo) {
      setManual(true)
      setErrorUbicacion(fallo instanceof Error ? fallo.message : 'No se pudo obtener la ubicación.')
    } finally {
      setLocalizando(false)
    }
  }

  function elegirCentro(ciudad: Ciudad) {
    const punto = centrosCiudades[ciudad]
    setLat(String(punto.lat))
    setLon(String(punto.lon))
    setManual(true)
    setErrorUbicacion('')
    void riesgo.consultar(punto, false)
  }

  const navegacion = (
    <>
      <a
        href="#inicio"
        aria-current={seccion === '#inicio' ? 'location' : undefined}
      >
        <Icono nombre="inicio" />
        <span>Mi entorno</span>
      </a>
      <a
        href="#mapa"
        aria-current={seccion === '#mapa' ? 'location' : undefined}
      >
        <Icono nombre="mapa" />
        <span>Mapa 3D</span>
      </a>
      <a href="#rutas" aria-current={seccion === '#rutas' || seccion === '#laboratorio' ? 'location' : undefined}>
        <Icono nombre="ruta" /><span>Rutas de emergencia</span>
      </a>
      <a
        href="#reportar"
        aria-current={seccion === '#reportar' ? 'location' : undefined}
      >
        <Icono nombre="camara" />
        <span>Reportar</span>
      </a>
      <a href="#alertas" aria-current={seccion === '#alertas' ? 'location' : undefined}>
        <Icono nombre="campana" />
        <span>Alertas</span>
      </a>
      <a
        href="#guardados"
        aria-current={seccion === '#guardados' ? 'location' : undefined}
      >
        <Icono nombre="guardado" />
        <span>Guardados</span>
      </a>
      <a
        href="#ayuda"
        aria-current={seccion === '#ayuda' ? 'location' : undefined}
      >
        <Icono nombre="ayuda" />
        <span>Cómo funciona</span>
      </a>
    </>
  )

  return (
    <>
      <a className="saltar" href="#contenido">
        Saltar al contenido
      </a>
      <aside className="barra-lateral">
        <a
          className="marca"
          href="#inicio"
          aria-label="Vylo, inicio"
        >
          <img src="/logo-alertabarrio.webp" alt="" width="40" height="40" />
          <span>
            Vylo<small>ECUADOR</small>
          </span>
        </a>
        <div className="separador" />
        <p className="etiqueta menu-etiqueta">TU ESPACIO</p>
        <nav aria-label="Navegación principal">{navegacion}</nav>
        <div className="lateral-pie">
          <img className="detalle-logo" src="/logo-alertabarrio.webp" alt="" width="48" height="48" />
          <p>
            Cuidarnos
            <br />
            <strong>empieza cerca.</strong>
          </p>
          <span className="version">Vylo</span>
        </div>
      </aside>

      <div className="contenedor">
        <header className="cabecera">
          <a className="marca marca-movil" href="#inicio">
            <img src="/logo-alertabarrio.webp" alt="" width="35" height="35" />
            <span>
              Vylo<small>ECUADOR</small>
            </span>
          </a>
          <div className="cabecera-ruta">
            <span>Vylo</span>
            <span className="subtle">/</span>
            <span className="subtle">{vistas[seccion]}</span>
          </div>
          <div className="flex items-center gap-3">
            <span
              className={`estado-red ${pwa.conectado ? '' : 'offline'}`}
              role="status"
            >
              <i />
              {pwa.conectado ? 'Red disponible' : 'Sin conexión'}
            </span>
            {pwa.instalada ? (
              <span className="instalada">
                <Icono nombre="check" size={16} />
                App instalada
              </span>
            ) : (
              <button
                className="boton boton-instalar"
                aria-label="Instalar app"
                onClick={() => void instalar()}
              >
                <Icono nombre="instalar" size={18} />
                <span>Instalar app</span>
              </button>
            )}
          </div>
        </header>

        <main id="contenido" className={`contenido ${seccion === '#mapa' ? 'contenido-mapa' : ''}`} tabIndex={-1}>
          {pwa.actualizacion && (
            <div className="aviso aviso-actualizacion" role="status">
              <span>Hay una nueva versión de Vylo.</span>
              <div className="flex gap-3">
                <button
                  className="enlace"
                  onClick={() => void pwa.actualizar()}
                >
                  Actualizar
                </button>
                <button className="enlace" onClick={pwa.posponer}>
                  Más tarde
                </button>
              </div>
            </div>
          )}
          {!pwa.conectado && (
            <div className="aviso aviso-offline" role="status">
              <Icono nombre="sinwifi" />
              <span>
                Estás sin conexión. Puedes revisar la información que ya
                guardaste en este dispositivo.
              </span>
            </div>
          )}

          <section hidden={seccion !== '#inicio'} className="bienvenida" aria-labelledby="titulo">
            <div className="bienvenida-texto">
              <p className="etiqueta">PREVENCIÓN QUE EMPIEZA EN TU BARRIO</p>
              <h1 id="titulo">
                Información para
                <br />
                <em>cuidarnos mejor.</em>
              </h1>
              <p className="introduccion">
                Conoce la información de riesgo de tu entorno.
                <br className="solo-desktop" /> Guarda lo importante y llévalo
                contigo, incluso sin internet.
              </p>
            </div>
            <div className="ilustracion" aria-hidden="true">
              <picture>
                <source
                  media="(max-width: 768px)"
                  srcSet="/ilustracion-barrio-mobile.webp"
                  type="image/webp"
                />
                <img
                  src="/ilustracion-barrio.webp"
                  alt=""
                  width="1400"
                  height="933"
                  loading="eager"
                  fetchPriority="high"
                />
              </picture>
              <span className="ilustracion-nota">
                <span className="punto-pequeno" />
                Un territorio. Una comunidad.
              </span>
            </div>
          </section>

          <div hidden={seccion !== '#inicio'} className="paneles">
            <section
              className={`tarjeta consulta ${datos ? `riesgo-${datos.nivel}` : ''}`}
              aria-labelledby="consulta-titulo"
              data-testid="consulta"
            >
              <div className="tarjeta-cabecera">
                <div>
                  <p className="etiqueta">TU INFORMACIÓN DE RIESGO</p>
                  <h2 id="consulta-titulo">Mi última consulta</h2>
                </div>
                <span className="icono-cuadro">
                  <Icono nombre="ubicacion" />
                </span>
              </div>
              {riesgo.cargando ? (
                <div className="consulta-vacia" role="status">
                  <span className="localizador cargando">
                    <Icono nombre="ubicacion" size={30} />
                  </span>
                  <h3>Consultando el punto seleccionado…</h3>
                  <p>
                    Estamos buscando la información disponible para ese punto.
                  </p>
                </div>
              ) : datos && riesgo.vista ? (
                <div className="consulta-resultado" aria-live="polite">
                  <div className="nivel">
                    <span className="luz-nivel" />
                    <span>
                      {niveles[datos.nivel]}
                      {datos.tipo_riesgo && ` · ${tiposRiesgo[datos.tipo_riesgo]}`}
                    </span>
                  </div>
                  <h3>{datos.zona?.nombre ?? 'Punto consultado'}</h3>
                  <p className="mensaje-riesgo">{datos.mensaje}</p>
                  {guardada && (
                    <div className="aviso aviso-guardado">
                      <Icono nombre="reloj" size={19} />
                      <span>
                        <strong>Consulta guardada.</strong> No representa el
                        estado actual. Conéctate y actualiza la información.
                      </span>
                    </div>
                  )}
                  <dl className="datos-consulta">
                    <div>
                      <dt>Coordenadas consultadas</dt>
                      <dd>
                        {riesgo.vista.consulta.consulta.lat.toFixed(6)},{' '}
                        {riesgo.vista.consulta.consulta.lon.toFixed(6)}
                      </dd>
                    </div>
                    <div>
                      <dt>Información actualizada</dt>
                      <dd>{formatearFecha(datos.actualizado_en)}</dd>
                    </div>
                  </dl>
                  <div className="punto-consulta">
                    <Icono nombre="escudo" />
                    <div>
                      <strong>
                        {datos.punto_seguro?.nombre ??
                          'Sin punto seguro registrado para esta consulta'}
                      </strong>
                      <p>
                        {datos.punto_seguro
                          ? `A ${datos.punto_seguro.distancia_m.toLocaleString('es-EC')} m del punto consultado${guardada ? ', según los datos guardados' : ''}.`
                          : 'La respuesta no incluye un punto seguro cercano.'}
                      </p>
                    </div>
                  </div>
                  <button
                    className="boton boton-secundario boton-alertas"
                    onClick={abrirAlertas}
                    disabled={!pwa.conectado}
                  >
                    <Icono nombre="campana" size={18} />
                    Recibir alertas de esta zona
                  </button>
                  <OrientacionEvacuacion consulta={riesgo.vista.consulta} />
                </div>
              ) : (
                <div className="consulta-vacia">
                  <span className="localizador">
                    <Icono nombre="ubicacion" size={30} />
                  </span>
                  <h3>Primero, ubica tu zona.</h3>
                  <p>
                    Consulta un punto para conocer su nivel de riesgo y guardar
                    la información disponible.
                  </p>
                  <span className="estado-sin-datos">
                    Sin consulta disponible
                  </span>
                </div>
              )}

              {(riesgo.error || errorUbicacion) && (
                <p className="error-mensaje" role="alert">
                  {errorUbicacion || riesgo.error}
                </p>
              )}
              {!riesgo.almacenamiento && (
                <p className="error-mensaje" role="status">
                  No se pueden guardar consultas en este navegador. La
                  información recibida solo estará disponible durante esta
                  sesión.
                </p>
              )}
              <div className="consulta-acciones">
                <button
                  className="boton boton-principal"
                  onClick={() => void localizar()}
                  disabled={ocupada}
                >
                  <Icono nombre="ubicacion" size={19} />
                  {localizando ? 'Obteniendo ubicación…' : 'Usar mi ubicación'}
                  <Icono nombre="flecha" size={18} />
                </button>
                <p className="nota-privacidad">
                  Tu ubicación se solicita únicamente cuando tú lo decides.
                </p>
                <div className="consulta-ciudad">
                  <label htmlFor="ciudad-consulta">O elige una ciudad</label>
                  <select id="ciudad-consulta" defaultValue="" disabled={ocupada}
                    onChange={(e) => { if (e.target.value) elegirCentro(e.target.value as Ciudad) }}>
                    <option value="" disabled>Selecciona una ciudad</option>
                    {(Object.keys(ciudades) as Ciudad[]).map((ciudad) => (
                      <option key={ciudad} value={ciudad}>{ciudades[ciudad]}</option>
                    ))}
                  </select>
                  <small>Consulta del centro urbano. Para conocer tu calle, ajusta las coordenadas al punto exacto.</small>
                </div>
                <button
                  className="enlace enlace-manual"
                  aria-expanded={manual}
                  aria-controls="coordenadas"
                  onClick={() => setManual(!manual)}
                >
                  {manual ? 'Ocultar coordenadas' : 'Introducir coordenadas'}
                </button>
                {manual && (
                  <form
                    id="coordenadas"
                    className="formulario"
                    onSubmit={consultar}
                  >
                    <div className="grid grid-cols-2 gap-3">
                      <label>
                        Latitud
                        <input
                          name="lat"
                          type="number"
                          inputMode="decimal"
                          step="any"
                          min="-5.2"
                          max="1.5"
                          placeholder="-2.170998"
                          value={lat}
                          onChange={(e) => setLat(e.target.value)}
                          required
                        />
                      </label>
                      <label>
                        Longitud
                        <input
                          name="lon"
                          type="number"
                          inputMode="decimal"
                          step="any"
                          min="-81.2"
                          max="-75"
                          placeholder="-79.922359"
                          value={lon}
                          onChange={(e) => setLon(e.target.value)}
                          required
                        />
                      </label>
                    </div>
                    <button
                      className="boton boton-secundario"
                      type="submit"
                      disabled={ocupada}
                    >
                      {riesgo.cargando
                        ? 'Consultando…'
                        : 'Consultar coordenadas'}
                      <Icono nombre="flecha" size={17} />
                    </button>
                  </form>
                )}
              </div>
            </section>

            <aside
              className="columna-derecha"
              aria-label="Acceso sin conexión y cobertura"
            >
              <section className="tarjeta kit">
                <span className="icono-cuadro">
                  <Icono nombre="guardado" />
                </span>
                <p className="etiqueta">LO IMPORTANTE, CONTIGO</p>
                <h2>
                  Tu espacio
                  <br />
                  sin conexión.
                </h2>
                <p>
                  Las consultas y los puntos seguros que recibas se guardan en
                  este dispositivo para volver a verlos cuando los necesites.
                </p>
                <div className="kit-estado">
                  <Icono
                    nombre={pwa.listaOffline ? 'check' : 'reloj'}
                    size={17}
                  />
                  <span>
                    {pwa.listaOffline
                      ? 'App lista sin conexión'
                      : pwa.errorOffline
                        ? 'Acceso offline no disponible aquí'
                        : 'Preparando acceso sin conexión'}
                  </span>
                </div>
                <a className="enlace" href="#guardados">
                  Ver información guardada
                  <Icono nombre="flecha" size={17} />
                </a>
              </section>
              <section className="tarjeta cobertura">
                <p className="etiqueta">NUESTRO TERRITORIO</p>
                <h2>Unidos por la prevención.</h2>
                <p>Información para cinco ciudades del Ecuador.</p>
                <div className="ciudades">
                  {Object.values(ciudades).map((ciudad) => (
                    <span key={ciudad}>
                      <i />
                      {ciudad}
                    </span>
                  ))}
                </div>
              </section>
            </aside>
          </div>

          <section hidden={seccion !== '#mapa'} id="mapa" className="seccion-mapa" aria-labelledby="mapa-titulo">
            <div className="seccion-titulo">
              <div>
                <p className="etiqueta">GEMELO DIGITAL</p>
                <h1 id="mapa-titulo" className="titulo-vista">Explora tu territorio.</h1>
                <p className="descripcion-vista">Recorre las ciudades, consulta las capas de riesgo y explora escenarios de lluvia y marea.</p>
              </div>
            </div>
            <div className="tarjeta tarjeta-mapa">
              {mapa && seccion === '#mapa' && pwa.conectado ? (
                <LimiteMapa>
                  <Suspense fallback={<p className="mapa-nota">Cargando el mapa 3D…</p>}>
                    <Mapa3D
                      sesion={sesion}
                      consulta={riesgo.vista?.consulta}
                      onReportar={(punto) => { setPuntoReporte(punto); window.location.hash = '#reportar' }}
                      ciudadInicial={
                        datos?.zona?.ciudad ?? sesion?.usuario.ciudad ?? 'guayaquil'
                      }
                    />
                  </Suspense>
                </LimiteMapa>
              ) : (
                <div className="mapa-inicio">
                  <p>
                    Recorre las cinco ciudades en 3D y enciende las capas de inundación,
                    socavones y deslaves.
                  </p>
                  <button
                    className="boton boton-principal"
                    onClick={() => setMapa(true)}
                    disabled={!pwa.conectado}
                  >
                    <Icono nombre="mapa" size={18} />
                    Abrir mapa 3D
                  </button>
                  {!pwa.conectado && (
                    <small className="subtle">El mapa 3D necesita conexión.</small>
                  )}
                </div>
              )}
            </div>
          </section>

          <section hidden={seccion !== '#alertas'} className="seccion-alertas" aria-labelledby="alertas-titulo">
            <p className="etiqueta">INFORMACIÓN CERCA DE TI</p>
            <h1 id="alertas-titulo" className="titulo-vista">Tu barrio, en Telegram.</h1>
            <p className="descripcion-vista">Recibe avisos de riesgo de la zona que tú elijas con Vylo.</p>
            <Pronostico ciudadInicial={datos?.zona?.ciudad ?? sesion?.usuario.ciudad ?? 'guayaquil'} />
            <div className="tarjeta telegram-tarjeta">
              <span className="icono-cuadro"><Icono nombre="campana" /></span>
              <h2>Vylo en Telegram</h2>
              <p className="subtle">@AlertaBarrioEC_bot</p>
              <ol className="telegram-pasos">
                <li>Abre el bot y pulsa <strong>Iniciar</strong> o envía <strong>/start</strong>.</li>
                <li>Elige tu ciudad y comparte la ubicación de la zona que quieres seguir.</li>
                <li>Ajusta el radio con <strong>/radio 1000</strong> y el nivel con <strong>/nivel naranja</strong>.</li>
              </ol>
              <a className="boton boton-principal" href="https://t.me/AlertaBarrioEC_bot" target="_blank" rel="noopener noreferrer">Abrir el bot en Telegram <Icono nombre="flecha" size={18} /></a>
              <p className="nota-privacidad">Los avisos preventivos de lluvia cubren la ciudad y llegan a quienes eligen un nivel mínimo hasta naranja. El radio se usa para las alertas de riesgo de una zona. Para cancelar los avisos, envía /baja al bot.</p>
            </div>
          </section>

          <section
            hidden={seccion !== '#reportar'}
            id="reportar"
            className="seccion-reportar"
            aria-labelledby="reportar-titulo"
          >
            <div className="seccion-titulo">
              <div>
                <p className="etiqueta">CUIDA A TU BARRIO</p>
                <h1 id="reportar-titulo" className="titulo-vista">Reporta un peligro</h1>
              </div>
              {sesion && (
                <button className="enlace" onClick={salir}>
                  Salir ({sesion.usuario.nombre})
                </button>
              )}
            </div>
            <div className="tarjeta tarjeta-reporte">
              {sesion ? (
                <Reporte puntoInicial={puntoReporte} sesion={sesion} onCaducada={salir} />
              ) : (
                <Acceso
                  motivo="Entra o crea tu cuenta para enviar un reporte con foto y ubicación."
                  onSesion={setSesion}
                />
              )}
            </div>
          </section>

          <section
            hidden={seccion !== '#guardados'}
            id="guardados"
            className="seccion-guardados"
            aria-labelledby="guardados-titulo"
          >
            <div className="seccion-titulo">
              <div>
                <p className="etiqueta">PARA TENER A MANO</p>
                <h1 id="guardados-titulo" className="titulo-vista">
                  Tus referencias guardadas
                  <span className="contador">{puntos.length + rutasGuardadas.rutas.length}</span>
                </h1>
              </div>
              {(riesgo.consultas.length > 0 || rutasGuardadas.rutas.length > 0) && (
                <button
                  className="enlace borrar"
                  onClick={() => borrarDialogo.current?.showModal()}
                >
                  <Icono nombre="eliminar" size={17} />
                  Eliminar datos guardados
                </button>
              )}
            </div>
            <h2>Rutas de emergencia de referencia <span className="contador">{rutasGuardadas.rutas.length}</span></h2>
            <p className="subtle descripcion-guardados">Recorridos orientativos guardados en este dispositivo. Puedes consultar el trazado sin conexión; no confirma riesgos, cierres ni disponibilidad del destino.</p>
            {rutasGuardadas.error && <p className="error-mensaje" role="alert">{rutasGuardadas.error}</p>}
            {rutasGuardadas.cargando ? <p role="status">Leyendo rutas guardadas…</p> : rutasGuardadas.rutas.length ? <div className="puntos-grid rutas-guardadas-grid">
              {rutasGuardadas.rutas.map((ruta) => <RutaGuardada key={ruta.id} ruta={ruta} alEliminar={() => { void rutasGuardadas.eliminar(ruta.id).catch(() => {}) }} />)}
            </div> : <div className="tarjeta guardados-vacio"><span className="icono-cuadro"><Icono nombre="ruta" /></span><div>
              <h3>Ten tus recorridos de referencia a mano.</h3><p>En Rutas de emergencia, elige una ciudad y un barrio y pulsa «Guardar ruta de referencia».</p>
              <a className="enlace" href="#rutas">Explorar rutas de emergencia →</a>
            </div></div>}
            <h2 className="guardados-subtitulo">Puntos seguros guardados <span className="contador">{puntos.length}</span></h2>
            {puntos.length ? (
              <>
                <p className="subtle descripcion-guardados">
                  Referencias de consultas anteriores. La información guardada
                  no confirma su disponibilidad actual.
                </p>
                <div className="puntos-grid">
                  {puntos.map(({ punto, consulta }) => (
                    <article
                      className="tarjeta punto-tarjeta"
                      key={punto.punto_seguro_id}
                    >
                      <span className="icono-cuadro">
                        <Icono nombre="escudo" />
                      </span>
                      <div className="punto-detalle">
                        <span className="etiqueta tipo-punto">
                          {punto.tipo.replaceAll('_', ' ')}
                        </span>
                        <h3>{punto.nombre}</h3>
                        <p>
                          {consulta.respuesta.zona
                            ? ciudades[consulta.respuesta.zona.ciudad]
                            : 'Referencia de una consulta guardada'}
                        </p>
                        <small>
                          <Icono nombre="reloj" size={13} />
                          Guardado: {formatearFecha(consulta.guardado_en)}
                        </small>
                        <details>
                          <summary>Ver coordenadas</summary>
                          <p>
                            {punto.lat.toFixed(6)}, {punto.lon.toFixed(6)}
                          </p>
                        </details>
                        <OrientacionEvacuacion consulta={consulta} />
                      </div>
                    </article>
                  ))}
                </div>
              </>
            ) : (
              <div className="tarjeta guardados-vacio">
                <span className="icono-cuadro">
                  <Icono nombre="guardado" />
                </span>
                <div>
                  <h3>Tus referencias aparecerán aquí.</h3>
                  <p>
                    Cuando una consulta incluya un punto seguro, quedará
                    guardado para revisarlo sin conexión.
                  </p>
                </div>
              </div>
            )}
            <p className="nota-guardados">
              {riesgo.consultas.length}{' '}
              {riesgo.consultas.length === 1
                ? 'consulta guardada'
                : 'consultas guardadas'}{' '}
              en este dispositivo · Solo se conservan las 20 más recientes.
            </p>
          </section>

          <section
            hidden={seccion !== '#ayuda'}
            id="ayuda"
            className="como-funciona"
            aria-labelledby="ayuda-titulo"
          >
            <div className="seccion-titulo">
              <div>
                <p className="etiqueta">PASO A PASO</p>
                <h1 id="ayuda-titulo" className="titulo-vista">Prepararte empieza con información.</h1>
              </div>
            </div>
            <div className="pasos">
              <article>
                <span>01</span>
                <div>
                  <h3>Ubica tu entorno</h3>
                  <p>
                    Usa tu ubicación o introduce las coordenadas del punto que
                    quieres consultar.
                  </p>
                </div>
              </article>
              <article>
                <span>02</span>
                <div>
                  <h3>Conoce la información</h3>
                  <p>
                    Revisa el nivel de riesgo, el mensaje y la fecha de
                    actualización de la consulta.
                  </p>
                </div>
              </article>
              <article>
                <span>03</span>
                <div>
                  <h3>Llévala contigo</h3>
                  <p>
                    Instala la app y vuelve a consultar los datos guardados
                    aunque no tengas internet.
                  </p>
                </div>
              </article>
            </div>
          </section>
          {seccion === '#rutas' && <Suspense fallback={<p role="status">Abriendo rutas de emergencia…</p>}><RutasEmergencia conectado={pwa.conectado} alGuardarRuta={rutasGuardadas.guardar} rutasGuardadas={rutasGuardadas.rutas} /></Suspense>}
          {seccion === '#laboratorio' && <Suspense fallback={<p role="status">Abriendo el laboratorio…</p>}><LaboratorioTerritorial conectado={pwa.conectado} alGuardarRuta={rutasGuardadas.guardar} rutasGuardadas={rutasGuardadas.rutas} /></Suspense>}
          <footer className="pie">
            <span>
              Vylo
            </span>
            <a href="#rutas">Rutas de emergencia · Orientativas</a>
            <span>Información cercana. Comunidades más preparadas.</span>
          </footer>
        </main>
      </div>
      <nav className="navegacion-movil" aria-label="Navegación móvil">
        {navegacion}
      </nav>

      <dialog ref={instalarDialogo} aria-labelledby="instalar-titulo">
        <div className="dialogo-cabecera">
          <span className="icono-cuadro">
            <Icono nombre="instalar" />
          </span>
          <button
            className="boton-icono"
            aria-label="Cerrar instrucciones"
            onClick={() => instalarDialogo.current?.close()}
          >
            <Icono nombre="cerrar" />
          </button>
        </div>
        <p className="etiqueta">ALERTABARRIO, A MANO</p>
        <h2 id="instalar-titulo">Instala la aplicación</h2>
        <p>
          Abre el menú de Chrome o Edge y elige{' '}
          <strong>Instalar aplicación</strong> o{' '}
          <strong>Añadir a pantalla de inicio</strong>. Si ya aparece el icono
          de instalación en la barra de direcciones, también puedes usarlo.
        </p>
        <p>
          En Safari, usa{' '}
          <strong>Compartir → Añadir a pantalla de inicio</strong>.
        </p>
        {!window.isSecureContext && (
          <p className="error-mensaje">
            La instalación necesita una conexión HTTPS o acceso desde localhost.
          </p>
        )}
        <p className="subtle">
          Primero abre la aplicación con conexión y espera a ver «App lista sin
          conexión».
        </p>
        <button
          className="boton boton-principal"
          onClick={() => instalarDialogo.current?.close()}
        >
          Entendido
          <Icono nombre="check" size={18} />
        </button>
      </dialog>
      <dialog
        ref={alertasDialogo}
        aria-labelledby="suscripcion-titulo"
        onClose={() => setAlertas(false)}
      >
        {alertas && riesgo.vista && (
          <Suscripcion
            sesion={sesion}
            punto={riesgo.vista.consulta.consulta}
            ciudad={
              riesgo.vista.consulta.respuesta.zona?.ciudad ??
              ciudadMasCercana(riesgo.vista.consulta.consulta)
            }
            onSesion={setSesion}
            onCaducada={salir}
            onCerrar={() => alertasDialogo.current?.close()}
          />
        )}
      </dialog>
      <dialog ref={borrarDialogo} aria-labelledby="borrar-titulo">
        <p className="etiqueta">TUS DATOS EN ESTE DISPOSITIVO</p>
        <h2 id="borrar-titulo">¿Eliminar lo guardado?</h2>
        <p>
          Se eliminarán las consultas, los puntos seguros y las rutas de referencia guardados aquí.
          Necesitarás conexión para volver a consultarlos.
        </p>
        <div className="dialogo-acciones">
          <button
            className="boton boton-secundario"
            onClick={() => borrarDialogo.current?.close()}
          >
            Conservar
          </button>
          <button
            className="boton boton-principal"
            onClick={() =>
              void rutasGuardadas.borrar().then(() => riesgo.borrar()).then(() => borrarDialogo.current?.close()).catch(() => borrarDialogo.current?.close())
            }
          >
            Eliminar datos
          </button>
        </div>
      </dialog>
    </>
  )
}
