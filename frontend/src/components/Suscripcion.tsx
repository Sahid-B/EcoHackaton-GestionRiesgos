import { useState, type FormEvent } from 'react'
import {
  ErrorApi,
  suscribir,
  type Ciudad,
  type Nivel,
  type Sesion,
  type SuscripcionCreada,
} from '../lib/api'
import { ciudades, type Coordenada } from '../lib/riesgo'
import { Acceso } from './Acceso'
import { Icono } from './Icono'

const nivelesAlerta: Record<Nivel, string> = {
  verde: 'Todas las novedades',
  amarillo: 'Desde riesgo bajo',
  naranja: 'Desde riesgo alto (recomendado)',
  rojo: 'Solo peligro inminente',
}

/** Contenido del diálogo «Recibir alertas»: suscribe un chat de Telegram al punto consultado. */
export function Suscripcion({
  sesion,
  punto,
  ciudad,
  onSesion,
  onCaducada,
  onCerrar,
}: {
  sesion: Sesion | null
  punto: Coordenada
  ciudad: Ciudad
  onSesion: (sesion: Sesion) => void
  onCaducada: () => void
  onCerrar: () => void
}) {
  const [enviando, setEnviando] = useState(false)
  const [error, setError] = useState('')
  const [hecho, setHecho] = useState<SuscripcionCreada | null>(null)

  async function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault()
    if (!sesion) return
    const f = new FormData(evento.currentTarget)
    setEnviando(true)
    setError('')
    try {
      const resultado = await suscribir(sesion, {
        chat_id: String(f.get('chat_id') ?? ''),
        ciudad,
        punto,
        radio_m: Number(f.get('radio_m')),
        nivel_minimo: String(f.get('nivel_minimo')) as Nivel,
      })
      setHecho(resultado)
    } catch (fallo) {
      if (fallo instanceof ErrorApi && fallo.status === 401) onCaducada()
      setError(fallo instanceof Error ? fallo.message : 'No pudimos suscribirte.')
    } finally {
      setEnviando(false)
    }
  }

  return (
    <>
      <div className="dialogo-cabecera">
        <span className="icono-cuadro">
          <Icono nombre="campana" />
        </span>
        <button className="boton-icono" aria-label="Cerrar alertas" onClick={onCerrar}>
          <Icono nombre="cerrar" />
        </button>
      </div>
      <p className="etiqueta">ALERTAS EN TELEGRAM</p>
      <h2 id="suscripcion-titulo">Recibe avisos de esta zona</h2>
      {hecho ? (
        <>
          <p role="status">
            {hecho.activa
              ? `Listo. Te escribiremos por Telegram si el riesgo sube cerca de ${ciudades[ciudad]}.`
              : 'Falta un paso: abre Telegram y confirma esta suscripción con tu bot. El enlace vence en 15 minutos; hasta confirmar no recibirás alertas.'}
          </p>
          {!hecho.activa && hecho.enlace_telegram && (
            <a className="boton boton-principal" href={hecho.enlace_telegram} target="_blank" rel="noopener noreferrer">
              Confirmar en Telegram
            </a>
          )}
          <button className="boton boton-principal" onClick={onCerrar}>
            Entendido
            <Icono nombre="check" size={18} />
          </button>
        </>
      ) : !sesion ? (
        <Acceso motivo="Entra para activar las alertas de este punto." onSesion={onSesion} />
      ) : (
        <form className="formulario" onSubmit={(e) => void enviar(e)}>
          <p className="subtle">
            Escribe <strong>/start</strong> a <a href="https://t.me/AlertaBarrioEC_bot" target="_blank" rel="noopener noreferrer">@AlertaBarrioEC_bot</a> en Telegram y copia aquí el
            número de chat que te responde. Punto: {punto.lat.toFixed(6)}, {punto.lon.toFixed(6)} (
            {ciudades[ciudad]}).
          </p>
          <label>
            ID de chat de Telegram
            <input
              name="chat_id"
              inputMode="numeric"
              pattern="-?[0-9]{1,20}"
              placeholder="123456789"
              required
            />
          </label>
          <label>
            Avisarme
            <select name="nivel_minimo" defaultValue="naranja">
              {Object.entries(nivelesAlerta).map(([valor, texto]) => (
                <option key={valor} value={valor}>
                  {texto}
                </option>
              ))}
            </select>
          </label>
          <label>
            Distancia
            <select name="radio_m" defaultValue="1000">
              <option value="500">500 m alrededor</option>
              <option value="1000">1 km alrededor</option>
              <option value="3000">3 km alrededor</option>
            </select>
          </label>
          {error && (
            <p className="error-formulario" role="alert">
              {error}
            </p>
          )}
          <button className="boton boton-principal" type="submit" disabled={enviando}>
            {enviando ? 'Activando…' : 'Activar alertas'}
            <Icono nombre="campana" size={17} />
          </button>
        </form>
      )}
    </>
  )
}
