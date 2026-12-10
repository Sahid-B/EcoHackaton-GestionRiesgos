import { useEffect, useRef, useState } from 'react'
import { useCesium } from 'resium'
import { Cartesian3, ClassificationType, Color, ColorGeometryInstanceAttribute, GeometryInstance,
  GroundPrimitive, PerInstanceColorAppearance, PolygonGeometry, PolygonHierarchy } from 'cesium'
import type { Capa, Nivel } from '../lib/api'

const colores: Record<Nivel, string> = { verde:'#547552', amarillo:'#c9a227', naranja:'#d9822b', rojo:'#c0392b' }
const cotas: Record<Nivel, number> = { verde:Infinity, amarillo:3, naranja:2, rojo:1 }
/** Dibuja miles de polígonos en un lote GPU, sin crear una Entity por cada píxel del DEM. */
export function CapaTerreno({ capa, cota }: { capa: Capa; cota: number | null }) {
  const { scene } = useCesium()
  const [listo, setListo] = useState(false)
  const lote = useRef<{ primitiva: GroundPrimitive; ids: { id: object; nivel: Nivel }[] } | null>(null)
  useEffect(() => {
    if (!scene || scene.isDestroyed()) return
    setListo(false)
    const ids: { id: object; nivel: Nivel }[] = []
    const geometrias: GeometryInstance[] = []
    const anillo = (p: number[][]) => Cartesian3.fromDegreesArray(p.flatMap(([lon, lat]) => [lon, lat]))
    for (const f of capa.features) {
      const poligonos = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates
      for (const p of poligonos) {
        if (!p[0] || p[0].length < 4) continue
        const id = { capaTerreno: true, properties: f.properties }
        ids.push({ id, nivel:f.properties.nivel })
        geometrias.push(new GeometryInstance({ id,
          geometry: new PolygonGeometry({ polygonHierarchy: new PolygonHierarchy(anillo(p[0]), p.slice(1).map((h) => new PolygonHierarchy(anillo(h)))), vertexFormat: PerInstanceColorAppearance.VERTEX_FORMAT }),
          attributes: { color: ColorGeometryInstanceAttribute.fromColor(Color.fromCssColorString(colores[f.properties.nivel]).withAlpha(.55)) },
        }))
      }
    }
    if (!geometrias.length) return
    const primitiva = scene.primitives.add(new GroundPrimitive({ geometryInstances:geometrias,
      classificationType:ClassificationType.TERRAIN, appearance:new PerInstanceColorAppearance({ flat:true, translucent:true }), asynchronous:true })) as GroundPrimitive
    lote.current = { primitiva, ids }
    return () => { lote.current = null; if (!scene.isDestroyed()) scene.primitives.remove(primitiva) }
  }, [scene, capa])
  useEffect(() => {
    if (!scene || scene.isDestroyed()) return
    let quitar: (() => void) | undefined
    const pintar = () => {
      const datos = lote.current
      if (!datos?.primitiva.ready || datos.primitiva.isDestroyed()) return
      for (const { id, nivel } of datos.ids) {
        const bajoAgua = cota !== null && cota >= cotas[nivel]
        const color = Color.fromCssColorString(bajoAgua ? '#1f78b4' : colores[nivel]).withAlpha(bajoAgua ? .75 : .55)
        datos.primitiva.getGeometryInstanceAttributes(id).color = ColorGeometryInstanceAttribute.toValue(color)
      }
      setListo(true)
      quitar?.(); quitar = undefined
    }
    quitar = scene.postRender.addEventListener(pintar)
    scene.requestRender()
    return () => quitar?.()
  }, [scene, capa, cota])
  return <span className="sr-only" role="status" data-testid={'capa-lote-' + capa.features[0]?.properties.tipo_riesgo} data-estado={listo ? 'lista' : 'preparando'}>{listo ? 'Capa de terreno lista' : 'Preparando la capa de terreno'}</span>
}
