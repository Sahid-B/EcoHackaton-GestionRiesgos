import { randomUUID } from 'node:crypto'
import { setTimeout as esperar } from 'node:timers/promises'
import { notificacionSchema, formatearAlerta, formatearPronostico } from './contratos.js'
import {
  AlertaExpirada,
  ErrorTelegram,
  SuscripcionCancelada,
  log,
} from './errores.js'

export class Procesador {
  constructor(
    repo,
    telegram,
    {
      reloj = () => Date.now(),
      dormir = esperar,
      registrar = log,
      signal,
    } = {},
  ) {
    Object.assign(this, { repo, telegram, reloj, dormir, registrar, signal })
  }
  async procesar(datos) {
    const evento = notificacionSchema.parse(datos)
    const id = evento.evento_id
    const vence = Date.parse(evento.datos.expira_en)
    const ttl = Math.max(86400, Math.ceil((vence - this.reloj()) / 1000) + 3600)
    if (evento.version > 1)
      this.registrar('version_futura', {
        evento_id: id,
        version: evento.version,
      })
    if (await this.repo.procesado(id)) return 'duplicado'
    if (vence <= this.reloj()) {
      await this.repo.finalizar(id, ttl)
      return 'expirado'
    }
    const token = randomUUID()
    const limite = Math.min(vence, this.reloj() + 35_000)
    while (!(await this.repo.bloquear(id, token))) {
      this.signal?.throwIfAborted()
      if (await this.repo.procesado(id)) return 'duplicado'
      if (this.reloj() >= limite) throw new Error('Evento ocupado')
      await this.dormir(500, undefined, { signal: this.signal })
    }
    let arrendamiento = true
    const renovar = setInterval(() => {
      void this.repo
        .renovar(id, token)
        .then((v) => {
          if (!v) arrendamiento = false
        })
        .catch(() => {
          arrendamiento = false
        })
    }, 5000)
    renovar.unref()
    let enviados = 0
    try {
      // Otro consumidor pudo terminar entre la primera comprobación y el bloqueo.
      if (await this.repo.procesado(id)) return 'duplicado'
      for (const candidato of await this.repo.destinatarios(evento.datos)) {
        this.signal?.throwIfAborted()
        if (!arrendamiento || !(await this.repo.renovar(id, token)))
          throw new Error('Arrendamiento perdido')
        if (vence <= this.reloj()) break
        if (await this.repo.visto(id, candidato.chat_id)) continue
        const actual = await this.repo.leer(candidato.suscripcion_id)
        if (!this.repo.elegible(actual, evento.datos)) continue
        try {
          await this.telegram.enviar(
            candidato.chat_id,
            evento.tipo === 'pronostico_lluvia' ? formatearPronostico(evento) : formatearAlerta(evento),
            {
              vence,
              antesDeEnviar: async () =>
                this.repo.elegible(
                  await this.repo.leer(candidato.suscripcion_id),
                  evento.datos,
                ),
            },
          )
          await this.repo.entregado(id, candidato.chat_id, ttl)
          enviados++
        } catch (error) {
          if (error instanceof AlertaExpirada) break
          if (error instanceof SuscripcionCancelada) continue
          if (
            error instanceof ErrorTelegram &&
            [400, 403].includes(error.codigo)
          ) {
            await this.repo.baja(candidato.chat_id)
            await this.repo.entregado(id, candidato.chat_id, ttl)
            continue
          }
          throw error
        }
      }
      await this.repo.finalizar(id, ttl)
      this.registrar('alerta_procesada', {
        evento_id: id,
        correlacion_id: evento.correlacion_id ?? id,
        enviados,
      })
      return 'procesado'
    } finally {
      clearInterval(renovar)
      await this.repo.desbloquear(id, token).catch(() => {})
    }
  }
}
