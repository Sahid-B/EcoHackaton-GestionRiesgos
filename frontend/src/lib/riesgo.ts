import { z } from 'zod'

export const ciudades = {
  guayaquil: 'Guayaquil',
  'santo-domingo': 'Santo Domingo',
  esmeraldas: 'Esmeraldas',
  'san-vicente': 'San Vicente',
  babahoyo: 'Babahoyo',
} as const

export const coordenadaSchema = z.object({
  lat: z.number().finite().min(-5.2).max(1.5),
  lon: z.number().finite().min(-81.2).max(-75),
})
export type TipoCapa = 'inundacion' | 'socavon' | 'deslave'

const uuid = z
  .string()
  .regex(
    /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
  )
const fecha = z.string().datetime({ precision: 3 })

export const riesgoSchema = z.object({
  nivel: z.enum(['verde', 'amarillo', 'naranja', 'rojo']),
  tipo_riesgo: z.enum(['inundacion', 'socavon', 'deslave']).nullable(),
  mensaje: z.string().min(1),
  zona: z
    .object({
      zona_id: uuid,
      nombre: z.string().min(1),
      ciudad: z.enum([
        'guayaquil',
        'santo-domingo',
        'esmeraldas',
        'san-vicente',
        'babahoyo',
      ]),
    })
    .nullable(),
  punto: coordenadaSchema,
  punto_seguro: z
    .object({
      punto_seguro_id: uuid,
      nombre: z.string().min(1),
      tipo: z.enum(['albergue', 'loma', 'escuela', 'cancha', 'otro']),
      lat: z.number().finite().min(-90).max(90),
      lon: z.number().finite().min(-180).max(180),
      distancia_m: z.number().int().nonnegative(),
    })
    .nullable(),
  factores: z.object({
    lluvia_mm_24h: z.number().finite().nullable().optional(),
    marea_m: z.number().finite().nullable().optional(),
    velocidad_mm_ano: z.number().finite().nullable().optional(),
    reportes_confirmados_24h: z.number().int().nonnegative().optional(),
  }),
  actualizado_en: fecha,
})

export type Coordenada = z.infer<typeof coordenadaSchema>
export type Riesgo = z.infer<typeof riesgoSchema>
export const consultaGuardadaSchema = z.object({
  consulta: coordenadaSchema,
  respuesta: riesgoSchema,
  guardado_en: fecha,
})
export type ConsultaGuardada = z.infer<typeof consultaGuardadaSchema>

const geoJsonPropertiesSchema = z
  .object({
    zona_id: uuid,
    nombre: z.string().min(1),
    ciudad: z.enum([
      'guayaquil',
      'santo-domingo',
      'esmeraldas',
      'san-vicente',
      'babahoyo',
    ]),
    tipo_riesgo: z.enum(['inundacion', 'socavon', 'deslave']),
    nivel: z.enum(['verde', 'amarillo', 'naranja', 'rojo']),
    area_m2: z.number().finite().nullable().optional(),
    fuente: z.string().nullable().optional(),
    actualizado_en: fecha,
  })
  .passthrough()

const geoJsonFeatureSchema = z
  .object({
    type: z.literal('Feature'),
    geometry: z.object({
      type: z.enum(['Polygon', 'MultiPolygon', 'Point', 'LineString']),
      coordinates: z.unknown(),
    }),
    properties: geoJsonPropertiesSchema,
  })
  .passthrough()

export const geoJsonFeatureCollectionSchema = z
  .object({
    type: z.literal('FeatureCollection'),
    features: z.array(geoJsonFeatureSchema),
  })
  .passthrough()

export type GeoJsonFeatureCollection = z.infer<
  typeof geoJsonFeatureCollectionSchema
>

export function normalizarCoordenada(punto: Coordenada): Coordenada {
  if (!coordenadaSchema.safeParse(punto).success) {
    throw new Error(
      'La ubicación está fuera de la cobertura disponible en Ecuador continental.',
    )
  }
  // Se truncan seis decimales; toFixed evita perder uno por la representación binaria.
  const truncar = (valor: number) =>
    Number(valor.toFixed(10).replace(/(\.\d{6}).*$/, '$1'))
  return { lat: truncar(punto.lat), lon: truncar(punto.lon) }
}

export function claveConsulta(punto: Coordenada): string {
  const normalizado = normalizarCoordenada(punto)
  return `${normalizado.lat.toFixed(6)},${normalizado.lon.toFixed(6)}`
}

export function mismaUbicacion(a: Coordenada, b: Coordenada): boolean {
  return (
    Math.abs(a.lat - b.lat) < 0.000002 && Math.abs(a.lon - b.lon) < 0.000002
  )
}

export async function obtenerRiesgo(
  punto: Coordenada,
  signal?: AbortSignal,
): Promise<Riesgo> {
  const coordenada = normalizarCoordenada(punto)
  const base = (import.meta.env.VITE_API_URL?.trim() || '/api').replace(
    /\/+$/,
    '',
  )
  const parametros = new URLSearchParams({
    lat: String(coordenada.lat),
    lon: String(coordenada.lon),
  })
  let respuesta: Response
  try {
    respuesta = await fetch(`${base}/riesgo?${parametros}`, {
      headers: { Accept: 'application/json' },
      credentials: 'omit',
      cache: 'no-store',
      signal,
    })
  } catch (error) {
    if (signal?.aborted) throw error
    throw new Error(
      'No pudimos conectar para actualizar la información. Inténtalo de nuevo.',
    )
  }
  if (respuesta.status === 422)
    throw new Error('La ubicación está fuera de la cobertura disponible.')
  if (!respuesta.ok)
    throw new Error(
      'No pudimos consultar la información en este momento. Inténtalo de nuevo.',
    )
  let contenido: unknown
  try {
    contenido = await respuesta.json()
  } catch {
    throw new Error(
      'La información recibida no se pudo verificar. Inténtalo más tarde.',
    )
  }
  const datos = riesgoSchema.safeParse(contenido)
  if (!datos.success || !mismaUbicacion(coordenada, datos.data.punto)) {
    throw new Error(
      'La información recibida no se pudo verificar. Inténtalo más tarde.',
    )
  }
  return datos.data
}

export async function obtenerCapa(
  ciudad: keyof typeof ciudades,
  tipo: TipoCapa,
  signal?: AbortSignal,
): Promise<GeoJsonFeatureCollection> {
  const base = (import.meta.env.VITE_API_URL?.trim() || '/api').replace(
    /\/+$/,
    '',
  )
  let respuesta: Response
  try {
    respuesta = await fetch(
      `${base}/riesgo/capas/${encodeURIComponent(ciudad)}/${tipo}`,
      {
        headers: { Accept: 'application/geo+json, application/json' },
        credentials: 'omit',
        cache: 'no-store',
        signal,
      },
    )
  } catch (error) {
    if (signal?.aborted) throw error
    throw new Error('No pudimos cargar las capas de riesgo de esta ciudad.')
  }
  if (!respuesta.ok)
    throw new Error('La capa de riesgo todavía no está disponible.')
  let contenido: unknown
  try {
    contenido = await respuesta.json()
  } catch {
    throw new Error('La capa recibida no se pudo verificar.')
  }
  const datos = geoJsonFeatureCollectionSchema.safeParse(contenido)
  if (!datos.success) throw new Error('La capa recibida no se pudo verificar.')
  return datos.data
}

export function formatearFecha(valor: string): string {
  return new Intl.DateTimeFormat('es-EC', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'America/Guayaquil',
  }).format(new Date(valor))
}
