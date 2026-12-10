import { describe, expect, it } from 'vitest'
import { ocupacionIlustrativa, repartoIlustrativo } from './cuantico'

describe('representación de las decisiones del circuito', () => {
  it('respeta el orden de qubits del resultado real de IBM', () => {
    expect(repartoIlustrativo(0b110)).toEqual([0, 1, 1])
    expect(ocupacionIlustrativa(repartoIlustrativo(0b110))).toEqual([40, 60])
    expect(ocupacionIlustrativa(repartoIlustrativo(0b001))).toEqual([60, 40])
  })

  it('conserva las 100 personas en las ocho opciones y diferencia la sobrecapacidad', () => {
    const ocupaciones = Array.from({ length: 8 }, (_, i) =>
      ocupacionIlustrativa(repartoIlustrativo(i)),
    )
    expect(ocupaciones.every(([a, b]) => a + b === 100)).toBe(true)
    expect(ocupaciones.filter(([a, b]) => a <= 60 && b <= 60)).toHaveLength(2)
    expect(ocupaciones[0]).toEqual([100, 0])
  })
})
