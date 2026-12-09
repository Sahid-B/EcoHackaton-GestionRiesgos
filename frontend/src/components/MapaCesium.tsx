import { useMemo } from 'react'
import {
  Cartesian3,
  Color,
  ColorMaterialProperty,
  Ion,
  IonResource,
  createWorldTerrainAsync,
} from 'cesium'
import {
  CameraFlyTo,
  Cesium3DTileset,
  Entity,
  GeoJsonDataSource,
  Viewer,
} from 'resium'
import { centrosCiudades, type Ciudad } from '../lib/api'
import {
  ciudades,
  type GeoJsonFeatureCollection,
  type TipoCapa,
} from '../lib/riesgo'

const token = import.meta.env.VITE_CESIUM_ION_TOKEN?.trim() ?? ''
if (token) Ion.defaultAccessToken = token

const colores: Record<TipoCapa, string> = {
  inundacion: '#3f8ca8',
  socavon: '#a26b22',
  deslave: '#8a5f46',
}

const zoomPorCiudad: Record<Ciudad, number> = {
  guayaquil: 18_000,
  'santo-domingo': 15_000,
  esmeraldas: 16_000,
  'san-vicente': 14_000,
  babahoyo: 15_000,
}

export function MapaCesium({
  ciudad,
  capas,
  visibles,
  edificios,
  alturaAgua,
  onError,
}: {
  ciudad: Ciudad
  capas: Partial<Record<TipoCapa, GeoJsonFeatureCollection>>
  visibles: Record<TipoCapa, boolean>
  edificios: boolean
  alturaAgua: number
  onError: (mensaje: string) => void
}) {
  const centro = centrosCiudades[ciudad]
  const terreno = useMemo(
    () =>
      createWorldTerrainAsync({
        requestWaterMask: true,
        requestVertexNormals: true,
      }),
    [],
  )
  const edificiosUrl = useMemo(() => IonResource.fromAssetId(96188), [])
  const aguaPosiciones = useMemo(() => {
    const deltaLon = 0.045
    const deltaLat = 0.035
    return Cartesian3.fromDegreesArray([
      centro.lon - deltaLon,
      centro.lat - deltaLat,
      centro.lon + deltaLon,
      centro.lat - deltaLat,
      centro.lon + deltaLon,
      centro.lat + deltaLat,
      centro.lon - deltaLon,
      centro.lat + deltaLat,
    ])
  }, [centro.lat, centro.lon])
  const aguaMaterial = useMemo(
    () =>
      new ColorMaterialProperty(
        Color.fromCssColorString('#3f9db8').withAlpha(0.48),
      ),
    [],
  )

  return (
    <Viewer
      className="visor-cesium"
      style={{ width: '100%', height: '100%' }}
      terrainProvider={terreno}
      animation={false}
      baseLayerPicker={false}
      fullscreenButton={false}
      geocoder={false}
      homeButton={false}
      infoBox={false}
      navigationHelpButton={false}
      sceneModePicker={false}
      selectionIndicator={false}
      timeline={false}
    >
      <CameraFlyTo
        key={ciudad}
        destination={Cartesian3.fromDegrees(
          centro.lon,
          centro.lat,
          zoomPorCiudad[ciudad],
        )}
        orientation={{ heading: 0, pitch: -0.82, roll: 0 }}
        duration={1.4}
      />
      {edificios && (
        <Cesium3DTileset
          url={edificiosUrl}
          maximumScreenSpaceError={8}
          onError={() => onError('No se pudieron cargar los edificios OSM.')}
        />
      )}
      {(Object.keys(colores) as TipoCapa[]).map((tipo) => {
        const capa = capas[tipo]
        return capa && visibles[tipo] ? (
          <GeoJsonDataSource
            key={`${ciudad}-${tipo}`}
            name={`${ciudades[ciudad]} · ${tipo}`}
            data={capa as never}
            clampToGround
            show
            stroke={Color.fromCssColorString(colores[tipo])}
            strokeWidth={3}
            fill={Color.fromCssColorString(colores[tipo]).withAlpha(0.3)}
          />
        ) : null
      })}
      <Entity
        name={`Simulación de agua en ${ciudades[ciudad]}`}
        polygon={{
          hierarchy: aguaPosiciones,
          material: aguaMaterial,
          height: alturaAgua * 8,
          extrudedHeight: alturaAgua * 8 + 0.25,
          outline: true,
          outlineColor: Color.fromCssColorString('#3f9db8'),
        }}
      />
    </Viewer>
  )
}
