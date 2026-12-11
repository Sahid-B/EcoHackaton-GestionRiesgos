import type { Ciudad } from './api'
import { catalogoTerritorial, type PuntoTerritorial } from './territorio-cuantico'

export type Alojamiento = PuntoTerritorial & { solo_consulta?: boolean }

const municipal = 'https://services7.arcgis.com/NWWHhu45fOJtCgG3/ArcGIS/rest/services/Albergues/FeatureServer/0'
const capaSNGR = 'https://sgrportal.gestionderiesgos.gob.ec/server/rest/services/Hosted/ALOJAMIENTOS_TEMPORALES_ACTIVOS/FeatureServer/0'
const escuelas = 'https://sgrportal.gestionderiesgos.gob.ec/server/rest/services/institucion_educativa_enterprise/MapServer/0'
const nacional2016 = 'https://www.gestionderiesgos.gob.ec/wp-content/uploads/downloads/2016/07/LISTADO-NACIONAL-DE-1127-ALBERGUES-Y-REFUGIOS-DISPONIBLES-POR-TODOS-LOS-EVENTOS-ADVERSOS.pdf'
const situacionNacional = 'https://www.gestionderiesgos.gob.ec/wp-content/uploads/2026/12/SitRep_No_137_Lluvias_29082026_al_10122026_19h00-rv.pdf'
const esmeraldasDiciembre = 'https://www.gestionderiesgos.gob.ec/wp-content/uploads/2026/12/Informe_de_Situacion_Provincial_Esmeraldas_Lluvias_El_Nino_No_86_Esmeraldas_08_12_2026_21H00.pdf#page=4'
const planSantoDomingo = 'https://es.doczz.net/doc/920801/santo-domingo-de-los-ts%C3%A1chilas'
const capaBarrios = 'https://sgrportal.gestionderiesgos.gob.ec/server/rest/services/Hosted/BARRIOS_ESMERALDAS_10042022/FeatureServer/0'
const prefecturaManabi = 'https://www.manabi.gob.ec/index.php/coe-provincial-activa-respuesta-interinstitucional-ante-la-emergencia-en-san-vicente/'
const registroHistorico = 'Registro histórico · apertura actual sin confirmar'

const guayaquil = catalogoTerritorial.ciudades.guayaquil.refugios
const esmeraldas = catalogoTerritorial.ciudades.esmeraldas.refugios
const sanVicente = catalogoTerritorial.ciudades['san-vicente'].refugios

export const alojamientos: Record<Ciudad, Alojamiento[]> = {
  guayaquil: [
    ...guayaquil,
    { nombre: 'CAMI Isla Trinitaria', lat: -2.2482901, lon: -79.9249828, fuente: `${municipal}/2`, estado_fuente: registroHistorico },
    { nombre: 'CAMI Kartódromo', lat: -2.2598607, lon: -79.8760282, fuente: `${municipal}/4`, estado_fuente: registroHistorico },
    { nombre: 'CAMI Suburbio', lat: -2.2107751, lon: -79.9301639, fuente: `${municipal}/5`, estado_fuente: registroHistorico },
    { nombre: 'CAMI Chongón', lat: -2.2355771, lon: -80.0781155, fuente: `${municipal}/6`, estado_fuente: registroHistorico },
    { nombre: 'CAMI Zumar', lat: -2.0895937, lon: -79.9285021, fuente: `${municipal}/7`, estado_fuente: registroHistorico },
    { nombre: 'CAMI Pascuales', lat: -2.066012, lon: -79.927361, fuente: `${situacionNacional}#page=6`, coordenadas_fuente: `${municipal}/8`, estado_fuente: 'SNGR registró el cierre el 13/11/2026', solo_consulta: true },
  ],
  'santo-domingo': [
    ...catalogoTerritorial.ciudades['santo-domingo'].refugios,
    { nombre: 'Casa Comunal María del Rosario', lat: -0.2716298, lon: -79.2108496, fuente: `${nacional2016}#page=12`, coordenadas_fuente: planSantoDomingo, estado_fuente: registroHistorico },
    { nombre: 'Casa Comunal 30 de Junio', lat: -0.258127, lon: -79.1984379, fuente: `${nacional2016}#page=12`, coordenadas_fuente: planSantoDomingo, estado_fuente: registroHistorico },
    { nombre: 'Casa Comunal Juan Eulogio Paz y Miño', lat: -0.2261244, lon: -79.1977415, fuente: `${nacional2016}#page=12`, coordenadas_fuente: planSantoDomingo, estado_fuente: registroHistorico },
  ],
  esmeraldas: [
    ...esmeraldas,
    { nombre: 'Escuela Camilo Borja', lat: 0.9171097, lon: -79.6884763, fuente: esmeraldasDiciembre, coordenadas_fuente: escuelas, estado_fuente: 'SNGR lo registró abierto el 08/12/2026' },
    { nombre: 'Escuela Teodoro Morán Valverde · Tachina', lat: 0.9908348, lon: -79.6222246, fuente: 'https://www.gestionderiesgos.gob.ec/wp-content/uploads/2025/05/SITREP-Nro.-19-Sismo-Esmeraldas-Mg-6MLv-04052025-19h00.pdf#page=3', coordenadas_fuente: escuelas, estado_fuente: registroHistorico },
    { nombre: 'Cancha de Tachina', lat: 0.9570733, lon: -79.6297201, fuente: `${capaSNGR}/129`, estado_fuente: registroHistorico },
  ],
  'san-vicente': [
    sanVicente[0],
    { ...sanVicente[1], nombre: 'Mercado cartografiado en San Vicente', fuente: `${situacionNacional}#page=6`, coordenadas_fuente: 'https://www.openstreetmap.org/node/3027556073', estado_fuente: 'SNGR reportó un albergue en el Mercado Municipal el 10/12/2026. Falta comprobar si este marcador corresponde al sitio habilitado.', solo_consulta: true },
    { nombre: 'Estadio Stanio Cevallos · Canoa', lat: -0.4618926, lon: -80.4520939, fuente: `${capaSNGR}/112`, estado_fuente: 'Registro histórico · apertura actual sin confirmar', solo_consulta: true },
  ],
  babahoyo: [
    ...catalogoTerritorial.ciudades.babahoyo.refugios,
    { nombre: 'Escuela Juan E. Verdesoto', lat: -1.799511, lon: -79.5334697, fuente: 'https://www.gestionderiesgos.gob.ec/wp-content/uploads/2026/06/SitRep-No-122-Lluvias-01012026-al-15062026-15h00.pdf#page=6', coordenadas_fuente: escuelas, estado_fuente: 'Refugio reportado en marzo de 2026 · apertura actual sin confirmar' },
    { nombre: 'Unidad Educativa Babahoyo', lat: -1.8109208, lon: -79.5457331, fuente: 'https://www.lahora.com.ec/losrios/babahoyo-mantiene-cinco-espacios-de-acogida-para-familias-afectadas-por-las-inundaciones-20261202-0018.html', coordenadas_fuente: escuelas, estado_fuente: 'Apertura reportada el 02/12/2026 · sin verificación en vivo' },
  ],
}

