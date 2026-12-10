import { z } from 'zod'
import { ErrorApi } from './errores.js'

export const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
export const ciudades = {
  guayaquil: 'Guayaquil',
  'santo-domingo': 'Santo Domingo',
  esmeraldas: 'Esmeraldas',
  'san-vicente': 'San Vicente',
  babahoyo: 'Babahoyo',
}
export const niveles = { verde: 0, amarillo: 1, naranja: 2, rojo: 3 }
export const MAX_RADIO = 10_000
const ciudad = z.enum(Object.keys(ciudades))
const nivel = z.enum(Object.keys(niveles))
const uuid = z.string().regex(UUID)
const fecha = z.string().datetime({ precision: 3 })
const punto = z.object({
  lat: z.number().finite().min(-90).max(90),
  lon: z.number().finite().min(-180).max(180),
})

export const suscripcionSchema = z.object({
  chat_id: z.string().regex(/^-?[0-9]{1,20}$/),
  ciudad,
  lat: z.number().finite(),
  lon: z.number().finite(),
  radio_m: z.number().int().min(100).max(MAX_RADIO).default(1000),
  nivel_minimo: nivel.default('naranja'),
})

export function validarSuscripcion(body) {
  const resultado = suscripcionSchema.safeParse(body)
  if (!resultado.success) {
    const status = resultado.error.issues.some((i) => i.code === 'invalid_type')
      ? 400
      : 422
    throw new ErrorApi(
      status,
      status === 400 ? 'solicitud_invalida' : 'valor_no_aceptable',
      'Revisa los datos de la suscripción.',
      resultado.error.issues.map((i) => ({
        campo: i.path.join('.'),
        mensaje: 'Falta el campo o tiene un valor no válido.',
      })),
    )
  }
  const datos = resultado.data
  if (
    datos.lat < -5.2 ||
    datos.lat > 1.5 ||
    datos.lon < -81.2 ||
    datos.lon > -75
  )
    throw new ErrorApi(
      422,
      'fuera_de_cobertura',
      'La ubicación está fuera de la cobertura en Ecuador continental.',
    )
  if (BigInt(datos.chat_id) <= 0n)
    throw new ErrorApi(
      422,
      'valor_no_aceptable',
      'Usa un chat privado con el bot para activar las alertas.',
    )
  datos.chat_id = BigInt(datos.chat_id).toString()
  const truncar = (v) => Number(v.toFixed(10).replace(/(\.\d{6}).*$/, '$1'))
  datos.lat = truncar(datos.lat)
  datos.lon = truncar(datos.lon)
  return datos
}

export const eventoSchema = z
  .object({
    evento_id: uuid,
    tipo: z.literal('riesgo_alto'),
    version: z.number().int().min(1),
    ocurrido_en: fecha,
    origen: z.literal('riesgo-net'),
    correlacion_id: uuid.nullish(),
    datos: z.object({
      zona_id: uuid,
      zona_nombre: z.string().min(1),
      ciudad,
      nivel: z.enum(['naranja', 'rojo']),
      nivel_anterior: nivel,
      tipo_riesgo: z.enum(['inundacion', 'socavon', 'deslave']),
      mensaje: z.string().min(1),
      centroide: punto,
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
      disparado_por: z.enum([
        'lluvia_extrema',
        'reporte_confirmado',
        'recalculo_programado',
      ]),
      expira_en: fecha,
      personas_estimadas: z.number().int().nonnegative().nullish(),
    }),
  })
  .refine(
    (e) => niveles[e.datos.nivel] > niveles[e.datos.nivel_anterior],
    'El evento debe indicar un aumento de nivel.',
  )
  .refine(
    (e) => Date.parse(e.datos.expira_en) > Date.parse(e.ocurrido_en),
    'La vigencia del evento no es válida.',
  )

