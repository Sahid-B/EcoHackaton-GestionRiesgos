import { useEffect, useRef, useState } from 'react'
import {
  ArcGisMapServerImageryProvider,
  BoundingSphere,
  CallbackPositionProperty,
  Cartesian2,
  Cartesian3,
  Color,
  ColorMaterialProperty,
  DistanceDisplayCondition,
  EllipsoidTerrainProvider,
  HeadingPitchRange,
  HeightReference,
  ImageryLayer,
  LabelStyle,
  OpenStreetMapImageryProvider,
  PolygonHierarchy,
  PolylineDashMaterialProperty,
  PolylineOutlineMaterialProperty,
  Viewer,
} from 'cesium'
import 'cesium/Build/Cesium/Widgets/widgets.css'
import {
  coloresTerritorio,
  prepararRecorrido,
  type CiudadTerritorial,
  type RutaTerritorial,
} from '../../lib/territorio-cuantico'

const SATELITE =
  'https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer'
function pin(color: string, refugio = false) {
  const figura = refugio
    ? '<path d="m13 22 11-9 11 9v12H13z" fill="none" stroke="#102e30" stroke-width="2.4"/><path d="m19 26 4 4 6-8" fill="none" stroke="#102e30" stroke-width="2.4"/>'
    : '<circle cx="24" cy="19" r="4" fill="#102e30"/><path d="M17 32v-4a7 7 0 0 1 14 0v4" fill="#102e30"/>'
  return `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 58"><path d="M24 56 8 35A23 23 0 1 1 40 35Z" fill="${color}" stroke="#fff" stroke-width="2"/>${figura}</svg>`)}`
}

export default function MapaCuanticoReal({
  ciudad,
  rutas,
  seleccionado,
  satelite,
  movimiento,
  encuadre,
  alElegirBarrio,
}: {
  ciudad: CiudadTerritorial
  rutas: RutaTerritorial[]
  seleccionado: number | null
  satelite: boolean
  movimiento: boolean
  encuadre: number
  alElegirBarrio: (barrio: number) => void
}) {
  const contenedor = useRef<HTMLDivElement>(null)
  const visor = useRef<Viewer | null>(null)
  const elegirBarrio = useRef(alElegirBarrio)
  elegirBarrio.current = alElegirBarrio
  const [estado, setEstado] = useState('Cargando el mapa…')
  const [error, setError] = useState(false)
  const [revision, setRevision] = useState(0)
  const [listo, setListo] = useState(false)
  const [cargando, setCargando] = useState(false)

  useEffect(() => {
    if (!contenedor.current) return
    let v: Viewer
    try {
      v = new Viewer(contenedor.current, {
        baseLayer: false,
        terrainProvider: new EllipsoidTerrainProvider(),
        animation: false,
        timeline: false,
        baseLayerPicker: false,
        geocoder: false,
        homeButton: false,
        sceneModePicker: false,
        navigationHelpButton: false,
        fullscreenButton: false,
        infoBox: false,
        selectionIndicator: false,
        scene3DOnly: true,
        requestRenderMode: true,
        maximumRenderTimeChange: Number.POSITIVE_INFINITY,
      })
      v.scene.globe.baseColor = Color.fromCssColorString('#183a39')
      v.scene.backgroundColor = Color.fromCssColorString('#081f29')
      v.scene.screenSpaceCameraController.enableTilt = false
      v.scene.screenSpaceCameraController.minimumZoomDistance = 80
      v.scene.globe.depthTestAgainstTerrain = false
      v.resolutionScale = Math.min(window.devicePixelRatio || 1, 1.5)
      visor.current = v
      v.selectedEntityChanged.addEventListener(entidad => {
        const id = /^barrio-([0-2])$/.exec(entidad?.id ?? '')
        if (id) elegirBarrio.current(Number(id[1]))
      })
      setListo(true)
    } catch {
      setError(true)
      setEstado(
        'Este navegador no pudo abrir el mapa 3D. Puedes consultar los lugares y recorridos en la lista.',
      )
      return
    }
    return () => {
      visor.current = null
      if (!v.isDestroyed()) v.destroy()
    }
  }, [revision])

  useEffect(() => {
    if (!movimiento || !listo) return
    const timer = window.setInterval(() => {
      const v = visor.current
      const rect = contenedor.current?.getBoundingClientRect()
      if (v && !v.isDestroyed() && document.visibilityState === 'visible' && rect && rect.bottom > 0 && rect.top < window.innerHeight) v.scene.requestRender()
    }, 80)
    return () => window.clearInterval(timer)
  }, [movimiento, listo])

  useEffect(() => {
    const v = visor.current
    if (!v || v.isDestroyed()) return
    let vigente = true
    setError(false)
    setCargando(true)
    setEstado(
      satelite
        ? 'Cargando imágenes satelitales…'
        : 'Cargando calles de OpenStreetMap…',
    )
    const proveedor = satelite
      ? ArcGisMapServerImageryProvider.fromUrl(SATELITE, {
          enablePickFeatures: false,
        })
      : Promise.resolve(
          new OpenStreetMapImageryProvider({
            url: 'https://tile.openstreetmap.org/',
          }),
        )
    void proveedor
      .then((p) => {
        if (!vigente || v.isDestroyed()) return
        v.imageryLayers.removeAll()
        const capa = new ImageryLayer(p)
        v.imageryLayers.add(capa)
        capa.brightness = satelite ? 1.12 : 0.85
        capa.saturation = satelite ? 0.82 : 0.65
        p.errorEvent.addEventListener(() => {
          if (!vigente) return
          setError(true)
          setEstado(
            'No se pudieron cargar algunas imágenes. Reintenta o cambia a Calles.',
          )
        })
        setEstado(
          satelite
            ? 'Imagen satelital · Esri World Imagery'
            : 'Calles · OpenStreetMap',
        )
        setCargando(false)
      })
      .catch(() => {
        if (vigente) {
          setCargando(false)
          setError(true)
          setEstado(
            'El proveedor del mapa no respondió. Reintenta o cambia a Calles.',
          )
        }
      })
    return () => {
      vigente = false
    }
  }, [satelite, listo, revision])

  useEffect(() => {
    const v = visor.current
    if (!v || v.isDestroyed()) return
    v.entities.removeAll()
    const activa = (i: number) => seleccionado === null || seleccionado === i
    const etiqueta = (text: string, color: Color, offset = -62) => ({
      text,
      font: '600 13px sans-serif',
      style: LabelStyle.FILL_AND_OUTLINE,
      fillColor: color,
      outlineColor: Color.fromCssColorString('#061b24'),
      outlineWidth: 4,
      showBackground: true,
      backgroundColor: Color.fromCssColorString('#092831').withAlpha(0.85),
      backgroundPadding: new Cartesian2(9, 6),
      pixelOffset: new Cartesian2(0, offset),
      heightReference: HeightReference.CLAMP_TO_GROUND,
      disableDepthTestDistance: Number.POSITIVE_INFINITY,
      distanceDisplayCondition: new DistanceDisplayCondition(0, 70000),
    })
    for (const [i, b] of ciudad.barrios.entries()) {
      const color = Color.fromCssColorString(coloresTerritorio[i])
      v.entities.add({
        id: `barrio-${i}`,
        name: b.nombre,
        position: Cartesian3.fromDegrees(b.lon, b.lat),
        billboard: {
          image: pin(coloresTerritorio[i]),
          width: activa(i) ? 33 : 26,
          height: activa(i) ? 40 : 31,
          pixelOffset: new Cartesian2(0, -18),
          heightReference: HeightReference.CLAMP_TO_GROUND,
          disableDepthTestDistance: Number.POSITIVE_INFINITY,
        },
        label: etiqueta(
          b.nombre.replace(' · ', '\n'),
          color,
          seleccionado === i ? -74 : -63,
        ),
      })
      if (b.poligono) {
        const [exterior, ...huecos] = b.poligono.coordinates
        v.entities.add({
          polygon: {
            hierarchy: new PolygonHierarchy(
              Cartesian3.fromDegreesArray(exterior.flat()),
              huecos.map(
                (h) =>
                  new PolygonHierarchy(Cartesian3.fromDegreesArray(h.flat())),
              ),
            ),
            material: new ColorMaterialProperty(
              color.withAlpha(activa(i) ? 0.23 : 0.07),
            ),
            outline: true,
            outlineColor: color.withAlpha(0.9),
          },
        })
      }
    }
    ciudad.refugios.forEach((r, j) => {
      v.entities.add({
        id: `refugio-${j}`,
        name: r.nombre,
        position: Cartesian3.fromDegrees(r.lon, r.lat),
        billboard: {
          image: pin('#b4f4c7', true),
          width: 36,
          height: 44,
          pixelOffset: new Cartesian2(0, -20),
          heightReference: HeightReference.CLAMP_TO_GROUND,
          disableDepthTestDistance: Number.POSITIVE_INFINITY,
        },
        label: etiqueta(
          r.nombre.replace(' · ', '\n'),
          Color.fromCssColorString('#c7f9d8'),
          24,
        ),
      })
    })
    const inicio = performance.now()
    for (const r of rutas) {
      const visible = activa(r.barrio)
      const color = Color.fromCssColorString(
        coloresTerritorio[r.barrio],
      ).withAlpha(visible ? 1 : 0.2)
      v.entities.add({
        name: `Recorrido de ${ciudad.barrios[r.barrio].nombre}`,
        polyline: {
          positions: Cartesian3.fromDegreesArray(r.geometry.coordinates.flat()),
          width: visible ? 7 : 3,
          clampToGround: true,
          material: new PolylineOutlineMaterialProperty({
            color,
            outlineWidth: visible ? 1.6 : 0,
            outlineColor: Color.fromCssColorString('#0b2831').withAlpha(0.8),
          }),
        },
      })
      // Los accesos entre centro de referencia y red se distinguen de las calles calculadas.
      const origen = ciudad.barrios[r.barrio],
        destino = ciudad.refugios[r.refugio]
      const extremos = [origen, destino]
      extremos.forEach((p, k) => {
        if (r.accesos_m[k] < 4) return
        v.entities.add({
          name: 'Acceso aproximado, no verificado',
          polyline: {
            positions: Cartesian3.fromDegreesArray([
              p.lon,
              p.lat,
              ...r.extremos_red[k],
            ]),
            width: 2,
            clampToGround: true,
            material: new PolylineDashMaterialProperty({
              color: color.withAlpha(0.6),
              dashLength: 10,
            }),
          },
        })
      })
      if (visible && movimiento) {
        const punto = prepararRecorrido(r.geometry.coordinates)
        v.entities.add({
          position: new CallbackPositionProperty(() => {
            const p = punto(
              ((performance.now() - inicio) / 13000 + r.barrio / 3) % 1,
            )
            return Cartesian3.fromDegrees(p[0], p[1], 4)
          }, false),
          point: {
            pixelSize: 9,
            color: Color.WHITE,
            outlineColor: color,
            outlineWidth: 3,
            disableDepthTestDistance: Number.POSITIVE_INFINITY,
          },
        })
      }
    }
    v.scene.requestRender()
  }, [ciudad, rutas, seleccionado, movimiento, listo])

  useEffect(() => {
    const v = visor.current
    if (!v || v.isDestroyed()) return
    const lineas = rutas.filter(
      (r) => seleccionado === null || r.barrio === seleccionado,
    )
    const coordenadas = lineas.flatMap((r) => r.geometry.coordinates)
    if (!coordenadas.length)
      coordenadas.push(...ciudad.barrios.map((b) => [b.lon, b.lat]))
    const esfera = BoundingSphere.fromPoints(
      coordenadas.map((p) => Cartesian3.fromDegrees(p[0], p[1])),
    )
    v.camera.flyToBoundingSphere(esfera, {
      duration: movimiento ? 1.6 : 0,
      offset: new HeadingPitchRange(
        0,
        -Math.PI * 0.43,
        Math.max(1300, esfera.radius * 3.3),
      ),
    })
  }, [ciudad, seleccionado, encuadre, listo])

  return (
    <div className="qt-mapa-real" data-testid="mapa-territorial">
      <div
        ref={contenedor}
        className="qt-cesium"
        aria-label={`Mapa ${satelite ? 'satelital' : 'de calles'} de ${ciudad.nombre}`}
        role="region"
      />
      <div
        className={`qt-mapa-estado ${error ? 'qt-mapa-error' : ''}`}
        role="status"
      >
        {cargando && <span className="qt-spinner" />} {estado}
        {error && (
          <button
            onClick={() => {
              setListo(false)
              setRevision((x) => x + 1)
            }}
          >
            Reintentar mapa
          </button>
        )}
      </div>
      <div className="qt-zoom" aria-label="Acercamiento del mapa">
        <button
          aria-label="Acercar mapa"
          onClick={() =>
            visor.current?.camera.zoomIn(
              visor.current.camera.positionCartographic.height * 0.35,
            )
          }
        >
          +
        </button>
        <button
          aria-label="Alejar mapa"
          onClick={() =>
            visor.current?.camera.zoomOut(
              visor.current.camera.positionCartographic.height * 0.35,
            )
          }
        >
          −
        </button>
      </div>
    </div>
  )
}
