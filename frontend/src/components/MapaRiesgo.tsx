import { useEffect, useState, type ComponentType } from 'react'
import { tiposRiesgo, type Ciudad } from '../lib/api'
import {
  ciudades,
  obtenerCapa,
  type GeoJsonFeatureCollection,
  type TipoCapa,
} from '../lib/riesgo'
import { calcularAfectados, calcularAlturaAgua } from '../lib/simulacion'
import { Icono } from './Icono'

const cesiumToken = import.meta.env.VITE_CESIUM_ION_TOKEN?.trim() ?? ''

const tipos = Object.keys(tiposRiesgo) as TipoCapa[]
const colores: Record<TipoCapa, string> = {
  inundacion: '#3f8ca8',
  socavon: '#a26b22',
  deslave: '#8a5f46',
}

const visiblesIniciales: Record<TipoCapa, boolean> = {
  inundacion: true,
  socavon: true,
  deslave: true,
}

function formatNumber(valor: number) {
  return valor.toLocaleString('es-EC')
}

type VisorCesiumProps = {
  ciudad: Ciudad
  capas: Partial<Record<TipoCapa, GeoJsonFeatureCollection>>
  visibles: Record<TipoCapa, boolean>
  edificios: boolean
  alturaAgua: number
  onError: (mensaje: string) => void
}

let cesiumRuntime: Promise<void> | undefined
function cargarRuntimeCesium() {
  if ((globalThis as typeof globalThis & { Cesium?: unknown }).Cesium)
    return Promise.resolve()
  if (cesiumRuntime) return cesiumRuntime
  cesiumRuntime = new Promise<void>((resolve, reject) => {
    const existente = document.querySelector<HTMLScriptElement>(
      'script[data-alertabarrio-cesium]',
    )
    if (existente) {
      existente.addEventListener('load', () => resolve(), { once: true })
      existente.addEventListener('error', () => reject(new Error('Cesium no disponible')), {
        once: true,
      })
      return
    }
    const script = document.createElement('script')
    script.dataset.alertabarrioCesium = 'true'
    script.src = '/cesium/Cesium.js'
    script.async = true
    script.onload = () => resolve()
    script.onerror = () => reject(new Error('Cesium no disponible'))
    document.head.appendChild(script)
  })
  return cesiumRuntime
}

function VisorCesium(props: VisorCesiumProps) {
  const [Componente, setComponente] = useState<ComponentType<VisorCesiumProps> | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    let activo = true
    void cargarRuntimeCesium()
      .then(() => import('./MapaCesium'))
      .then(({ MapaCesium }) => {
        if (activo) setComponente(() => MapaCesium)
      })
      .catch(() => {
        if (activo) setError('No se pudo cargar el visor 3D; puedes continuar con la demo.')
      })
    return () => {
      activo = false
    }
  }, [])
  if (error) return <div className="mapa-demo" role="status">{error}</div>
  if (!Componente)
    return <div className="mapa-cargando" role="status">Cargando visor 3D…</div>
  return <Componente {...props} />
}