export function distanciaMetros(a, b) {
  const rad = (n) => (n * Math.PI) / 180
  const h =
    Math.sin(rad(b.lat - a.lat) / 2) ** 2 +
    Math.cos(rad(a.lat)) *
      Math.cos(rad(b.lat)) *
      Math.sin(rad(b.lon - a.lon) / 2) ** 2
  return (
    6_371_000 *
    2 *
    Math.atan2(Math.sqrt(Math.min(1, h)), Math.sqrt(Math.max(0, 1 - h)))
  )
}

export function formatearAlerta(evento) {
  const d = evento.datos
  const fechaLocal = (valor) =>
    new Intl.DateTimeFormat('es-EC', {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: 'America/Guayaquil',
    }).format(new Date(valor))
  const cortar = (s, n) => (s.length <= n ? s : s.slice(0, n - 1) + '…')
  return [
    `AlertaBarrio EC · ${d.nivel === 'rojo' ? 'PELIGRO INMINENTE · ROJO' : 'RIESGO ALTO · NARANJA'}`,
    `${ciudades[d.ciudad]} · ${cortar(d.zona_nombre, 180)}`,
    '',
    cortar(d.mensaje, 2800),
    '',
    d.punto_seguro
      ? `Punto seguro indicado: ${cortar(d.punto_seguro.nombre, 180)}\nCoordenadas: ${d.punto_seguro.lat}, ${d.punto_seguro.lon}\nA ${d.punto_seguro.distancia_m} m del centroide de la zona.`
      : 'Esta alerta no incluye un punto seguro registrado.',
    '',
    `Emitida: ${fechaLocal(evento.ocurrido_en)} (Ecuador).`,
    `Válida hasta: ${fechaLocal(d.expira_en)} (Ecuador).`,
    'Para dejar de recibir alertas, escribe /baja.',
  ].join('\n')
}


export const pronosticoSchema = z.object({
  evento_id: uuid, tipo: z.literal('pronostico_lluvia'), version: z.number().int().min(1),
  ocurrido_en: fecha, origen: z.literal('monitoreo-python'),
  datos: z.object({ ciudad, nivel: z.literal('naranja'), alcance: z.literal('ciudad'),
    lluvia_pronostico_mm_24h: z.number().finite().nonnegative().max(5000),
    umbral_mm_24h: z.number().finite().positive(), medido_en: fecha,
    expira_en: fecha, fuente: z.literal('open-meteo'),
  }),
}).refine(e => e.datos.lluvia_pronostico_mm_24h >= e.datos.umbral_mm_24h)
  .refine(e => Date.parse(e.datos.expira_en) > Date.parse(e.ocurrido_en))
  .refine(e => Date.parse(e.ocurrido_en) - Date.parse(e.datos.medido_en) >= 0 &&
    Date.parse(e.ocurrido_en) - Date.parse(e.datos.medido_en) < 10800000)

export const notificacionSchema = z.union([eventoSchema, pronosticoSchema])
export function formatearPronostico(e) {
  const d = e.datos
  const local = v => new Intl.DateTimeFormat('es-EC', {dateStyle:'medium',timeStyle:'short',timeZone:'America/Guayaquil'}).format(new Date(v))
  return [ 'AlertaBarrio EC · AVISO PREVENTIVO DE LLUVIA', ciudades[d.ciudad], '',
    `Open-Meteo prevé ${d.lluvia_pronostico_mm_24h} mm para las 24 horas posteriores a ${local(d.medido_en)}.`,
    `Umbral preventivo configurado: ${d.umbral_mm_24h} mm.`,
    'Pronóstico del centro urbano para suscriptores de esta ciudad; no confirma una inundación ni el riesgo de tu calle.',
    'Revisa los avisos oficiales y prepara lo necesario antes de desplazarte.',
    `Aviso vigente hasta ${local(d.expira_en)} (Ecuador).`,
    'Fuente: Open-Meteo · https://open-meteo.com/ · Datos meteorológicos modelados.',
    'Para dejar de recibir avisos, escribe /baja.' ].join('\n')
}
