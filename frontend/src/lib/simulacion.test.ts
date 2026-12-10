import { describe, expect, it } from 'vitest'
import { calcularAfectados, calcularAlturaAgua } from './simulacion'

describe('simulador local de inundación', () => {
  it('aumenta el plano de agua cuando suben lluvia y marea', () => {
    expect(calcularAlturaAgua(80, 2.4)).toBeGreaterThan(
      calcularAlturaAgua(0, 0),
    )
    expect(calcularAlturaAgua(160, 4)).toBe(4.4)
  })

  it('calcula viviendas y personas sin exceder la base de la ciudad', () => {
    expect(calcularAfectados('guayaquil', 160, 4)).toEqual({
      viviendas: 5200,
      personas: 16_800,
    })
    expect(calcularAfectados('babahoyo', 0, 0)).toEqual({
      viviendas: 0,
      personas: 0,
    })
  })
})
