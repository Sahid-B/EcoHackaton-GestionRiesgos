import { useEffect, useRef, useState } from 'react'
import { CameraFlyTo, Entity, GeoJsonDataSource, Viewer, type CesiumComponentRef } from 'resium'
import {
  Cartesian3,
  Cartographic,
  HeightReference,
  Cartesian2,
  Color,
  ColorMaterialProperty,
  PolylineDashMaterialProperty,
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
  ciudadMasCercana,
  obtenerCapa,
  obtenerReportesMapa,
  categoriasReporte,
  type CategoriaReporte,
  type PuntoReporte,
  tiposRiesgo,
  type Capa,
  type Ciudad,
  type Nivel,
  type TipoRiesgo,
} from '../lib/api'
import { Pronostico } from './Pronostico'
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

export default function Mapa3D({ ciudadInicial, onReportar, consulta }: { ciudadInicial: Ciudad; onReportar: (punto:{lat:number;lon:number})=>void; consulta?: ConsultaGuardada }) {
  const [reportes, setReportes] = useState<PuntoReporte[]>([])
  const [errorReportes, setErrorReportes] = useState('')
  const [cargandoReportes, setCargandoReportes] = useState(false)
  const [hayMas, setHayMas] = useState(false)
  const [revision, setRevision] = useState(0)
  const [categorias, setCategorias] = useState<CategoriaReporte[]>(['peligro','via_bloqueada','ayuda'])
  const [seleccionado, setSeleccionado] = useState<PuntoReporte | null>(null)
  const [marcando, setMarcando] = useState(false)
  const [nuevo, setNuevo] = useState<{lat:number;lon:number} | null>(null)
  const visor = useRef<CesiumComponentRef<VisorCesium>>(null)
  const [ciudad, setCiudad] = useState<Ciudad>(ciudadInicial)
  const [activas, setActivas] = useState<TipoRiesgo[]>(['inundacion'])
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

  useEffect(() => {
    let vivo=true; setCargandoReportes(true); setErrorReportes(''); setSeleccionado(null)
    obtenerReportesMapa(ciudad).then(d=>{if(vivo){setReportes(d.items);setHayMas(d.hay_mas)}})
      .catch(e=>{if(vivo){setReportes([]);setErrorReportes(e.message)}})
      .finally(()=>{if(vivo)setCargandoReportes(false)})
    return ()=>{vivo=false}
  }, [ciudad,revision])
  useEffect(()=>{ const id=setInterval(()=>setRevision(v=>v+1),60000);return()=>clearInterval(id) },[])
  function elegirPunto(e: {position?: Cartesian2}) {
    if (!marcando || !e.position) return
    const v=visor.current?.cesiumElement
    if (!v) return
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
  const visibles=reportes.filter(r=>categorias.includes(r.categoria))
  const colorReporte=(r:PuntoReporte)=> r.categoria==='ayuda'?'#8054b0':r.categoria==='via_bloqueada'?'#bd3e38':r.tipo_riesgo==='socavon'?'#a86b22':r.tipo_riesgo==='deslave'?'#91543a':'#317f9f'
  function irAlReporte(r:PuntoReporte) {
    setSeleccionado(r);setZona(null)
    void visor.current?.cesiumElement?.camera.flyTo({destination:Cartesian3.fromDegrees(r.lon,r.lat,1800),duration:1.2})
  }
  function elegirCiudad(c: Ciudad) {
    setCiudad(c)
    setZona(null)
    setNuevo(null)
    setMarcando(false)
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

      <div className="reportes-controles">
        <fieldset><legend>Reportes ciudadanos · últimos 7 días</legend>{Object.entries(categoriasReporte).map(([valor,nombre])=><label key={valor}><input type="checkbox" checked={categorias.includes(valor as CategoriaReporte)} onChange={()=>setCategorias(a=>a.includes(valor as CategoriaReporte)?a.filter(v=>v!==valor):[...a,valor as CategoriaReporte])} />{nombre}</label>)}</fieldset>
        <button className="boton boton-principal" onClick={()=>{setMarcando(v=>!v);setNuevo(null)}}>{marcando?'Cancelar selección':'Marcar un lugar para reportar'}</button>
        <button className="enlace" disabled={cargandoReportes} onClick={()=>setRevision(v=>v+1)}>Actualizar puntos</button>
      </div>
      {marcando && <p className="aviso" role="status">Pulsa sobre el terreno para ubicar el incidente. Después podrás completar y enviar el reporte.</p>}
      {errorReportes && <p className="error-formulario" role="alert">No se pudieron cargar los puntos. {errorReportes}</p>}
      {cargandoReportes && <p role="status">Cargando reportes ciudadanos…</p>}
      {!cargandoReportes && !errorReportes && <p className="mapa-nota">{visibles.length} reportes visibles. {hayMas?'Se muestran como máximo los 100 más recientes. ':''}Un reporte pendiente aún no está verificado. Las solicitudes de ayuda no equivalen a un despacho de emergencias.</p>}
      <div className="mapa-grid">
        <div
          className="mapa-lienzo"
          data-ruta-evacuacion={ruta?'calculada':'direccion'}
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
            onSelectedEntityChange={(e) => { setZona(leerZona(e)); const r=visibles.find(r=>e?.id===r.reporte_id); setSeleccionado(r??null) }}
          >
            {/* Vista inclinada desde el sur para que se aprecie el relieve. */}
            <CameraFlyTo
              key={ciudad}
              once
              duration={2.5}
              destination={Cartesian3.fromDegrees(
                foco.lon,
                foco.lat - (origen&&destino ? 0.015 : 0.07),
                origen&&destino ? Math.max(1800,distanciaHaversine(origen,destino)*3) : 6500,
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
            {visibles.map(r=><Entity key={r.reporte_id} id={r.reporte_id} name={`${categoriasReporte[r.categoria]} · ${tiposRiesgo[r.tipo_riesgo]}`}
              position={Cartesian3.fromDegrees(r.lon,r.lat)}
              point={{pixelSize: r.categoria==='ayuda'?19:15, color:Color.fromCssColorString(colorReporte(r)),outlineColor:Color.WHITE,outlineWidth:r.estado==='confirmado'?3:1,heightReference:HeightReference.CLAMP_TO_GROUND,disableDepthTestDistance:Number.POSITIVE_INFINITY}}
              onClick={()=>{if(!marcando){setSeleccionado(r);setZona(null)}}} />)}
            {nuevo && <Entity name="Lugar seleccionado" position={Cartesian3.fromDegrees(nuevo.lon,nuevo.lat)} point={{pixelSize:20,color:Color.GOLD,outlineColor:Color.WHITE,outlineWidth:3,heightReference:HeightReference.CLAMP_TO_GROUND,disableDepthTestDistance:Number.POSITIVE_INFINITY}} />}
            {destino && <Entity name={`Punto seguro registrado: ${destino.nombre}`} position={Cartesian3.fromDegrees(destino.lon,destino.lat)} point={{pixelSize:19,color:Color.fromCssColorString('#47795f'),outlineColor:Color.WHITE,outlineWidth:3,heightReference:HeightReference.CLAMP_TO_GROUND,disableDepthTestDistance:Number.POSITIVE_INFINITY}} label={{text:destino.nombre,font:'14px sans-serif',pixelOffset:new Cartesian2(0,-22),heightReference:HeightReference.CLAMP_TO_GROUND,showBackground:true,disableDepthTestDistance:Number.POSITIVE_INFINITY}} />}
            {origen && destino && <>
              <Entity name="Punto consultado" position={Cartesian3.fromDegrees(origen.lon,origen.lat)} point={{pixelSize:13,color:Color.DODGERBLUE,outlineColor:Color.WHITE,outlineWidth:2,heightReference:HeightReference.CLAMP_TO_GROUND,disableDepthTestDistance:Number.POSITIVE_INFINITY}} />
              <Entity name={ruta?'Ruta orientativa calculada':AVISO_DIRECCION} polyline={{positions:Cartesian3.fromDegreesArray(ruta? ruta.geometry.coordinates.flat():[origen.lon,origen.lat,destino.lon,destino.lat]),width:4,clampToGround:true,material:ruta?Color.fromCssColorString('#39805b'):new PolylineDashMaterialProperty({color:Color.fromCssColorString('#bf8d3e'),dashLength:18})}} />
              <Entity position={Cartesian3.fromDegrees((origen.lon+destino.lon)/2,(origen.lat+destino.lat)/2,30)} label={{text:ruta?`${ruta.properties.distancia_m} m · Ruta orientativa, no verificada`:`${Math.round(distanciaHaversine(origen,destino))} m en línea recta\n${AVISO_DIRECCION}`,font:'12px sans-serif',pixelOffset:new Cartesian2(0,30),showBackground:true,disableDepthTestDistance:Number.POSITIVE_INFINITY}} />
            </>}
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
          {nuevo && <div className="mapa-zona"><strong>Lugar seleccionado</strong><span>{nuevo.lat.toFixed(6)}, {nuevo.lon.toFixed(6)}</span><button className="boton boton-principal" onClick={()=>onReportar(nuevo)}>Crear reporte aquí</button></div>}
          {seleccionado && <div className="mapa-zona"><strong>{categoriasReporte[seleccionado.categoria]}</strong><span>{tiposRiesgo[seleccionado.tipo_riesgo]} · {seleccionado.estado==='confirmado'?'Confirmado':'Pendiente de revisión'}</span><small>Reportado {formatearFecha(seleccionado.creado_en)}</small><small>{seleccionado.lat.toFixed(6)}, {seleccionado.lon.toFixed(6)}</small><button className="enlace" onClick={()=>setSeleccionado(null)}>Cerrar detalle</button></div>}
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
        {consultaCiudad && destino ? <OrientacionEvacuacion consulta={consultaCiudad} ruta={ruta} cargandoRuta={calculo.cargando}/> : <p className="mapa-nota">Consulta tu ubicación en <a href="#inicio">Mi entorno</a> para ver la orientación al punto seguro registrado más cercano.</p>}
        <Pronostico ciudadInicial={ciudad} compacto />
        <Simulador ciudad={ciudad} escenario={escenario} onCambio={setEscenario} />
      </div>
      {visibles.length > 0 && <div className="reportes-lista" aria-label="Lista de incidentes en el mapa">{visibles.map(r=><button key={r.reporte_id} className="incidente-item" onClick={()=>irAlReporte(r)}><i style={{background:colorReporte(r)}} /><span><strong>{r.categoria==='peligro'?tiposRiesgo[r.tipo_riesgo]:categoriasReporte[r.categoria]}</strong><small>{r.estado==='confirmado'?'Confirmado':'Pendiente de revisión'} · {formatearFecha(r.creado_en)}</small></span></button>)}</div>}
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
