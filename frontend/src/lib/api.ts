import { z } from 'zod'
import { ciudades, coordenadaSchema, type Coordenada } from './riesgo'

export type Ciudad = keyof typeof ciudades
export type TipoRiesgo = 'inundacion' | 'socavon' | 'deslave'
export type Nivel = 'verde' | 'amarillo' | 'naranja' | 'rojo'

export const tiposRiesgo: Record<TipoRiesgo, string> = {
  inundacion: 'Inundación',
  socavon: 'Socavón o hundimiento',
  deslave: 'Deslave',
}

const ciudadSchema = z.enum([
  'guayaquil',
  'santo-domingo',
  'esmeraldas',
  'san-vicente',
  'babahoyo',
])

export const sesionSchema = z.object({
  token: z.string().min(1),
  expira_en: z.string().datetime({ precision: 3 }),
  usuario: z.object({
    usuario_id: z.string().uuid(),
    correo: z.string().min(1),
    nombre: z.string().min(1),
    ciudad: ciudadSchema,
    rol: z.enum(['ciudadano', 'autoridad']),
  }),
})
export type Sesion = z.infer<typeof sesionSchema>

const reporteSchema = z.object({
  reporte_id: z.string().uuid(),
  estado: z.enum(['pendiente', 'confirmado', 'descartado']),
})
export type ReporteCreado = z.infer<typeof reporteSchema>

/** Error de la API con el `codigo` del problem+json (docs/api.md §4). */
export class ErrorApi extends Error {
  constructor(
    mensaje: string,
    readonly status: number,
    readonly codigo?: string,
  ) {
    super(mensaje)
  }
}

export const FOTO_MAXIMA_BYTES = 8 * 1024 * 1024
const CLAVE_SESION = 'alertabarrio-sesion'

// Centros de la semilla de riesgo-net (services/riesgo-net/db/02_semilla_ciudades.sql).
export const centrosCiudades: Record<Ciudad, Coordenada> = {
  guayaquil: { lat: -2.1894, lon: -79.8891 },
  'santo-domingo': { lat: -0.253, lon: -79.1754 },
  esmeraldas: { lat: 0.9682, lon: -79.6517 },
  'san-vicente': { lat: -0.5958, lon: -80.4097 },
  babahoyo: { lat: -1.8022, lon: -79.5344 },
}

/** Ciudad cubierta más cercana: sugerencia editable para los formularios. */
export function ciudadMasCercana(punto: Coordenada): Ciudad {
  const distancia = (c: Coordenada) =>
    (c.lat - punto.lat) ** 2 + (c.lon - punto.lon) ** 2
  return (Object.keys(centrosCiudades) as Ciudad[]).reduce((a, b) =>
    distancia(centrosCiudades[a]) <= distancia(centrosCiudades[b]) ? a : b,
  )
}

export function validarFoto(foto: File | null | undefined): string | null {
  if (!foto) return 'Toma o elige una foto del peligro.'
  if (foto.type !== 'image/jpeg' && foto.type !== 'image/png')
    return 'La foto debe ser JPEG o PNG.'
  if (foto.size > FOTO_MAXIMA_BYTES) return 'La foto supera el máximo de 8 MB.'
  return null
}

// Token en sessionStorage: dura lo que la pestaña y caduca con el JWT (120 min).
export function leerSesion(ahora = Date.now()): Sesion | null {
  try {
    const crudo = sessionStorage.getItem(CLAVE_SESION)
    const sesion = crudo ? sesionSchema.safeParse(JSON.parse(crudo)) : null
    if (sesion?.success && Date.parse(sesion.data.expira_en) > ahora)
      return sesion.data
  } catch {
    // Almacenamiento no disponible o dato corrupto: se trata como sin sesión.
  }
  cerrarSesion()
  return null
}

export function guardarSesion(sesion: Sesion) {
  try {
    sessionStorage.setItem(CLAVE_SESION, JSON.stringify(sesion))
  } catch {
    // Sin almacenamiento la sesión vive solo en memoria.
  }
}

