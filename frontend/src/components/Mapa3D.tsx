import { useEffect, useRef, useState } from 'react'
import { CameraFlyTo, Entity, GeoJsonDataSource, Viewer, type CesiumComponentRef } from 'resium'
import {
  Cartesian3,
  Color,
  ColorMaterialProperty,
  ConstantProperty,
  createOsmBuildingsAsync,
  ImageryLayer,
  Ion,
  Math as CesiumMath,
  OpenStreetMapImageryProvider,
  Terrain,
  type Entity as EntidadCesium,
  type GeoJsonDataSource as FuenteGeoJson,
  type Viewer as VisorCesium,
} from 'cesium'
import 'cesium/Build/Cesium/Widgets/widgets.css'
import {
  centrosCiudades,
  obtenerCapa,
  tiposRiesgo,
  type Capa,
  type Ciudad,
  type Nivel,
  type TipoRiesgo,
} from '../lib/api'
import { ciudades } from '../lib/riesgo'
import { calcularAlturaAgua } from '../lib/simulacion'
import { Simulador, type Escenario } from './Simulador'

// El token de Cesium ion es público por diseño (VITE_*): restríngelo por dominio en ion.
const token = (import.meta.env.VITE_CESIUM_ION_TOKEN ?? '').trim()
export const conIon = token !== '' && !token.startsWith('<')
if (conIon) Ion.defaultAccessToken = token

// Con ion: terreno mundial e imágenes Bing. Sin token: OpenStreetMap plano, sin terreno ni edificios.
const opcionesVisor = conIon
  ? { terrain: Terrain.fromWorldTerrain() }
  : {
      baseLayer: new ImageryLayer(
        new OpenStreetMapImageryProvider({ url: 'https://tile.openstreetmap.org/' }),
      ),
    }

export const coloresNivel: Record<Nivel, string> = {
  verde: '#547552',
  amarillo: '#c9a227',
  naranja: '#d9822b',
  rojo: '#c0392b',
}
const nombresNivel: Record<Nivel, string> = {
  verde: 'Sin riesgo',
  amarillo: 'Bajo',
  naranja: 'Alto',
  rojo: 'Inminente',
}

const aguaMaterial = new ColorMaterialProperty(Color.fromCssColorString('#3f9db8').withAlpha(0.45))

/** Plano de agua ilustrativo de ~10 × 8 km sobre el centro de la ciudad. */
function planoAgua(c: { lat: number; lon: number }) {
  return Cartesian3.fromDegreesArray([
    c.lon - 0.045, c.lat - 0.035,
    c.lon + 0.045, c.lat - 0.035,
    c.lon + 0.045, c.lat + 0.035,
    c.lon - 0.045, c.lat + 0.035,
  ])
}

type EstadoCapa = { capa: Capa } | { error: string } | 'cargando'
type Zona = { nombre: string; nivel: Nivel; tipo: TipoRiesgo; fuente?: string }

function pintar(fuente: FuenteGeoJson) {
  for (const entidad of fuente.entities.values) {
    const nivel = entidad.properties?.nivel?.getValue() as Nivel | undefined
    if (!entidad.polygon || !nivel) continue
    entidad.polygon.material = new ColorMaterialProperty(
      Color.fromCssColorString(coloresNivel[nivel]).withAlpha(0.55),
    )
    entidad.polygon.outline = new ConstantProperty(false)
  }
}

function leerZona(entidad: EntidadCesium | undefined): Zona | null {
  const p = entidad?.properties
  if (!p?.nombre || !p.nivel) return null
  return {
    nombre: p.nombre.getValue(),
    nivel: p.nivel.getValue(),
    tipo: p.tipo_riesgo.getValue(),
    fuente: p.fuente?.getValue() ?? undefined,
  }
}

