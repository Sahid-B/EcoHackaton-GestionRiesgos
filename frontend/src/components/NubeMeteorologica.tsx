import { useEffect } from 'react'
import { useCesium } from 'resium'
import { Cartesian2, Cartesian3, CloudCollection, Color } from 'cesium'
import type { TiempoActual } from '../lib/api'
import { ALTURA_SIMBOLO_METEO_M } from '../lib/mapa-actual'

/** Una nube simbólica en el centro consultado: su tamaño y altura no son mediciones. */
export function NubeMeteorologica({ datos, llueve }: { datos: TiempoActual; llueve: boolean }) {
  const { viewer } = useCesium()
  useEffect(() => {
    if (!viewer || viewer.isDestroyed()) return
    const nubes = viewer.scene.primitives.add(new CloudCollection()) as CloudCollection
    nubes.add({ position: Cartesian3.fromDegrees(datos.lon, datos.lat, ALTURA_SIMBOLO_METEO_M),
      scale: new Cartesian2(1900, 900), maximumSize: new Cartesian3(26, 14, 18),
      slice: 0.45, brightness: llueve ? 0.65 : 0.95, color: Color.WHITE })
    viewer.scene.requestRender()
    return () => { if (!viewer.isDestroyed()) viewer.scene.primitives.remove(nubes) }
  }, [viewer, datos.lat, datos.lon, llueve])
  return null
}
