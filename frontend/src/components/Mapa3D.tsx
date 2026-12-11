import { useEffect, useMemo, useRef, useState } from 'react'
import { CameraFlyTo, Entity, GeoJsonDataSource, Viewer, type CesiumComponentRef } from 'resium'
import {
  Cartesian3,
  Cartographic,
  HeightReference,
  Cartesian2,
  Color,
  ColorMaterialProperty,
  PolylineDashMaterialProperty,
  VerticalOrigin,
  ConstantProperty,
  createOsmBuildingsAsync,
  HeadingPitchRange,
  ImageryLayer,
  Matrix4,
  Ion,
  Math as CesiumMath,
  OpenStreetMapImageryProvider,
  Terrain,
  type Cesium3DTileset,
  type Entity as EntidadCesium,
  type GeoJsonDataSource as FuenteGeoJson,
  type Viewer as VisorCesium,
} from 'cesium'
import 'cesium/Build/Cesium/Widgets/widgets.css'
import {
  centrosCiudades,
  ciudadMasCercana,
  obtenerCapa,
  obtenerIncidentesMapa,
  obtenerHundimientos,
  type Hundimientos,
  type PuntoHundimiento,
  categoriasReporte,
  type CategoriaReporte,
  type Incidente as PuntoReporte,
  type Sesion,
  tiposRiesgo,
  type Capa,
  type Ciudad,
  type Nivel,
  type TipoRiesgo,
} from '../lib/api'
import { EstacionesEnMapa, lecturaReciente } from './EstacionesEnMapa'
import { useIncidentesOficiales } from '../hooks/useIncidentesOficiales'
import { useEstaciones } from '../hooks/useEstaciones'
import { ReferenciasSocavones } from './ReferenciasSocavones'
import { RegistrarFuenteIncidente } from './RegistrarFuenteIncidente'
import { DetalleIncidente } from './DetalleIncidente'
import { fechaObservacionIncidente, situacionesIncidente, verificacionIncidente, sinActualizacionReciente } from '../lib/incidentes'
import { Pronostico } from './Pronostico'
import { TiempoEnMapa } from './TiempoEnMapa'
import { NubeMeteorologica } from './NubeMeteorologica'
import { CapaTerreno } from './CapaTerreno'
import { useTiempoActual } from '../hooks/useTiempoActual'
import { alcanceCapa, estadoCielo, ALTURA_SIMBOLO_METEO_M } from '../lib/mapa-actual'
import { OrientacionEvacuacion } from './OrientacionEvacuacion'
import type { ConsultaGuardada } from '../lib/riesgo'
import { AVISO_DIRECCION, distanciaHaversine } from '../lib/evacuacion'
import { useRutaEvacuacion } from '../hooks/useRutaEvacuacion'
import { ciudades, formatearFecha } from '../lib/riesgo'
import { calcularAlturaAgua } from '../lib/simulacion'
import { Simulador, type Escenario } from './Simulador'

// El token de Cesium ion es público por diseño (VITE_*): restríngelo por dominio en ion.
const token = (import.meta.env.VITE_CESIUM_ION_TOKEN ?? '').trim()
export const conIon = token !== '' && !token.startsWith('<')
if (conIon) Ion.defaultAccessToken = token

const vistaEdificiosGuayaquil = { lat: -2.1804, lon: -79.8781 }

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
  verde: 'Susceptibilidad menor',
  amarillo: 'Bajo',
  naranja: 'Alto',
  rojo: 'Susceptibilidad muy alta',
}

const aguaMaterial = new ColorMaterialProperty(Color.fromCssColorString('#3f9db8').withAlpha(0.45))
// Un material por nivel, compartido: Babahoyo trae miles de polígonos.
const materialNivel = Object.fromEntries(
  Object.entries(coloresNivel).map(([n, c]) => [n, new ColorMaterialProperty(Color.fromCssColorString(c).withAlpha(0.22))]),
) as Record<Nivel, ColorMaterialProperty>
const materialInundada = new ColorMaterialProperty(Color.fromCssColorString('#1f78b4').withAlpha(0.75))
const sinBorde = new ConstantProperty(false)
// shortcut: cota ilustrativa a la que se inunda cada nivel, no hidráulica; cambiar por la cota real del terreno cuando exista.
export const cotaInundacion: Record<Nivel, number> = { rojo: 1, naranja: 2, amarillo: 3, verde: Infinity }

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
type Zona = { nombre: string; nivel: Nivel; tipo: TipoRiesgo; fuente?: string; actualizado_en?: string }

/** Colorea por nivel; con cota, las zonas que alcanza el agua se pintan inundadas. Devuelve cuántas. */
function pintar(fuente: FuenteGeoJson, cota: number | null) {
  let inundadas = 0
  for (const entidad of fuente.entities.values) {
    const nivel = entidad.properties?.nivel?.getValue() as Nivel | undefined
    if (!entidad.polygon || !nivel) continue
    const bajoAgua = cota !== null && cota >= cotaInundacion[nivel]
    if (bajoAgua) inundadas++
    entidad.polygon.material = bajoAgua ? materialInundada : materialNivel[nivel]
    entidad.polygon.outline = sinBorde
  }
  return inundadas
}