export default function Mapa3D({ ciudadInicial }: { ciudadInicial: Ciudad }) {
  const visor = useRef<CesiumComponentRef<VisorCesium>>(null)
  const [ciudad, setCiudad] = useState<Ciudad>(ciudadInicial)
  const [activas, setActivas] = useState<TipoRiesgo[]>(['inundacion'])
  const [capas, setCapas] = useState<Record<string, EstadoCapa>>({})
  const [zona, setZona] = useState<Zona | null>(null)
  const [aviso, setAviso] = useState('')
  const [escenario, setEscenario] = useState<Escenario>({ lluvia: 80, marea: 2.4, verAgua: false })
  const alturaAgua = calcularAlturaAgua(escenario.lluvia, escenario.marea)

  useEffect(() => {
    if (!conIon) return
    let vivo = true
    createOsmBuildingsAsync()
      .then((edificios) => {
        const v = visor.current?.cesiumElement
        if (vivo && v && !v.isDestroyed()) v.scene.primitives.add(edificios)
      })
      .catch(() => vivo && setAviso('No se pudieron cargar los edificios 3D.'))
    return () => {
      vivo = false
    }
  }, [])

  useEffect(() => {
    for (const tipo of activas) {
      const clave = `${ciudad}/${tipo}`
      if (capas[clave] && !(typeof capas[clave] === 'object' && 'error' in capas[clave]))
        continue
      setCapas((c) => ({ ...c, [clave]: 'cargando' }))
      obtenerCapa(ciudad, tipo)
        .then((capa) => setCapas((c) => ({ ...c, [clave]: { capa } })))
        .catch((e: Error) => setCapas((c) => ({ ...c, [clave]: { error: e.message } })))
    }
    // Solo se piden las capas al cambiar la selección; `capas` es la caché de esas peticiones.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ciudad, activas])

  function elegirCiudad(c: Ciudad) {
    setCiudad(c)
    setZona(null)
  }

  function alternar(tipo: TipoRiesgo) {
    setActivas((a) => (a.includes(tipo) ? a.filter((t) => t !== tipo) : [...a, tipo]))
  }

  return (
    <div className="mapa3d">
      <div className="mapa-controles">
        <fieldset className="mapa-ciudades">
          <legend>Ciudad</legend>
          {(Object.keys(ciudades) as Ciudad[]).map((c) => (
            <button
              key={c}
              type="button"
              aria-pressed={c === ciudad}
              onClick={() => elegirCiudad(c)}
            >
              {ciudades[c]}
            </button>
          ))}
        </fieldset>
        <fieldset className="mapa-capas">
          <legend>Capas de riesgo</legend>
          {(Object.keys(tiposRiesgo) as TipoRiesgo[]).map((tipo) => {
            const estado = capas[`${ciudad}/${tipo}`]
            const activa = activas.includes(tipo)
            let detalle = ''
            if (activa && estado === 'cargando') detalle = 'Cargando…'
            else if (activa && typeof estado === 'object' && 'error' in estado)
              detalle = estado.error
            else if (activa && typeof estado === 'object' && 'capa' in estado) {
              const n = estado.capa.features.length
              detalle = n === 1 ? '1 zona' : `${n} zonas`
            }
            return (
              <label key={tipo}>
                <input type="checkbox" checked={activa} onChange={() => alternar(tipo)} />
                <span>{tiposRiesgo[tipo]}</span>
                {detalle && <small aria-live="polite">{detalle}</small>}
              </label>
            )
          })}
        </fieldset>
        <ul className="mapa-leyenda" aria-label="Leyenda de niveles">
          {(Object.keys(coloresNivel) as Nivel[]).map((n) => (
            <li key={n}>
              <span style={{ background: coloresNivel[n] }} aria-hidden="true" />
              {nombresNivel[n]}
            </li>
          ))}
        </ul>
      </div>

      <div className="mapa-grid">
        <div
          className="mapa-lienzo"
          role="region"
          aria-label={`Mapa 3D de ${ciudades[ciudad]}`}
        >
          <Viewer
            ref={visor}
            full
            {...opcionesVisor}
            animation={false}
            timeline={false}
            baseLayerPicker={false}
            geocoder={false}
            homeButton={false}
            sceneModePicker={false}
            navigationHelpButton={false}
            fullscreenButton={false}
            infoBox={false}
            selectionIndicator={false}
            onSelectedEntityChange={(e) => setZona(leerZona(e))}
          >
            {/* Vista inclinada desde el sur para que se aprecie el relieve. */}
            <CameraFlyTo
              key={ciudad}
              once
              duration={2.5}
              destination={Cartesian3.fromDegrees(
                centrosCiudades[ciudad].lon,
                centrosCiudades[ciudad].lat - 0.07,
                6500,
              )}
              orientation={{ heading: 0, pitch: CesiumMath.toRadians(-38), roll: 0 }}
            />
            {activas.map((tipo) => {
              const estado = capas[`${ciudad}/${tipo}`]
              if (!estado || typeof estado !== 'object' || !('capa' in estado)) return null
              return (
                <GeoJsonDataSource
                  key={`${ciudad}/${tipo}`}
                  data={estado.capa}
                  clampToGround
                  onLoad={pintar}
                />
              )
            })}
            {escenario.verAgua && (
              <Entity
                name="Agua simulada"
                polygon={{
                  hierarchy: planoAgua(centrosCiudades[ciudad]),
                  material: aguaMaterial,
                  // Escala visual de la demo heredada de FRONT-003, no una cota hidráulica.
                  height: alturaAgua * 8,
                  extrudedHeight: alturaAgua * 8 + 0.25,
                }}
              />
            )}
          </Viewer>
          {zona && (
            <div className="mapa-zona" role="status">
              <span className={`nivel riesgo-${zona.nivel}`}>
                <span className="luz-nivel" aria-hidden="true" />
                {nombresNivel[zona.nivel]} · {tiposRiesgo[zona.tipo]}
              </span>
              <strong>{zona.nombre}</strong>
              {zona.fuente && <small>Fuente: {zona.fuente}</small>}
            </div>
          )}
        </div>
        <Simulador ciudad={ciudad} escenario={escenario} onCambio={setEscenario} />
      </div>
      {!conIon && (
        <p className="mapa-nota">
          Vista sin relieve: configura <code>VITE_CESIUM_ION_TOKEN</code> para ver terreno y
          edificios 3D.
        </p>
      )}
      {aviso && <p className="mapa-nota">{aviso}</p>}
    </div>
  )
}
