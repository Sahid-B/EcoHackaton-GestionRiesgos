export class ErrorApi extends Error {
  constructor(status, codigo, detail, errores) {
    super(detail)
    Object.assign(this, { status, codigo, errores })
  }
}

export class ErrorTelegram extends Error {
  constructor(codigo, reintentarEn = 0) {
    super('Telegram no pudo completar la solicitud.')
    this.codigo = codigo
    this.reintentarEn = reintentarEn
    this.permanente = [400, 401, 403, 404].includes(codigo)
  }
}

export class AlertaExpirada extends Error {}
export class SuscripcionCancelada extends Error {}

export const log = (evento, datos = {}) =>
  console.info(
    JSON.stringify({
      servicio: 'alertas-node',
      evento,
      ...datos,
    }),
  )