export function MapaRiesgo() {
  const [ciudad, setCiudad] = useState<Ciudad>('guayaquil')
  const [capas, setCapas] = useState<
    Partial<Record<TipoCapa, GeoJsonFeatureCollection>>
  >({})
  const [visibles, setVisibles] =
    useState<Record<TipoCapa, boolean>>(visiblesIniciales)
  const [cargandoCapas, setCargandoCapas] = useState(false)
  const [errorCapas, setErrorCapas] = useState('')
  const [errorVisor, setErrorVisor] = useState('')
  const [edificios, setEdificios] = useState(true)
  const [lluvia, setLluvia] = useState(80)
  const [marea, setMarea] = useState(2.4)

  const alturaAgua = calcularAlturaAgua(lluvia, marea)
  const afectados = calcularAfectados(ciudad, lluvia, marea)

  useEffect(() => {
    if (!cesiumToken) return
    const controlador = new AbortController()
    setCargandoCapas(true)
    setErrorCapas('')
    setCapas({})
    void Promise.allSettled(
      tipos.map(async (tipo) => ({
        tipo,
        capa: await obtenerCapa(ciudad, tipo, controlador.signal),
      })),
    ).then((resultados) => {
      if (controlador.signal.aborted) return
      const nuevas: Partial<Record<TipoCapa, GeoJsonFeatureCollection>> = {}
      let fallidas = 0
      for (const resultado of resultados) {
        if (resultado.status === 'fulfilled') {
          nuevas[resultado.value.tipo] = resultado.value.capa
        } else if (
          resultado.reason instanceof Error &&
          resultado.reason.name !== 'AbortError'
        ) {
          fallidas += 1
        }
      }
      setCapas(nuevas)
      if (fallidas === tipos.length)
        setErrorCapas(
          'El servicio de capas no está disponible; el mapa sigue listo para la demo.',
        )
      else if (fallidas > 0)
        setErrorCapas('Algunas capas todavía no tienen datos para esta ciudad.')
      setCargandoCapas(false)
    })
    return () => controlador.abort()
  }, [ciudad])

  function cambiarCiudad(nueva: Ciudad) {
    setCiudad(nueva)
    setErrorVisor('')
  }

  return (
    <section id="mapa" className="seccion-mapa" aria-labelledby="mapa-titulo">
      <div className="seccion-titulo">
        <div>
          <p className="etiqueta">GEMELO DIGITAL 3D</p>
          <h2 id="mapa-titulo">Mira el riesgo de tu ciudad.</h2>
        </div>
        <label className="selector-ciudad">
          <span>Ciudad</span>
          <select
            aria-label="Ciudad del mapa 3D"
            value={ciudad}
            onChange={(evento) => cambiarCiudad(evento.target.value as Ciudad)}
          >
            {(Object.entries(ciudades) as [Ciudad, string][]).map(
              ([slug, nombre]) => (
              <option key={slug} value={slug}>
                {nombre}
              </option>
              ),
            )}
          </select>
        </label>
      </div>

      <div className="mapa-grid">
        <div className="tarjeta mapa-tarjeta">
          <div className="mapa-barra">
            <div>
              <strong>{ciudades[ciudad]}</strong>
              <span className="subtle"> / capas de riesgo</span>
            </div>
            <span className="mapa-estado" role="status">
              <i />
              {cesiumToken ? 'Visor Cesium listo' : 'Modo demo local'}
            </span>
          </div>
          <div className="mapa-controles" aria-label="Capas del mapa">
            {tipos.map((tipo) => {
              const capa = capas[tipo]
              return (
                <label className="capa-control" key={tipo}>
                  <input
                    type="checkbox"
                    checked={visibles[tipo]}
                    onChange={() =>
                      setVisibles((actual) => ({
                        ...actual,
                        [tipo]: !actual[tipo],
                      }))
                    }
                  />
                  <span
                    className="capa-muestra"
                    style={{ backgroundColor: colores[tipo] }}
                  />
                  <span>{tiposRiesgo[tipo]}</span>
                  <small>
                    {capa
                      ? `${capa.features.length} zonas`
                      : cesiumToken
                        ? 'sin datos'
                        : 'demo'}
                  </small>
                </label>
              )
            })}
            <label className="capa-control">
              <input
                type="checkbox"
                checked={edificios}
                onChange={() => setEdificios((actual) => !actual)}
                disabled={!cesiumToken}
              />
              <span className="capa-muestra edificios-muestra" />
              <span>Edificios OSM</span>
              <small>{cesiumToken ? '3D' : 'requiere token'}</small>
            </label>
          </div>

          <div className="mapa-visor" data-testid="mapa-3d">
            {cesiumToken ? (
              <VisorCesium
                ciudad={ciudad}
                capas={capas}
                visibles={visibles}
                edificios={edificios}
                alturaAgua={alturaAgua}
                onError={setErrorVisor}
              />
            ) : (
              <div className="mapa-demo" aria-label="Vista previa del mapa 3D">
                <div className="demo-relieve demo-relieve-uno" />
                <div className="demo-relieve demo-relieve-dos" />
                <div
                  className="demo-zona"
                  style={{ backgroundColor: colores.inundacion }}
                />
                <span className="demo-pin demo-pin-uno" />
                <span className="demo-pin demo-pin-dos" />
                <div className="mapa-demo-mensaje">
                  <Icono nombre="mapa" size={19} />
                  <span>
                    Agrega <code>VITE_CESIUM_ION_TOKEN</code> para activar el
                    terreno y edificios 3D.
                  </span>
                </div>
              </div>
            )}
            <div className="mapa-attribution">© Cesium ion · © OpenStreetMap</div>
          </div>
          {(cargandoCapas || errorCapas || errorVisor) && (
            <p className="mapa-nota" role="status">
              {cargandoCapas
                ? 'Cargando capas GeoJSON…'
                : errorVisor || errorCapas}
            </p>
          )}
        </div>

        <aside className="tarjeta simulador-tarjeta" aria-labelledby="simulador-titulo">
          <div className="simulador-cabecera">
            <span className="icono-cuadro">
              <Icono nombre="ubicacion" />
            </span>
            <span className="etiqueta">ESCENARIO DE PRUEBA</span>
          </div>
          <h3 id="simulador-titulo">¿Qué pasa si llueve más?</h3>
          <p className="subtle">
            Ajusta lluvia y marea para ver cómo cambia el plano de agua en la
            demo.
          </p>
          <label className="rango-simulador">
            <span>
              Lluvia <output>{lluvia} mm</output>
            </span>
            <input
              type="range"
              min="0"
              max="160"
              step="5"
              value={lluvia}
              aria-label="Lluvia en milímetros"
              onChange={(evento) => setLluvia(Number(evento.target.value))}
            />
          </label>
          <label className="rango-simulador">
            <span>
              Marea <output>{marea.toFixed(1)} m</output>
            </span>
            <input
              type="range"
              min="0"
              max="4"
              step="0.1"
              value={marea}
              aria-label="Marea en metros"
              onChange={(evento) => setMarea(Number(evento.target.value))}
            />
          </label>
          <div className="simulador-visual" aria-hidden="true">
            <div
              className="simulador-agua"
              style={{ height: `${Math.min(92, alturaAgua * 21)}%` }}
            />
            <span className="simulador-cota">cota de agua: {alturaAgua} m</span>
          </div>
          <dl className="afectados">
            <div>
              <dt>Viviendas expuestas</dt>
              <dd>{formatNumber(afectados.viviendas)}</dd>
            </div>
            <div>
              <dt>Personas estimadas</dt>
              <dd>{formatNumber(afectados.personas)}</dd>
            </div>
          </dl>
          <p className="simulador-nota">
            Simulación visual para la demo. El recálculo oficial llega desde
            las capas y servicios de riesgo.
          </p>
        </aside>
      </div>
    </section>
  )
}