export function cerrarSesion() {
  try {
    sessionStorage.removeItem(CLAVE_SESION)
  } catch {
    // Nada que borrar.
  }
}

function base() {
  return (import.meta.env.VITE_API_URL?.trim() || '/api').replace(/\/+$/, '')
}

async function pedir(ruta: string, init: RequestInit): Promise<unknown> {
  if (!navigator.onLine)
    throw new ErrorApi('No hay conexión. Conéctate e inténtalo de nuevo.', 0)
  let respuesta: Response
  try {
    respuesta = await fetch(`${base()}${ruta}`, {
      ...init,
      credentials: 'omit',
      cache: 'no-store',
    })
  } catch {
    throw new ErrorApi('No pudimos conectar. Inténtalo de nuevo.', 0)
  }
  const cuerpo: unknown = await respuesta.json().catch(() => null)
  if (respuesta.ok) return cuerpo
  const problema = z
    .object({ detail: z.string().min(1).optional(), codigo: z.string().optional() })
    .safeParse(cuerpo)
  const datos = problema.success ? problema.data : {}
  const mensaje =
    respuesta.status === 401 && datos.codigo !== 'credenciales_invalidas'
      ? 'Tu sesión terminó. Vuelve a entrar.'
      : (datos.detail ?? 'No pudimos completar la operación. Inténtalo más tarde.')
  throw new ErrorApi(mensaje, respuesta.status, datos.codigo)
}

function verificar<T>(schema: z.ZodType<T>, valor: unknown): T {
  const datos = schema.safeParse(valor)
  if (!datos.success)
    throw new ErrorApi('La respuesta recibida no se pudo verificar.', 0)
  return datos.data
}

export type DatosAcceso =
  | { modo: 'entrar'; correo: string; password: string }
  | {
      modo: 'registro'
      correo: string
      password: string
      nombre: string
      ciudad: Ciudad
    }

