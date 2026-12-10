import type { Ciudad } from './api'

type BaseCiudad = {
  viviendas: number
  personas: number
}

const bases: Record<Ciudad, BaseCiudad> = {
  guayaquil: { viviendas: 5200, personas: 16_800 },
  'santo-domingo': { viviendas: 2_900, personas: 9_400 },
  esmeraldas: { viviendas: 2_400, personas: 7_500 },
  'san-vicente': { viviendas: 1_100, personas: 3_600 },
  babahoyo: { viviendas: 3_400, personas: 10_800 },
}

function limitar(valor: number, minimo: number, maximo: number) {
  return Math.min(maximo, Math.max(minimo, valor))
}

/** Altura visual del plano de agua. La simulación es local: no reemplaza el POST opcional. */
export function calcularAlturaAgua(lluviaMm: number, mareaM: number): number {
  const lluvia = limitar(lluviaMm, 0, 160) / 160
  const marea = limitar(mareaM, 0, 4) / 4
  return Math.round((lluvia * 2.8 + marea * 1.6) * 10) / 10
}

export function calcularAfectados(
  ciudad: Ciudad,
  lluviaMm: number,
  mareaM: number,
) {
  const lluvia = limitar((lluviaMm - 20) / 140, 0, 1)
  const marea = limitar((mareaM - 1) / 3, 0, 1)
  const factor = limitar(lluvia * 0.65 + marea * 0.35, 0, 1)
  const base = bases[ciudad]
  return {
    viviendas: Math.round(base.viviendas * factor),
    personas: Math.round(base.personas * factor),
  }
}