export const fuentesSinUbicacion: Partial<Record<Ciudad, { texto: string; fuente: string }>> = {
  'santo-domingo': { texto: 'La SNGR reportó abierto el alojamiento José Orozco el 10/12/2026. Falta confirmar su ubicación exacta.', fuente: `${situacionNacional}#page=6` },
  'san-vicente': { texto: 'La Prefectura reportó el cierre de la vía San Vicente–Canoa en diciembre de 2026. Comprueba si ya existe paso antes de desplazarte.', fuente: prefecturaManabi },
  babahoyo: { texto: 'La SNGR reportó abierto el Coliseo de Fútbol Sala Carlos Alvarado el 10/12/2026. Falta confirmar su ubicación exacta.', fuente: `${situacionNacional}#page=5` },
}

export const sectoresDeOrigen: Record<Ciudad, PuntoTerritorial[]> = {
  guayaquil: [
    ...catalogoTerritorial.ciudades.guayaquil.barrios,
    { nombre: 'Alborada VI Etapa', lat: -2.1422, lon: -79.90636, fuente: 'https://www.openstreetmap.org/node/7027177908' },
    { nombre: 'Lomas de Urdesa', lat: -2.16365, lon: -79.9075, fuente: 'https://www.openstreetmap.org/node/7027177922' },
  ],
  'santo-domingo': [
    ...catalogoTerritorial.ciudades['santo-domingo'].barrios,
    { nombre: 'Los Rosales · sector del parque', lat: -0.24729, lon: -79.18461, fuente: 'https://www.openstreetmap.org/way/173545096' },
  ],
  'san-vicente': [
    ...catalogoTerritorial.ciudades['san-vicente'].barrios,
    { nombre: 'El Tillal', lat: -0.57177, lon: -80.37304, fuente: 'https://www.openstreetmap.org/node/4150872460' },
  ],
  babahoyo: [
    ...catalogoTerritorial.ciudades.babahoyo.barrios,
    { nombre: 'Sector del Parque 24 de Mayo', lat: -1.79857, lon: -79.53234, fuente: 'https://www.openstreetmap.org/way/1237302173' },
    { nombre: 'Sector del Complejo Municipal', lat: -1.8056, lon: -79.51344, fuente: 'https://www.openstreetmap.org/node/5591176795' },
  ],
  esmeraldas: [
    ...catalogoTerritorial.ciudades.esmeraldas.barrios,
    { nombre: 'Propicia 1', lat: 0.9234903, lon: -79.6613515, fuente: capaBarrios },
    { nombre: 'Propicia 2', lat: 0.9280672, lon: -79.6603424, fuente: capaBarrios },
    { nombre: 'Propicia 4', lat: 0.9265037, lon: -79.6727561, fuente: capaBarrios },
    { nombre: 'Balneario Las Palmas', lat: 0.9910974, lon: -79.6581724, fuente: capaBarrios },
  ],
}
