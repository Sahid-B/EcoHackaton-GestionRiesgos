import { useState, type FormEvent } from 'react'
import { acceder, type Ciudad, type Sesion } from '../lib/api'
import { ciudades } from '../lib/riesgo'
import { Icono } from './Icono'

/** Entrar o crear cuenta de ciudadano: reportar y suscribirse exigen sesión. */
export function Acceso({
  motivo,
  onSesion,
}: {
  motivo: string
  onSesion: (sesion: Sesion) => void
}) {
  const [modo, setModo] = useState<'entrar' | 'registro'>('entrar')
  const [enviando, setEnviando] = useState(false)
  const [error, setError] = useState('')

  async function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault()
    const f = new FormData(evento.currentTarget)
    const texto = (campo: string) => String(f.get(campo) ?? '')
    setEnviando(true)
    setError('')
    try {
      onSesion(
        await acceder(
          modo === 'entrar'
            ? { modo, correo: texto('correo'), password: texto('password') }
            : {
                modo,
                correo: texto('correo'),
                password: texto('password'),
                nombre: texto('nombre'),
                ciudad: texto('ciudad') as Ciudad,
              },
        ),
      )
    } catch (fallo) {
      setError(fallo instanceof Error ? fallo.message : 'No pudimos entrar.')
    } finally {
      setEnviando(false)
    }
  }

  return (
    <div className="acceso">
      <p className="acceso-motivo">{motivo}</p>
      <div className="acceso-pestanas" role="group" aria-label="Tipo de acceso">
        <button
          type="button"
          aria-pressed={modo === 'entrar'}
          onClick={() => setModo('entrar')}
        >
          Entrar
        </button>
        <button
          type="button"
          aria-pressed={modo === 'registro'}
          onClick={() => setModo('registro')}
        >
          Crear cuenta
        </button>
      </div>
      <form className="formulario" onSubmit={(e) => void enviar(e)}>
        {modo === 'registro' && (
          <label>
            Nombre
            <input name="nombre" autoComplete="name" minLength={3} maxLength={120} required />
          </label>
        )}
        <label>
          Correo
          <input name="correo" type="email" autoComplete="email" maxLength={160} required />
        </label>
        <label>
          Contraseña
          <input
            name="password"
            type="password"
            autoComplete={modo === 'entrar' ? 'current-password' : 'new-password'}
            minLength={modo === 'registro' ? 10 : undefined}
            maxLength={128}
            required
          />
        </label>
        {modo === 'registro' && (
          <label>
            Ciudad
            <select name="ciudad" required defaultValue="guayaquil">
              {Object.entries(ciudades).map(([slug, nombre]) => (
                <option key={slug} value={slug}>
                  {nombre}
                </option>
              ))}
            </select>
          </label>
        )}
        {error && (
          <p className="error-formulario" role="alert">
            {error}
          </p>
        )}
        <button className="boton boton-principal" type="submit" disabled={enviando}>
          {enviando ? 'Un momento…' : modo === 'entrar' ? 'Entrar a mi cuenta' : 'Crear mi cuenta'}
          <Icono nombre="flecha" size={17} />
        </button>
      </form>
    </div>
  )
}
