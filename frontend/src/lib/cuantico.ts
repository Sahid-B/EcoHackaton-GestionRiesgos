export type AsignacionCuantica = {
  barrio: string
  personas: number
  refugio: string
  distancia_m: number
}
export type SolucionCuantica = {
  costo_persona_m: number
  ocupacion: number[]
  asignacion: AsignacionCuantica[]
}
export type ResultadoCuantico = {
  escenario: {
    capacidad_a: number
    capacidad_b: number
    ciudad?: string | null
  }
  datos?: {
    barrios: string[]
    personas: number[]
    distancias_m: number[][]
    refugios?: string[]
    version_catalogo?: string
    sha256_catalogo?: string
  }
  origen: 'simulador_local' | 'ibm_hardware'
  backend: string
  job_id?: string
  clasica: SolucionCuantica
  cuantica: SolucionCuantica | null
  fraccion_factible: number
  brecha_porcentaje: number | null
  conteos: Record<string, number>
  mediciones: number
  tiempo_clasico_s: number
  tiempo_preparacion_s: number
}

export const barriosCuanticos = [
  { nombre: 'Barrio A', personas: 40, color: '#ffb59f', y: 130 },
  { nombre: 'Barrio B', personas: 35, color: '#a9ccff', y: 300 },
  { nombre: 'Barrio C', personas: 25, color: '#a5e6b6', y: 470 },
] as const

/** Solo ilustra el reparto binario del ejemplo; no calcula rutas geográficas. */
export function repartoIlustrativo(opcion: number): number[] {
  return barriosCuanticos.map((_, i) => (opcion >> i) & 1)
}

export function ocupacionIlustrativa(destinos: number[]): number[] {
  return [0, 1].map((r) =>
    barriosCuanticos.reduce(
      (total, barrio, i) => total + (destinos[i] === r ? barrio.personas : 0),
      0,
    ),
  )
}
