const ordenNivel = Object.freeze({
  verde: 0,
  amarillo: 1,
  naranja: 2,
  rojo: 3,
})

export function alcanzaNivel(nivelEvento, nivelMinimo) {
  return ordenNivel[nivelEvento] >= ordenNivel[nivelMinimo]
}

export function distanciaMetros(a, b) {
  const radioTierra = 6_371_000
  const aLat = (a.lat * Math.PI) / 180
  const bLat = (b.lat * Math.PI) / 180
  const deltaLat = ((b.lat - a.lat) * Math.PI) / 180
  const deltaLon = ((b.lon - a.lon) * Math.PI) / 180
  const seno =
    Math.sin(deltaLat / 2) ** 2 +
    Math.cos(aLat) * Math.cos(bLat) * Math.sin(deltaLon / 2) ** 2
  return 2 * radioTierra * Math.asin(Math.sqrt(seno))
}

const textoNivel = {
  naranja: '🟠 Riesgo alto probable',
  rojo: '🔴 Peligro inminente',
}

function fechaLocal(iso) {
  return new Intl.DateTimeFormat('es-EC', {
    dateStyle: 'short',
    timeStyle: 'short',
    timeZone: 'America/Guayaquil',
  }).format(new Date(iso))
}

export function mensajeTelegram(datos) {
  const punto = datos.punto_seguro
    ? `Punto seguro: ${datos.punto_seguro.nombre} (${datos.punto_seguro.distancia_m.toLocaleString('es-EC')} m)`
    : 'Punto seguro: no hay uno registrado para esta zona.'
  return [
    `🚨 AlertaBarrio EC · ${textoNivel[datos.nivel]}`,
    `Zona: ${datos.zona_nombre}`,
    '',
    datos.mensaje,
    '',
    punto,
    `Válida hasta: ${fechaLocal(datos.expira_en)}`,
  ].join('\n')
}
