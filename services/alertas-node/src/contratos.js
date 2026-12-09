import { z } from 'zod'

const uuidV4 = z.string().regex(
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
)
const fecha = z.string().datetime({ precision: 3 })

export const ciudades = [
  'guayaquil',
  'santo-domingo',
  'esmeraldas',
  'san-vicente',
  'babahoyo',
]
export const niveles = ['verde', 'amarillo', 'naranja', 'rojo']

export const suscripcionPeticionSchema = z.object({
  chat_id: z.string().regex(/^-?[0-9]{1,20}$/),
  ciudad: z.enum(ciudades),
  lat: z.number().finite().min(-90).max(90),
  lon: z.number().finite().min(-180).max(180),
  radio_m: z.number().int().min(100).max(10_000).default(1000),
  nivel_minimo: z.enum(niveles).default('naranja'),
})

const puntoSeguroSchema = z
  .object({
    punto_seguro_id: uuidV4,
    nombre: z.string().min(1),
    tipo: z.enum(['albergue', 'loma', 'escuela', 'cancha', 'otro']),
    lat: z.number().finite().min(-90).max(90),
    lon: z.number().finite().min(-180).max(180),
    distancia_m: z.number().int().nonnegative(),
  })
  .nullable()

const riesgoAltoDatosSchema = z.object({
  zona_id: uuidV4,
  zona_nombre: z.string().min(1),
  ciudad: z.enum(ciudades),
  nivel: z.enum(['naranja', 'rojo']),
  nivel_anterior: z.enum(niveles),
  tipo_riesgo: z.enum(['inundacion', 'socavon', 'deslave']),
  mensaje: z.string().min(1),
  centroide: z.object({
    lat: z.number().finite().min(-90).max(90),
    lon: z.number().finite().min(-180).max(180),
  }),
  punto_seguro: puntoSeguroSchema,
  factores: z.record(z.string(), z.unknown()),
  disparado_por: z.enum([
    'lluvia_extrema',
    'reporte_confirmado',
    'recalculo_programado',
  ]),
  expira_en: fecha,
  personas_estimadas: z.number().int().nonnegative().nullable().optional(),
})

export const riesgoAltoSchema = z.object({
  evento_id: uuidV4,
  tipo: z.literal('riesgo_alto'),
  version: z.number().int().positive(),
  ocurrido_en: fecha,
  origen: z.string().min(1),
  correlacion_id: uuidV4.optional(),
  datos: riesgoAltoDatosSchema,
})
