import express from 'express'
import { randomUUID } from 'node:crypto'
import { UUID, validarSuscripcion } from './contratos.js'
import { ErrorApi } from './errores.js'

const titulos = {
  400: 'Solicitud inválida',
  401: 'No autenticado',
  403: 'Prohibido',
  404: 'No encontrado',
  405: 'Método no permitido',
  422: 'No procesable',
  503: 'Servicio no disponible',
}

export function crearHttp(repo, telegram, estado = () => ({})) {
  const app = express()
  app.disable('x-powered-by')
  app.use((req, res, next) => {
    const correlacion = req.get('X-Correlacion-Id')
    res.set(
      'X-Correlacion-Id',
      UUID.test(correlacion ?? '') ? correlacion : randomUUID(),
    )
    res.set('Cache-Control', 'no-store')
    next()
  })
  app.get('/salud', (_req, res) =>
    res.json({
      estado: 'ok',
      servicio: 'alertas-node',
      version: '1.0.0',
      redis: repo.listo,
      ...estado(),
    }),
  )
  app.use('/suscripciones', (req, _res, next) => {
    const usuarioId = req.get('X-Usuario-Id')
    if (
      !UUID.test(usuarioId ?? '') ||
      !['ciudadano', 'autoridad'].includes(req.get('X-Usuario-Rol'))
    )
      return next(
        new ErrorApi(
          401,
          'no_autenticado',
          'Se requiere la identidad validada por el Gateway.',
        ),
      )
    req.usuarioId = usuarioId
    if (!repo.listo)
      return next(
        new ErrorApi(
          503,
          'dependencia_caida',
          'El servicio de suscripciones no está disponible.',
        ),
      )
    next()
  })
  app.use(express.json({ limit: '16kb' }))
  const publicar = (s) => {
    const { confirmar_antes_de: _fecha, ...publica } = s
    return {
      ...publica,
      enlace_telegram: s.activa ? null : telegram.enlace(s.suscripcion_id),
    }
  }
  app.post('/suscripciones', async (req, res) => {
    if (!telegram.disponible)
      throw new ErrorApi(
        503,
        'dependencia_caida',
        'El bot no está disponible para confirmar la suscripción. Inténtalo más tarde.',
      )
    const sub = await repo.crearApi(validarSuscripcion(req.body), req.usuarioId)
    res
      .status(201)
      .location(`/api/alertas/suscripciones/${sub.suscripcion_id}`)
      .json(publicar(sub))
  })
  app.get('/suscripciones/yo', async (req, res) =>
    res.json((await repo.listar(req.usuarioId)).map(publicar)),
  )
  app.delete('/suscripciones/:id', async (req, res) => {
    if (!UUID.test(req.params.id))
      throw new ErrorApi(
        422,
        'valor_no_aceptable',
        'El identificador de suscripción no es válido.',
      )
    await repo.eliminar(req.params.id, req.usuarioId)
    res.sendStatus(204)
  })
  app.all('/suscripciones', (_req, res, next) => {
    res.set('Allow', 'POST')
    next(
      new ErrorApi(405, 'solicitud_invalida', 'El método no está permitido.'),
    )
  })
  app.use((_req, _res, next) =>
    next(new ErrorApi(404, 'no_encontrado', 'La ruta solicitada no existe.')),
  )
  app.use((error, req, res, _next) => {
    const conocido = error instanceof ErrorApi
    const malJson = ['entity.parse.failed', 'entity.too.large'].includes(
      error.type,
    )
    const status = conocido
      ? error.status
      : malJson
        ? 400
        : !repo.listo
          ? 503
          : 500
    const codigo = conocido
      ? error.codigo
      : malJson
        ? 'solicitud_invalida'
        : !repo.listo
          ? 'dependencia_caida'
          : 'error_interno'
    res
      .status(status)
      .type('application/problem+json')
      .json({
        type: `https://alertabarrio.ec/errores/${codigo}`,
        title: titulos[status] ?? 'Error interno',
        status,
        detail: conocido
          ? error.message
          : malJson
            ? 'El cuerpo JSON no es válido o supera el tamaño permitido.'
            : 'No se pudo completar la solicitud. Inténtalo más tarde.',
        instance: req.originalUrl.split('?')[0],
        codigo,
        ocurrido_en: new Date().toISOString(),
        ...(conocido && error.errores ? { errores: error.errores } : {}),
      })
  })
  return app
}
