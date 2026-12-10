import { describe, expect, it } from 'vitest'
import evidenciaAntigua from '../../../docs/evidencias/cuantico-ibm.json'
import pruebas from '../../../docs/evidencias/cuantico-territorio-simulador.json'
import {
  catalogoTerritorial,
  ocupacionTerritorial,
  prepararRecorrido,
  rutasDelResultado,
  rutasMasCercanas,
} from './territorio-cuantico'
import type { ResultadoCuantico } from './cuantico'
import type { Ciudad } from './api'

describe('rutas y evidencia geográfica', () => {
  it.each(Object.keys(catalogoTerritorial.ciudades) as Ciudad[])(
    '%s selecciona el sitio más cercano sobre la misma red usada por Qiskit',
    (id) => {
      const c = catalogoTerritorial.ciudades[id]
      const elegidas = rutasMasCercanas(c)
      expect(elegidas).toHaveLength(3)
      for (const r of elegidas)
        expect(r.distancia_m).toBe(
          Math.min(
            ...c.rutas
              .filter((x) => x.barrio === r.barrio)
              .map((x) => x.distancia_m),
          ),
        )
      const resultado = pruebas[id] as ResultadoCuantico
      const rutas = rutasDelResultado(c, resultado)
      expect(rutas).toHaveLength(3)
      expect(ocupacionTerritorial(c, rutas)).toEqual(
        resultado.cuantica?.ocupacion,
      )
      expect(
        rutas.reduce(
          (s, r) => s + c.personas_ensayo[r.barrio] * r.distancia_m,
          0,
        ),
      ).toBe(resultado.cuantica?.costo_persona_m)
    },
  )

  it('no dibuja la prueba sintética antigua como si correspondiera a calles reales', () => {
    expect(
      rutasDelResultado(
        catalogoTerritorial.ciudades.guayaquil,
        evidenciaAntigua as ResultadoCuantico,
      ),
    ).toEqual([])
  })

  it('el marcador sigue la esquina y la longitud de cada tramo', () => {
    const p = prepararRecorrido([
      [0, 0],
      [1, 0],
      [1, 3],
    ])
    expect(p(0)).toEqual([0, 0])
    expect(p(0.25)[0]).toBeCloseTo(1, 3)
    expect(p(0.5)[0]).toBe(1)
    expect(p(0.5)[1]).toBeCloseTo(1, 3)
    expect(p(1)).toEqual([1, 3])
  })
})