export async function acceder(datos: DatosAcceso): Promise<Sesion> {
  const { modo, ...cuerpo } = datos
  const ruta = modo === 'entrar' ? 'login' : 'registro'
  const sesion = verificar(
    sesionSchema,
    await pedir(`/usuarios/auth/${ruta}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(cuerpo),
    }),
  )
  guardarSesion(sesion)
  return sesion
}

export type DatosReporte = {
  foto: File
  tipo_riesgo: TipoRiesgo
  ciudad: Ciudad
  punto: Coordenada
  descripcion: string
  lugar?: string
  observado_en?: string
  categoria?: CategoriaReporte
}

export async function enviarReporte(
  sesion: Sesion,
  datos: DatosReporte,
): Promise<ReporteCreado> {
  const error = validarFoto(datos.foto)
  if (error) throw new ErrorApi(error, 0)
  const punto = coordenadaSchema.parse(datos.punto)
  const formulario = new FormData()
  formulario.append('foto', datos.foto)
  formulario.append('tipo_riesgo', datos.tipo_riesgo)
  formulario.append('categoria', datos.categoria ?? 'peligro')
  if (datos.lugar?.trim()) formulario.append('lugar', datos.lugar.trim())
  if (datos.observado_en) formulario.append('observado_en', datos.observado_en)
  formulario.append('ciudad', datos.ciudad)
  formulario.append('lat', String(punto.lat))
  formulario.append('lon', String(punto.lon))
  const descripcion = datos.descripcion.trim().slice(0, 500)
  // Nunca se envía "" en lugar de null (docs/convenciones.md §7): se omite.
  if (descripcion) formulario.append('descripcion', descripcion)
  return verificar(
    reporteSchema,
    await pedir('/reportes', {
      method: 'POST',
      headers: { Authorization: `Bearer ${sesion.token}`, Accept: 'application/json' },
      body: formulario,
    }),
  )
}

export type DatosSuscripcion = {
  chat_id: string
  ciudad: Ciudad
  punto: Coordenada
  radio_m: number
  nivel_minimo: Nivel
}

const suscripcionSchema = z.object({
  suscripcion_id: z.string().uuid(),
  activa: z.boolean(),
  enlace_telegram: z.string().nullable(),
}).superRefine((s, ctx) => {
  if (s.activa) return
  try {
    const url = new URL(s.enlace_telegram ?? '')
    if (url.origin !== 'https://t.me' || !/^\/[A-Za-z0-9_]{5,32}$/.test(url.pathname) || url.searchParams.get('start') !== s.suscripcion_id)
      throw new Error()
  } catch {
    ctx.addIssue({ code: 'custom', message: 'Enlace de confirmación no válido.' })
  }
})
export type SuscripcionCreada = z.infer<typeof suscripcionSchema>

export async function suscribir(sesion: Sesion, datos: DatosSuscripcion) {
  const chat = datos.chat_id.trim()
  if (!/^-?[0-9]{1,20}$/.test(chat))
    throw new ErrorApi('El ID de chat de Telegram solo lleva números.', 0)
  const { punto, ...resto } = datos
  return verificar(suscripcionSchema, await pedir('/alertas/suscripciones', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${sesion.token}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({ ...resto, chat_id: chat, lat: punto.lat, lon: punto.lon }),
  }))
}

// GeoJSON de GET /api/riesgo/capas/{ciudad}/{tipo} (BACK-004, docs/ejemplos/rest/capa_geojson.json).
const nivelSchema = z.enum(['verde', 'amarillo', 'naranja', 'rojo'])
const posicion = z.tuple([z.number().finite(), z.number().finite()]).rest(z.number())
const anillo = z.array(posicion).min(4)
export const capaSchema = z.object({
  type: z.literal('FeatureCollection'),
  features: z.array(
    z.object({
      type: z.literal('Feature'),
      geometry: z.discriminatedUnion('type', [
        z.object({ type: z.literal('Polygon'), coordinates: z.array(anillo).min(1) }),
        z.object({
          type: z.literal('MultiPolygon'),
          coordinates: z.array(z.array(anillo).min(1)).min(1),
        }),
      ]),
      properties: z.object({
        zona_id: z.string().uuid(),
        nombre: z.string().min(1),
        ciudad: ciudadSchema,
        tipo_riesgo: z.enum(['inundacion', 'socavon', 'deslave']),
        nivel: nivelSchema,
        area_m2: z.number().nonnegative().optional(),
        fuente: z.string().nullable().optional(),
        actualizado_en: z.string().datetime({ precision: 3 }),
      }),
    }),
  ),
})
export type Capa = z.infer<typeof capaSchema>

export async function obtenerCapa(ciudad: Ciudad, tipo: TipoRiesgo, signal?: AbortSignal): Promise<Capa> {
  return verificar(
    capaSchema,
    await pedir(`/riesgo/capas/${ciudad}/${tipo}`, {
      signal,
      headers: { Accept: 'application/geo+json, application/json' },
    }),
  )
}


export const categoriasReporte = { peligro: 'Peligro en la zona', via_bloqueada: 'Vía bloqueada o derrumbe en carretera', ayuda: 'Se necesita ayuda' } as const
export type CategoriaReporte = keyof typeof categoriasReporte
export const puntoReporteSchema = z.object({
  reporte_id: z.string().uuid(), ciudad: ciudadSchema, tipo_riesgo: z.enum(['inundacion','socavon','deslave']),
  categoria: z.enum(['peligro','via_bloqueada','ayuda']).default('peligro'),
  lat: z.number().finite().min(-5.2).max(1.5), lon: z.number().finite().min(-81.2).max(-75),
  estado: z.enum(['pendiente','confirmado']), creado_en: z.string().datetime(),
})
export type PuntoReporte = z.infer<typeof puntoReporteSchema>
export async function obtenerReportesMapa(ciudad: Ciudad, signal?: AbortSignal) {
  return verificar(z.object({items:z.array(puntoReporteSchema), hay_mas:z.boolean()}),
    await pedir(`/reportes/mapa?ciudad=${ciudad}`, {signal,headers:{Accept:'application/json'}}))
}
export const pronosticoSchema = z.object({
  ciudad: ciudadSchema, fuente:z.string(), medido_en:z.string().datetime(),
  valido_hasta:z.string().datetime(), horizonte_hasta:z.string().datetime(),
  lluvia_mm_24h:z.number().finite().nonnegative(), lluvia_pronostico_mm_24h:z.number().finite().nonnegative(),
  umbral_mm_24h:z.number().finite().positive(), aviso_preventivo:z.boolean(), alcance:z.string(),
})
export type PronosticoCiudad = z.infer<typeof pronosticoSchema>
export async function obtenerPronostico(ciudad: Ciudad) {
  const datos = verificar(pronosticoSchema, await pedir(`/monitoreo/pronosticos/${ciudad}`, {headers:{Accept:'application/json'}}))
  if (Date.parse(datos.valido_hasta) <= Date.now()) throw new Error('El pronóstico ya no está vigente. Intenta actualizarlo más tarde.')
  return datos
}

const posicionRuta = z.tuple([z.number().finite().min(-81.2).max(-75), z.number().finite().min(-5.2).max(1.5)])
export const rutaEvacuacionSchema = z.object({
  type:z.literal('Feature'),
  geometry:z.object({type:z.literal('LineString'),coordinates:z.array(posicionRuta).min(2).max(30000)}),
  properties:z.object({
    punto_seguro_id:z.string().uuid(), distancia_m:z.number().int().nonnegative(),
    tiempo_estimado_min:z.number().finite().nonnegative(), tramos_evitados:z.number().int().nonnegative(),
    advertencia:z.string().min(1), fuente:z.string(), calculado_en:z.string().datetime(),
    red_descargada_en:z.string().nullable(), accesos_no_verificados_m:z.number().nonnegative(),
  }),
})
export type RutaEvacuacion = z.infer<typeof rutaEvacuacionSchema>
export async function obtenerRutaEvacuacion(punto: Coordenada, signal?: AbortSignal) {
  const parametros=new URLSearchParams({lat:String(punto.lat),lon:String(punto.lon)})
  return verificar(rutaEvacuacionSchema,await pedir(`/riesgo/ruta-evacuacion?${parametros}`,{signal,headers:{Accept:'application/geo+json'}}))
}

export async function obtenerRepartoCuantico(datos: {
  personas: [number, number, number]
  plazas: [number, number]
  distancias_m: number[][]
}, signal: AbortSignal) {
  const destino = z.union([z.literal(0), z.literal(1)])
  const schema = z.object({
    destinos: z.tuple([destino, destino, destino]),
    ocupacion: z.tuple([z.number().int().nonnegative(), z.number().int().nonnegative()]),
    mediciones: z.number().int().positive(),
    origen: z.literal('simulador_local'),
    backend: z.literal('StatevectorSampler'),
  })
  return verificar(schema, await pedir('/rutas/reparto-cuantico', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(datos), signal,
  }))
}

// Tiempo reciente modelado: separado del acumulado y del pronóstico de 24 h.
export const tiempoActualSchema = z.object({
  ciudad: ciudadSchema, fuente: z.literal('Open-Meteo'), datos_modelados: z.literal(true),
  lat: z.number().finite().min(-5.2).max(1.5), lon: z.number().finite().min(-81.2).max(-75),
  medido_en: z.string().datetime(), consultado_en: z.string().datetime(), valido_hasta: z.string().datetime(),
  intervalo_s: z.number().int().min(60).max(3600), precipitacion_mm: z.number().finite().nonnegative(),
  nubosidad_porcentaje: z.number().finite().min(0).max(100), codigo_tiempo: z.number().int().min(0).max(99), alcance: z.string(),
})
export type TiempoActual = z.infer<typeof tiempoActualSchema>
export async function obtenerTiempoActual(ciudad: Ciudad, signal?: AbortSignal) {
  const datos = verificar(tiempoActualSchema, await pedir('/monitoreo/tiempo-actual/' + ciudad, { signal, headers: { Accept: 'application/json' } }))
  if (datos.ciudad !== ciudad) throw new Error('El estado meteorológico corresponde a otra ciudad.')
  return datos
}
export const hundimientosSchema = z.object({
  type: z.literal('FeatureCollection'), total: z.number().int().nonnegative(), limite: z.number().int().positive(), truncado: z.boolean(),
  advertencia: z.string(), features: z.array(z.object({
    type: z.literal('Feature'), geometry: z.object({ type: z.literal('Point'), coordinates: posicionRuta }),
    properties: z.object({ hundimiento_id: z.string().uuid(), ciudad: ciudadSchema, velocidad_mm_ano: z.number().finite(),
      fuente: z.string().nullable(), medido_en: z.string().datetime() }),
  })).max(2000),
})
export type Hundimientos = z.infer<typeof hundimientosSchema>
export type PuntoHundimiento = Hundimientos['features'][number]
export async function obtenerHundimientos(ciudad: Ciudad, signal?: AbortSignal) {
  const datos = verificar(hundimientosSchema, await pedir('/riesgo/hundimientos/' + ciudad, { signal, headers: { Accept: 'application/geo+json' } }))
  if (datos.features.some((f) => f.properties.ciudad !== ciudad)) throw new Error('Los indicadores recibidos corresponden a otra ciudad.')
  return datos
}

// Incidentes: la clasificación de una foto y la revisión en terreno son datos distintos.
const enlaceEvidencia = z.string().url().refine(v => v.startsWith('https://'))
export const incidenteSchema = z.object({
  reporte_id:z.string().uuid(),ciudad:ciudadSchema,tipo_riesgo:z.enum(['inundacion','socavon','deslave']),
  categoria:z.enum(['peligro','via_bloqueada','ayuda']),
  lat:z.number().finite().min(-5.2).max(1.5),lon:z.number().finite().min(-81.2).max(-75),
  estado:z.enum(['pendiente','confirmado','descartado']),
  verificacion:z.enum(['pendiente','revision_ia','confirmado_autoridad','registro_oficial']),
  situacion:z.enum(['sin_actualizar','activo','en_reparacion','resuelto']),
  precision_fecha:z.enum(['hora','dia']).default('hora'),
  lugar:z.string().nullable(),observado_en:z.string().datetime().nullable(),
  creado_en:z.string().datetime(),actualizado_en:z.string().datetime(),revisado_en:z.string().datetime().nullable(),
  fuente_nombre:z.string(),fuente_url:z.union([enlaceEvidencia,z.string().regex(/^\/api\/reportes\/[a-f0-9-]+\/foto$/)]).nullable(),
  foto_url:z.string().regex(/^\/api\/reportes\/[a-f0-9-]+\/foto$/).nullable(),nota_publica:z.string().nullable(),
})
export type Incidente = z.infer<typeof incidenteSchema>
export const paginaIncidentesSchema=z.object({items:z.array(incidenteSchema),hay_mas:z.boolean(),total:z.number().int().nonnegative(),referencias_gestionadas:z.array(z.string().uuid()).default([]),consultado_en:z.string().datetime()})
export async function obtenerIncidentesMapa(ciudad:Ciudad,paginas=1,resueltos=false,signal?:AbortSignal) {
  const resultados=await Promise.all(Array.from({length:paginas},(_,i)=>
    pedir('/reportes/incidentes?'+new URLSearchParams({ciudad,pagina:String(i+1),incluir_resueltos:String(resueltos)}),{signal,headers:{Accept:'application/json'}})
      .then(d=>verificar(paginaIncidentesSchema,d))))
  if(resultados.some(p=>p.items.some(i=>i.ciudad!==ciudad)))throw new Error('Los incidentes corresponden a otra ciudad.')
  return {...resultados[0],items:[...new Map(resultados.flatMap(p=>p.items).map(i=>[i.reporte_id,i])).values()],hay_mas:resultados.at(-1)!.hay_mas}
}
export type SeguimientoIncidente={actualizado_esperado:string;estado:'pendiente'|'confirmado'|'descartado';situacion:Incidente['situacion'];nota_publica:string;fuente_nombre:string;fuente_url:string;observado_en:string;lugar:string}
export async function revisarIncidente(sesion:Sesion,id:string,datos:SeguimientoIncidente) {
  return verificar(incidenteSchema,await pedir('/reportes/'+id+'/seguimiento',{
    method:'PATCH',headers:{Authorization:'Bearer '+sesion.token,'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify(datos),
  }))
}

export const estacionesSchema=z.object({ciudad:ciudadSchema,fuente:z.string(),fuente_url:enlaceEvidencia,
  consultado_en:z.string().datetime(),catalogo_consultado_en:z.string().datetime(),radio_m:z.number().positive(),alcance:z.string(),
  estaciones:z.array(z.object({id_estacion:z.number().int().positive(),codigo:z.string(),lat:z.number().finite().min(-5.2).max(1.5),lon:z.number().finite().min(-81.2).max(-75),distancia_m:z.number().int().nonnegative(),estado_transmision:z.string(),propietario:z.string(),error_mediciones:z.string().nullable(),
    mediciones:z.array(z.object({tipo:z.enum(['precipitacion','nivel_agua']),valor:z.number().finite().min(-10000).max(200000),unidad:z.enum(['mm','m','cm']),periodo:z.string(),observado_en:z.string().datetime(),reciente:z.boolean()}))}))})
export type EstacionesCiudad=z.infer<typeof estacionesSchema>
export async function obtenerEstaciones(ciudad:Ciudad,signal?:AbortSignal) {
  const d=verificar(estacionesSchema,await pedir('/monitoreo/estaciones/'+ciudad,{signal,headers:{Accept:'application/json'}}))
  if(d.ciudad!==ciudad)throw new Error('El catálogo de estaciones corresponde a otra ciudad.')
  const edad=Date.now()-Date.parse(d.consultado_en)
  if(edad>1800000 || edad < -300000)throw new Error('La consulta de estaciones caducó.')
  return d
}

export const incidentesOficialesSchema=z.object({ciudad:ciudadSchema,fuente:z.string(),fuente_url:enlaceEvidencia,consultado_en:z.string().datetime(),ventana_dias:z.number(),items:z.array(incidenteSchema),hay_mas:z.boolean(),estado_fuente:z.enum(['sin_cobertura','consultada']),alcance:z.string()})
export type IncidentesOficiales=z.infer<typeof incidentesOficialesSchema>
export async function obtenerIncidentesOficiales(ciudad:Ciudad,signal?:AbortSignal) {
  const d=verificar(incidentesOficialesSchema,await pedir('/monitoreo/incidentes-oficiales/'+ciudad,{signal,headers:{Accept:'application/json'}}))
  if(d.ciudad!==ciudad||d.items.some(i=>i.ciudad!==ciudad))throw new Error('La fuente devolvió otra ciudad.')
  if(Date.now()-Date.parse(d.consultado_en)>1800000)throw new Error('La consulta de la fuente oficial caducó.')
  return d
}
export async function registrarIncidenteFuente(sesion:Sesion,i:Pick<Incidente,'ciudad'|'tipo_riesgo'|'categoria'|'lat'|'lon'|'lugar'|'observado_en'|'fuente_nombre'|'fuente_url'|'nota_publica'|'precision_fecha'>) {
  return verificar(incidenteSchema,await pedir('/reportes/incidentes',{method:'POST',headers:{Authorization:'Bearer '+sesion.token,'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify(i)}))
}