function leerZona(entidad: EntidadCesium | undefined): Zona | null {
  const p = entidad?.properties
  if (!p?.nombre || !p.nivel) return null
  return {
    nombre: p.nombre.getValue(),
    nivel: p.nivel.getValue(),
    tipo: p.tipo_riesgo.getValue(),
    fuente: p.fuente?.getValue() ?? undefined,
    actualizado_en: p.actualizado_en?.getValue() ?? undefined,
  }
}

export default function Mapa3D({ ciudadInicial, onReportar, consulta, sesion }: { ciudadInicial: Ciudad; onReportar: (punto:{lat:number;lon:number})=>void; consulta?: ConsultaGuardada; sesion?: Sesion | null }) {
  const [reportes, setReportes] = useState<PuntoReporte[]>([])
  const [errorReportes, setErrorReportes] = useState('')
  const [cargandoReportes, setCargandoReportes] = useState(false)
  const [hayMas, setHayMas] = useState(false)
  const [paginas,setPaginas]=useState(1)
  const [incluirResueltos,setIncluirResueltos]=useState(false)
  const [verIncidentes,setVerIncidentes]=useState(true)
  const [soloRevisados,setSoloRevisados]=useState(false)
  const [tipoIncidente,setTipoIncidente]=useState<TipoRiesgo|''>('')
  const [consultadoEn,setConsultadoEn]=useState('')
  const [totalIncidentes,setTotalIncidentes]=useState(0)
  const [revision, setRevision] = useState(0)
  const [categorias, setCategorias] = useState<CategoriaReporte[]>(['peligro','via_bloqueada','ayuda'])
  const [seleccionado, setSeleccionado] = useState<PuntoReporte | null>(null)
  const [marcando, setMarcando] = useState(false)
  const [nuevo, setNuevo] = useState<{lat:number;lon:number} | null>(null)
  const visor = useRef<CesiumComponentRef<VisorCesium>>(null)
  const [edificios, setEdificios] = useState<Cesium3DTileset | null>(null)
  const [estadoEdificios, setEstadoEdificios] = useState<'cargando' | 'cargados' | 'error'>('cargando')
  const [verEdificios, setVerEdificios] = useState(true)
  const [vistaAmplia, setVistaAmplia] = useState(false)
  const [ciudad, setCiudad] = useState<Ciudad>(ciudadInicial)
  const oficiales=useIncidentesOficiales(ciudad,revision)
  const [referencias,setReferencias]=useState<string[]>([])
  const [activas, setActivas] = useState<TipoRiesgo[]>(['inundacion', 'deslave', 'socavon'])
  const estaciones=useEstaciones(ciudad)
  const [verEstaciones,setVerEstaciones]=useState(true)
  const tiempo = useTiempoActual(ciudad)
  const cielo = estadoCielo(tiempo.datos, tiempo.ahora)
  const [verTiempo, setVerTiempo] = useState(true)
  const [hundimientos, setHundimientos] = useState<Hundimientos | null>(null)
  const [errorHundimientos, setErrorHundimientos] = useState('')
  const [indicador, setIndicador] = useState<PuntoHundimiento | null>(null)
  const [capas, setCapas] = useState<Record<string, EstadoCapa>>({})
  const [zona, setZona] = useState<Zona | null>(null)
  const [aviso, setAviso] = useState('')
  const [escenario, setEscenario] = useState<Escenario>({ lluvia: 80, marea: 2.4, verAgua: false })
  const alturaAgua = calcularAlturaAgua(escenario.lluvia, escenario.marea)
  const consultaCiudad = consulta && ciudadMasCercana(consulta.consulta) === ciudad ? consulta : undefined
  const destino = consultaCiudad?.respuesta.punto_seguro
  const origen = consultaCiudad?.evacuacion?.origen
  const calculo = useRutaEvacuacion(consultaCiudad)
  const ruta = calculo.ruta
  const foco = origen && destino ? {lon:(origen.lon+destino.lon)/2,lat:(origen.lat+destino.lat)/2} : destino ?? centrosCiudades[ciudad]
  const vistaCercana = conIon && !vistaAmplia && !destino
  const focoCamara = vistaCercana && ciudad === 'guayaquil' ? vistaEdificiosGuayaquil : foco
  const vistaInicial = {
    destination: Cartesian3.fromDegrees(
      focoCamara.lon,
      focoCamara.lat - (vistaCercana ? 0.008 : origen && destino ? 0.015 : 0.07),
      vistaCercana ? 450 : origen && destino ? Math.max(1800, distanciaHaversine(origen, destino) * 3) : 6500,
    ),
    orientation: { heading: 0, pitch: CesiumMath.toRadians(vistaCercana ? -27 : -38), roll: 0 },
  }
  const lienzo = useRef<HTMLDivElement>(null)
  const fuentes = useRef(new Map<string, FuenteGeoJson>())
  const [cargadas, setCargadas] = useState(0)
  const [inundadas, setInundadas] = useState(0)
  const [girando, setGirando] = useState(false)
  const cota = escenario.verAgua ? alturaAgua : null

  // Repinta al mover el simulador o al llegar una capa nueva.
  useEffect(() => {
    for (const tipo of activas) {
      const fuente = fuentes.current.get(`${ciudad}/${tipo}`)
      if (fuente) pintar(fuente, tipo === 'inundacion' ? cota : null)
    }
    const estado = capas[ciudad + '/inundacion']
    const datos = activas.includes('inundacion') && typeof estado === 'object' && 'capa' in estado ? estado.capa.features : []
    setInundadas(cota === null ? 0 : datos.filter((f) => cota >= cotaInundacion[f.properties.nivel]).length)
  }, [ciudad, activas, cota, cargadas, capas])

  // Recorrido orbital alrededor del foco, para presentar la ciudad.
  useEffect(() => {
    const v = visor.current?.cesiumElement
    if (!girando || !v) return
    const centro = Cartesian3.fromDegrees(focoCamara.lon, focoCamara.lat)
    const inclinacion = CesiumMath.toRadians(vistaCercana ? -27 : -35)
    const distancia = vistaCercana ? 1000 : 7000
    let rumbo = v.camera.heading
    const quitar = v.scene.preRender.addEventListener(() => {
      rumbo += 0.002
      v.camera.lookAt(centro, new HeadingPitchRange(rumbo, inclinacion, distancia))
    })
    return () => {
      quitar()
      if (!v.isDestroyed()) v.camera.lookAtTransform(Matrix4.IDENTITY)
    }
  }, [girando, focoCamara.lon, focoCamara.lat, vistaCercana])

  const conteoNiveles = useMemo(() => {
    const conteo: Partial<Record<Nivel, number>> = {}
    for (const tipo of activas) {
      const estado = capas[`${ciudad}/${tipo}`]
      if (typeof estado !== 'object' || !('capa' in estado)) continue
      for (const f of estado.capa.features) conteo[f.properties.nivel] = (conteo[f.properties.nivel] ?? 0) + 1
    }
    return conteo
  }, [capas, ciudad, activas])
  const capaInundacion = capas[ciudad + '/inundacion']
  const hayZonasInundacion = activas.includes('inundacion') && typeof capaInundacion === 'object' && 'capa' in capaInundacion && capaInundacion.capa.features.length > 0

  function recentrar() {
    setGirando(false)
    void visor.current?.cesiumElement?.camera.flyTo({ ...vistaInicial, duration: 1.5 })
  }
  function pantallaCompleta() {
    if (document.fullscreenElement) void document.exitFullscreen()
    else void lienzo.current?.requestFullscreen?.()
  }

  useEffect(() => {
    if (!conIon) return
    let vivo = true
    let quitarVisible: (() => void) | undefined
    createOsmBuildingsAsync()
      .then((tileset) => {
        const v = visor.current?.cesiumElement
        if (!vivo || !v || v.isDestroyed()) {
          tileset.destroy()
          return
        }
        quitarVisible = tileset.tileVisible.addEventListener((tile) => {
          if (!tile.content.featuresLength) return
          setEstadoEdificios('cargados')
          quitarVisible?.()
        })
        setEdificios(v.scene.primitives.add(tileset))
      })
      .catch(() => vivo && setEstadoEdificios('error'))
    return () => {
      vivo = false
      quitarVisible?.()
    }
  }, [])

  // Los edificios tapan las zonas de riesgo en vista inclinada; se pueden ocultar.
  useEffect(() => {
    if (edificios) edificios.show = verEdificios
  }, [edificios, verEdificios])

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

  useEffect(() => {
    const abortador=new AbortController()
    setCargandoReportes(true);setErrorReportes('')
    obtenerIncidentesMapa(ciudad,paginas,incluirResueltos,abortador.signal).then(d=>{
      if(abortador.signal.aborted)return
      setReportes(d.items);setReferencias(d.referencias_gestionadas);setHayMas(d.hay_mas);setTotalIncidentes(d.total);setConsultadoEn(d.consultado_en)
      setSeleccionado(prev=>prev?d.items.find(i=>i.reporte_id===prev.reporte_id)??(prev.verificacion==='registro_oficial'?prev:null):null)
    }).catch(e=>{if(!abortador.signal.aborted){setReportes([]);setConsultadoEn('');setErrorReportes(e.message)}})
      .finally(()=>{if(!abortador.signal.aborted)setCargandoReportes(false)})
    return ()=>abortador.abort()
  }, [ciudad,revision,paginas,incluirResueltos])
  useEffect(()=>{ const id=setInterval(()=>setRevision(v=>v+1),60000);return()=>clearInterval(id) },[])
  function elegirPunto(e: {position?: Cartesian2}) {
    if (!e.position) return
    const v=visor.current?.cesiumElement
    if (!v) return
    if (!marcando) {
      const elegido = v.scene.pick(e.position)?.id
      if (elegido?.capaTerreno && elegido.properties) {
        const p = elegido.properties
        setZona({nombre:p.nombre, nivel:p.nivel, tipo:p.tipo_riesgo, fuente:p.fuente, actualizado_en:p.actualizado_en})
        setSeleccionado(null); setIndicador(null)
      }
      return
    }
    const ray=v.camera.getPickRay(e.position)
    const posicion=ray && v.scene.globe.pick(ray,v.scene)
    if (!posicion) return
    const c=Cartographic.fromCartesian(posicion)
    const punto={lat:CesiumMath.toDegrees(c.latitude),lon:CesiumMath.toDegrees(c.longitude)}
    if(punto.lat < -5.2 || punto.lat > 1.5 || punto.lon < -81.2 || punto.lon > -75) {
      setAviso('Elige un punto dentro de Ecuador continental.');return
    }
    setNuevo(punto);setMarcando(false);setSeleccionado(null);setZona(null)
  }
  useEffect(() => {
    const controlador = new AbortController()
    setHundimientos(null); setErrorHundimientos(''); setIndicador(null)
    void obtenerHundimientos(ciudad, controlador.signal).then((d) => { if (!controlador.signal.aborted) setHundimientos(d) })
      .catch((e: Error) => { if (!controlador.signal.aborted) setErrorHundimientos(e.message) })
    return () => controlador.abort()
  }, [ciudad, revision])
  const indicadoresVisibles = activas.includes('socavon') ? hundimientos?.features ?? [] : []
  const combinados=[...reportes,...(oficiales.datos?.items??[]).filter(i=>!referencias.includes(i.reporte_id))]
  const visibles=verIncidentes?combinados.filter(r=>r.ciudad===ciudad&&categorias.includes(r.categoria)&&(!tipoIncidente||r.tipo_riesgo===tipoIncidente)&&(!soloRevisados||r.verificacion==='confirmado_autoridad')):[]
  const colorReporte=(r:PuntoReporte)=> r.categoria==='ayuda'?'#8054b0':r.categoria==='via_bloqueada'?'#bd3e38':r.tipo_riesgo==='socavon'?'#a86b22':r.tipo_riesgo==='deslave'?'#91543a':'#317f9f'
  function irAlReporte(r:PuntoReporte) {
    setSeleccionado(r);setZona(null);setIndicador(null)
    void visor.current?.cesiumElement?.camera.flyTo({destination:Cartesian3.fromDegrees(r.lon,r.lat,1800),duration:1.2})
  }
  function elegirCiudad(c: Ciudad) {
    setReportes([]);setReferencias([]);setConsultadoEn('');setSeleccionado(null);setPaginas(1)
    setCiudad(c)
    setGirando(false)
    setZona(null)
    setIndicador(null)
    setNuevo(null)
    setMarcando(false)
  }

  function alternar(tipo: TipoRiesgo) {
    setActivas((a) => (a.includes(tipo) ? a.filter((t) => t !== tipo) : [...a, tipo]))
  }

  return (
    <div className="mapa3d">
      <div className="mapa-barra">
        <strong>{ciudades[ciudad]}</strong>
        <span className="mapa-estado" role="status">
          <i aria-hidden="true" />
          {!conIon ? 'Vista plana · sin token de Cesium'
            : !verEdificios ? 'Edificios 3D ocultos'
            : estadoEdificios === 'cargados' ? 'Edificios 3D cargados'
            : estadoEdificios === 'error' ? 'No se pudieron cargar los edificios 3D'
            : 'Buscando edificios 3D en esta vista'}
        </span>
        {cota !== null && hayZonasInundacion && (
          <span className="mapa-estado mapa-estado-agua" aria-live="polite">
            <i aria-hidden="true" />
            Cota {cota.toFixed(1)} m · {inundadas === 1 ? '1 zona bajo el agua' : `${inundadas} zonas bajo el agua`}
          </span>
        )}
      </div>
      <TiempoEnMapa {...tiempo} />
      <EstacionesEnMapa {...estaciones} alUbicar={e=>{setAviso(e.codigo+': medición puntual. Consulta su fecha en el panel de estaciones.');void visor.current?.cesiumElement?.camera.flyTo({destination:Cartesian3.fromDegrees(e.lon,e.lat,2000),duration:1})}} />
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
          <legend>Análisis del terreno · no son incidentes actuales</legend>
          {(Object.keys(tiposRiesgo) as TipoRiesgo[]).map((tipo) => {
            const estado = capas[`${ciudad}/${tipo}`]
            const activa = activas.includes(tipo)
            let detalle = ''
            if (activa && estado === 'cargando') detalle = 'Cargando…'
            else if (activa && typeof estado === 'object' && 'error' in estado)
              detalle = estado.error
            else if (activa && typeof estado === 'object' && 'capa' in estado) {
              const n = estado.capa.features.length
              detalle = n === 0 ? 'Sin zonas cargadas' : n === 1 ? '1 zona' : n.toLocaleString('es-EC') + ' zonas'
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
        <fieldset className="mapa-capas"><legend>Estaciones, clima y edificios</legend>
          <label><input type="checkbox" checked={verEstaciones} onChange={e=>setVerEstaciones(e.target.checked)} /><span>Estaciones INAMHI</span></label>
          <label><input type="checkbox" checked={verTiempo} onChange={(e) => setVerTiempo(e.target.checked)} /><span>Nubes y lluvia modelada</span></label>
          {conIon && (
            <label>
              <input type="checkbox" checked={verEdificios} onChange={() => setVerEdificios((v) => !v)} />
              <span>Edificios 3D</span>
            </label>
          )}
        </fieldset>
        <ul className="mapa-leyenda" aria-label="Leyenda de niveles">
          {(Object.keys(coloresNivel) as Nivel[]).map((n) => (
            <li key={n}>
              <span style={{ background: coloresNivel[n] }} aria-hidden="true" />
              {nombresNivel[n]}
              {conteoNiveles[n] ? <b>{conteoNiveles[n]}</b> : null}
            </li>
          ))}
        </ul>
      </div>

      <div className="mapa-fuentes" aria-label="Disponibilidad y fuentes de las capas">
        {activas.map((tipo) => {
          const estado = capas[ciudad + '/' + tipo]
          if (typeof estado !== 'object' || !('capa' in estado)) return null
          const datos = estado.capa.features
          const fuentesDatos = [...new Set(datos.map((f) => f.properties.fuente || 'Fuente no documentada'))]
          const fecha = datos.reduce((max, f) => f.properties.actualizado_en > max ? f.properties.actualizado_en : max, '')
          return <article key={tipo}><strong>{tiposRiesgo[tipo]}</strong>
            {datos.length ? <><span>{datos.length.toLocaleString('es-EC')} zonas analizadas</span>{fuentesDatos.map((fuente) => <small key={fuente}>{fuente}. {alcanceCapa(fuente)}</small>)}<small>Última carga de capa: {formatearFecha(fecha)}. No es la hora de un incidente.</small></>
              : <small>Sin zonas cargadas en esta ciudad. No significa que no exista riesgo.</small>}
          </article>
        })}
        {activas.includes('socavon') && <article><strong>Deformación InSAR</strong><span>{hundimientos ? hundimientos.total.toLocaleString('es-EC') + ' indicadores disponibles' : errorHundimientos ? 'Servicio no disponible' : 'Consultando indicadores…'}</span>
          <small>{errorHundimientos || (hundimientos?.total === 0 ? 'Todavía no hay productos InSAR cargados para esta ciudad. El procesamiento satelital está pendiente; no se dibujan socavones inventados.' : 'Una deformación satelital no confirma un socavón. La lista de puntos tiene su propia fuente y fecha.')}</small>
          {hundimientos?.truncado && <small>Se muestran los 2.000 indicadores con mayor hundimiento estimado de {hundimientos.total.toLocaleString('es-EC')}.</small>}
        </article>}
      </div>
      <section className="incidentes-resumen" aria-label="Incidentes actuales"><div className="incidente-cabecera"><div><small>OBSERVACIONES Y SEGUIMIENTO</small><h3>Incidentes actuales reportados</h3></div><span className="incidente-insignia">Consulta del mapa cada minuto</span></div><p>Consulta inundaciones, socavones, deslaves y vías bloqueadas reportados. Cada punto conserva su evidencia y estado de revisión.</p><div className="reportes-controles">
        <fieldset><legend>Filtrar incidentes</legend>{Object.entries(categoriasReporte).map(([valor,nombre])=><label key={valor}><input type="checkbox" checked={categorias.includes(valor as CategoriaReporte)} onChange={()=>setCategorias(a=>a.includes(valor as CategoriaReporte)?a.filter(v=>v!==valor):[...a,valor as CategoriaReporte])} />{nombre}</label>)}</fieldset>
        <label><input type="checkbox" checked={verIncidentes} onChange={e=>{setVerIncidentes(e.target.checked);setSeleccionado(null)}} />Mostrar incidentes</label>
        <label><input type="checkbox" checked={soloRevisados} onChange={e=>{setSoloRevisados(e.target.checked);setSeleccionado(null)}} />Solo revisados por autoridad</label>
        <label><input type="checkbox" checked={incluirResueltos} onChange={e=>{setIncluirResueltos(e.target.checked);setPaginas(1);setSeleccionado(null);setReportes([])}} />Incluir resueltos</label>
        <label>Tipo de incidente<select value={tipoIncidente} onChange={e=>{setTipoIncidente(e.target.value as TipoRiesgo|'');setSeleccionado(null)}}><option value="">Todos los peligros</option>{Object.entries(tiposRiesgo).map(([v,n])=><option key={v} value={v}>{n}</option>)}</select></label>
        <button className="boton boton-principal" onClick={()=>{setMarcando(v=>!v);setNuevo(null)}}>{marcando?'Cancelar selección':'Marcar un lugar para reportar'}</button>
        <button className="enlace" disabled={cargandoReportes} onClick={()=>setRevision(v=>v+1)}>Actualizar puntos</button>
      </div>
      {oficiales.cargando&&<p role="status" className="mapa-nota">Consultando observaciones oficiales…</p>}
      {oficiales.error&&<p className="aviso" role="status">Fuente oficial no disponible: {oficiales.error}</p>}
      {oficiales.datos&&<p className="mapa-nota">SNGR CZ4: {oficiales.datos.estado_fuente==='sin_cobertura'?'esta fuente no cubre esta ciudad.':oficiales.datos.items.length+' observaciones de anegamiento o desbordamiento en los últimos siete días; su situación actual necesita comprobarse.'} {oficiales.datos.hay_mas?'La fuente devolvió una lista limitada a 100 observaciones. ':''}Consulta de la fuente: {formatearFecha(oficiales.datos.consultado_en)}. La ubicación y la precisión de fecha son las de la fuente original.</p>}
      {marcando && <p className="aviso" role="status">Pulsa sobre el terreno para ubicar el incidente. Después podrás completar y enviar el reporte.</p>}
      {errorReportes && <p className="error-formulario" role="alert">No se pudieron cargar los puntos. {errorReportes}</p>}
      {cargandoReportes && <p role="status">Consultando incidentes…</p>}
      {!cargandoReportes && !errorReportes && <p className="mapa-nota" role="status">{visibles.length} puntos visibles · {totalIncidentes} registros de seguimiento disponibles. {consultadoEn && <>Consulta al servidor: {formatearFecha(consultadoEn)}. </>}La hora de consulta no es la hora de observación.</p>}
      {!cargandoReportes && !errorReportes && !oficiales.cargando && visibles.length===0 && <p className="aviso">No hay incidentes que coincidan con estos filtros. Esto no confirma que no existan inundaciones o peligros en la ciudad.</p>}
      {hayMas && <button className="boton" disabled={cargandoReportes||paginas>=20} onClick={()=>setPaginas(p=>p+1)}>{paginas>=20?'Límite de 2.000 registros cargados':'Cargar más incidentes'}</button>}
      <small>Los incidentes sin resolver permanecen disponibles después de siete días. Sin una observación reciente se indica que necesitan actualización. Las solicitudes de ayuda no equivalen a un despacho de emergencias.</small>
      {sesion?.usuario.rol==='autoridad'&&<RegistrarFuenteIncidente sesion={sesion} ciudad={ciudad} punto={nuevo} alRegistrar={i=>{setSeleccionado(i);setRevision(r=>r+1)}}/>}
      </section>
      {ciudad==='santo-domingo'&&<ReferenciasSocavones/>}
      <div className="mapa-grid">
        <div
          ref={lienzo}
          className="mapa-lienzo"
          data-ruta-evacuacion={ruta?'calculada':'direccion'}
          data-cielo={verTiempo ? cielo : 'oculto'}
          data-indicadores-insar={indicadoresVisibles.length}
          role="region"
          aria-label={`Mapa 3D de ${ciudades[ciudad]}`}
        >
          <Viewer
            ref={visor}
            onClick={elegirPunto}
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
            onSelectedEntityChange={(e) => { setZona(leerZona(e)); const r=visibles.find(r=>e?.id===r.reporte_id); setSeleccionado(r??null); setIndicador(indicadoresVisibles.find((f) => e?.id === 'insar-' + f.properties.hundimiento_id) ?? null) }}
          >
            <CameraFlyTo key={`${ciudad}-${vistaCercana}`} once duration={2.5} {...vistaInicial} />
            {verTiempo && tiempo.datos && (cielo === 'lluvia' || cielo === 'nublado') && <>
              <NubeMeteorologica datos={tiempo.datos} llueve={cielo === 'lluvia'} />
              <Entity name="Símbolo meteorológico del centro urbano" position={Cartesian3.fromDegrees(tiempo.datos.lon, tiempo.datos.lat, ALTURA_SIMBOLO_METEO_M + 500)}
                label={{text: cielo === 'lluvia' ? 'Lluvia modelada · centro urbano' : 'Nubosidad modelada · centro urbano', font:'13px sans-serif', showBackground:true, disableDepthTestDistance: Number.POSITIVE_INFINITY}} />
              {cielo === 'lluvia' && <Entity name="Lluvia estimada, símbolo ilustrativo" position={Cartesian3.fromDegrees(tiempo.datos.lon, tiempo.datos.lat, ALTURA_SIMBOLO_METEO_M - 300)}
                billboard={{image:'/marcadores/lluvia.svg', width:46, height:55, disableDepthTestDistance:Number.POSITIVE_INFINITY}} />}
            </>}
            {verEstaciones && estaciones.datos?.estaciones.map(e=><Entity key={'estacion-'+e.id_estacion} id={'estacion-'+e.id_estacion} name={'Estación INAMHI '+e.codigo}
              position={Cartesian3.fromDegrees(e.lon,e.lat)} point={{pixelSize:10,color:lecturaReciente(e,estaciones.ahora)?Color.fromCssColorString('#286fbd'):Color.GRAY,outlineColor:Color.WHITE,outlineWidth:2,heightReference:HeightReference.CLAMP_TO_GROUND,disableDepthTestDistance:Number.POSITIVE_INFINITY}}
              label={{text:e.codigo+' · '+(lecturaReciente(e,estaciones.ahora)?e.mediciones[0].valor+' '+e.mediciones[0].unidad+(e.mediciones[0].tipo==='precipitacion'?' · acumulado horario':' · nivel en estación'):'sin lectura reciente'),font:'11px sans-serif',showBackground:true,pixelOffset:new Cartesian2(0,-20),heightReference:HeightReference.CLAMP_TO_GROUND,disableDepthTestDistance:Number.POSITIVE_INFINITY}}
              onClick={()=>setAviso(e.codigo+': '+(e.mediciones[0]?'Medición '+formatearFecha(e.mediciones[0].observado_en)+'. Consulta el panel de estaciones.':'Sin medición compatible disponible.'))} />)}
            {indicadoresVisibles.map((f) => <Entity key={f.properties.hundimiento_id} id={'insar-' + f.properties.hundimiento_id} name="Deformación InSAR · no confirma un socavón"
              position={Cartesian3.fromDegrees(f.geometry.coordinates[0], f.geometry.coordinates[1])}
              point={{pixelSize:7, color:Color.fromCssColorString('#ab6a2d'), outlineColor:Color.WHITE,outlineWidth:1,heightReference:HeightReference.CLAMP_TO_GROUND,disableDepthTestDistance:Number.POSITIVE_INFINITY}}
              onClick={() => { if (!marcando) { setIndicador(f); setSeleccionado(null); setZona(null) } }} />)}

            {activas.map((tipo) => {
              const estado = capas[`${ciudad}/${tipo}`]
              if (!estado || typeof estado !== 'object' || !('capa' in estado)) return null
              if (estado.capa.features.length > 1000) return <CapaTerreno key={ciudad + '/' + tipo} capa={estado.capa} cota={tipo === 'inundacion' ? cota : null} />
              return (
                <GeoJsonDataSource
                  key={`${ciudad}/${tipo}`}
                  data={estado.capa}
                  clampToGround
                  onLoad={(fuente) => {
                    fuentes.current.set(`${ciudad}/${tipo}`, fuente)
                    setCargadas((n) => n + 1)
                  }}
                />
              )
            })}
            {visibles.map(r=><Entity key={r.reporte_id} id={r.reporte_id} name={`${categoriasReporte[r.categoria]} · ${tiposRiesgo[r.tipo_riesgo]}`}
              position={Cartesian3.fromDegrees(r.lon,r.lat)}
              billboard={{image:'/marcadores/' + (r.categoria === 'peligro' ? r.tipo_riesgo : r.categoria) + '.svg',width:35,height:42,verticalOrigin:VerticalOrigin.BOTTOM,pixelOffset:new Cartesian2(0,-8),heightReference:HeightReference.CLAMP_TO_GROUND,disableDepthTestDistance:Number.POSITIVE_INFINITY}}
              point={{pixelSize: r.categoria==='ayuda'?19:15, color:Color.fromCssColorString(colorReporte(r)),outlineColor:Color.WHITE,outlineWidth:r.verificacion==='confirmado_autoridad'?3:1,heightReference:HeightReference.CLAMP_TO_GROUND,disableDepthTestDistance:Number.POSITIVE_INFINITY}}
              onClick={()=>{if(!marcando){setSeleccionado(r);setZona(null);setIndicador(null)}}} />)}
            {nuevo && <Entity name="Lugar seleccionado" position={Cartesian3.fromDegrees(nuevo.lon,nuevo.lat)} point={{pixelSize:20,color:Color.GOLD,outlineColor:Color.WHITE,outlineWidth:3,heightReference:HeightReference.CLAMP_TO_GROUND,disableDepthTestDistance:Number.POSITIVE_INFINITY}} />}
            {destino && <Entity name={`Punto seguro registrado: ${destino.nombre}`} position={Cartesian3.fromDegrees(destino.lon,destino.lat)} point={{pixelSize:19,color:Color.fromCssColorString('#47795f'),outlineColor:Color.WHITE,outlineWidth:3,heightReference:HeightReference.CLAMP_TO_GROUND,disableDepthTestDistance:Number.POSITIVE_INFINITY}} label={{text:destino.nombre,font:'14px sans-serif',pixelOffset:new Cartesian2(0,-22),heightReference:HeightReference.CLAMP_TO_GROUND,showBackground:true,disableDepthTestDistance:Number.POSITIVE_INFINITY}} />}
            {origen && destino && <>
              <Entity name="Punto consultado" position={Cartesian3.fromDegrees(origen.lon,origen.lat)} point={{pixelSize:13,color:Color.DODGERBLUE,outlineColor:Color.WHITE,outlineWidth:2,heightReference:HeightReference.CLAMP_TO_GROUND,disableDepthTestDistance:Number.POSITIVE_INFINITY}} />
              <Entity name={ruta?'Ruta orientativa calculada':AVISO_DIRECCION} polyline={{positions:Cartesian3.fromDegreesArray(ruta? ruta.geometry.coordinates.flat():[origen.lon,origen.lat,destino.lon,destino.lat]),width:4,clampToGround:true,material:ruta?Color.fromCssColorString('#39805b'):new PolylineDashMaterialProperty({color:Color.fromCssColorString('#bf8d3e'),dashLength:18})}} />
              <Entity position={Cartesian3.fromDegrees((origen.lon+destino.lon)/2,(origen.lat+destino.lat)/2,30)} label={{text:ruta?`${ruta.properties.distancia_m} m · Ruta orientativa, no verificada`:`${Math.round(distanciaHaversine(origen,destino))} m en línea recta\n${AVISO_DIRECCION}`,font:'12px sans-serif',pixelOffset:new Cartesian2(0,30),showBackground:true,disableDepthTestDistance:Number.POSITIVE_INFINITY}} />
            </>}
            {/* Sin capa de inundación cargada, el plano ilustrativo sigue mostrando el escenario. */}
            {escenario.verAgua && !hayZonasInundacion && (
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
          <div className="mapa-herramientas">
            {conIon && !destino && (
              <button type="button" onClick={() => { setGirando(false); setVistaAmplia((activa) => !activa) }}>
                {vistaAmplia ? 'Acercar a edificios' : 'Vista general'}
              </button>
            )}
            <button type="button" onClick={recentrar} title="Volver a la vista de la ciudad">⌖ Recentrar</button>
            <button type="button" aria-pressed={girando} onClick={() => setGirando((g) => !g)} title="Girar alrededor de la ciudad">
              ⟳ {girando ? 'Detener giro' : 'Girar'}
            </button>
            <button type="button" onClick={pantallaCompleta} title="Ver el mapa en pantalla completa">⛶ Pantalla completa</button>
          </div>
          {nuevo && <div className="mapa-zona"><strong>Lugar seleccionado</strong><span>{nuevo.lat.toFixed(6)}, {nuevo.lon.toFixed(6)}</span><button className="boton boton-principal" onClick={()=>onReportar(nuevo)}>Crear reporte aquí</button></div>}
          {seleccionado && <div className="mapa-zona"><strong>{seleccionado.lugar||tiposRiesgo[seleccionado.tipo_riesgo]}</strong><span>{verificacionIncidente(seleccionado)}</span><small>{situacionesIncidente[seleccionado.situacion]}{sinActualizacionReciente(seleccionado)?' · Necesita actualización':''}</small><small>Fecha declarada: {fechaObservacionIncidente(seleccionado)}</small><button className="enlace" onClick={()=>{const d=document.getElementById('detalle-incidente');d?.scrollIntoView({block:'center'});d?.focus({preventScroll:true})}}>Ver evidencia y seguimiento</button><button className="enlace" onClick={()=>setSeleccionado(null)}>Cerrar detalle</button></div>}
          {indicador && <div className="mapa-zona" role="status"><strong>Indicador de deformación InSAR</strong>
            <span>{indicador.properties.velocidad_mm_ano.toLocaleString('es-EC')} mm/año · No confirma un socavón</span>
            <small>Fuente: {indicador.properties.fuente || 'No documentada'}</small><small>Fecha declarada del producto: {formatearFecha(indicador.properties.medido_en)}</small>
            <button className="enlace" onClick={() => setIndicador(null)}>Cerrar indicador</button></div>}
          {zona && (
            <div className="mapa-zona" role="status">
              <span className={`nivel riesgo-${zona.nivel}`}>
                <span className="luz-nivel" aria-hidden="true" />
                {nombresNivel[zona.nivel]} · {tiposRiesgo[zona.tipo]}
              </span>
              <strong>{zona.nombre}</strong>
              {zona.fuente && <small>Fuente: {zona.fuente}</small>}
              <small>{alcanceCapa(zona.fuente)}</small>
              {zona.actualizado_en && <small>Carga de capa: {formatearFecha(zona.actualizado_en)}</small>}
            </div>
          )}
        </div>
        {consultaCiudad && destino ? <OrientacionEvacuacion consulta={consultaCiudad} ruta={ruta} cargandoRuta={calculo.cargando}/> : <p className="mapa-nota">Consulta tu ubicación en <a href="#inicio">Mi entorno</a> para ver la orientación al punto seguro registrado más cercano.</p>}
        <Pronostico ciudadInicial={ciudad} compacto />
        <Simulador ciudad={ciudad} escenario={escenario} onCambio={setEscenario} />
      </div>
      {seleccionado && <DetalleIncidente incidente={seleccionado} sesion={sesion} alActualizar={()=>setRevision(v=>v+1)} />}
      {indicadoresVisibles.length > 0 && <details className="insar-lista"><summary>Consultar indicadores InSAR ({indicadoresVisibles.length.toLocaleString('es-EC')})</summary><p>Los puntos muestran deformación estimada por radar; no son incidentes confirmados.</p>
        {indicadoresVisibles.slice(0, 20).map((f) => <button className="incidente-item" key={f.properties.hundimiento_id} onClick={() => { setIndicador(f); setSeleccionado(null); setZona(null); void visor.current?.cesiumElement?.camera.flyTo({destination:Cartesian3.fromDegrees(f.geometry.coordinates[0], f.geometry.coordinates[1],1800),duration:1.2}) }}>
          <span><strong>{f.properties.velocidad_mm_ano.toLocaleString('es-EC')} mm/año</strong><small>{f.properties.fuente || 'Fuente no documentada'} · {formatearFecha(f.properties.medido_en)}</small></span></button>)}
        {indicadoresVisibles.length > 20 && <small>Lista resumida a los 20 primeros; los demás puntos visibles se consultan en el mapa.</small>}
      </details>}
      {visibles.length > 0 && <div className="reportes-lista" aria-label="Lista de incidentes en el mapa">{visibles.map(r=><button key={r.reporte_id} className="incidente-item" onClick={()=>irAlReporte(r)}><i style={{background:colorReporte(r)}} /><span><strong>{r.lugar || (r.categoria==='peligro'?tiposRiesgo[r.tipo_riesgo]:categoriasReporte[r.categoria])}</strong><small>{tiposRiesgo[r.tipo_riesgo]} · Fecha declarada: {fechaObservacionIncidente(r)}</small><small>{verificacionIncidente(r)} · {situacionesIncidente[r.situacion]}{sinActualizacionReciente(r)?' · Necesita actualización':''}</small></span></button>)}</div>}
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
