import type { Ciudad } from '../lib/api'
import { calcularAfectados, calcularAlturaAgua } from '../lib/simulacion'
import { Icono } from './Icono'

export type Escenario = { lluvia: number; marea: number; verAgua: boolean }

const numero = (valor: number) => valor.toLocaleString('es-EC')

/** Simulador de lluvia y marea (FRONT-003, de Andy): visual y local, no recalcula el riesgo oficial. */
export function Simulador({
  ciudad,
  escenario,
  onCambio,
}: {
  ciudad: Ciudad
  escenario: Escenario
  onCambio: (e: Escenario) => void
}) {
  const { lluvia, marea, verAgua } = escenario
  const alturaAgua = calcularAlturaAgua(lluvia, marea)
  const afectados = calcularAfectados(ciudad, lluvia, marea)

  return (
    <aside className="tarjeta simulador-tarjeta" aria-labelledby="simulador-titulo">
      <div className="simulador-cabecera">
        <span className="icono-cuadro">
          <Icono nombre="ubicacion" />
        </span>
        <span className="etiqueta">ESCENARIO DE PRUEBA</span>
      </div>
      <h3 id="simulador-titulo">¿Qué pasa si llueve más?</h3>
      <p className="subtle">Ajusta lluvia y marea para ver cómo sube el agua en el mapa.</p>
      <label className="rango-simulador">
        <span>
          Lluvia <output>{lluvia} mm</output>
        </span>
        <input
          type="range"
          min="0"
          max="160"
          step="5"
          value={lluvia}
          aria-label="Lluvia en milímetros"
          onChange={(e) => onCambio({ ...escenario, lluvia: Number(e.target.value) })}
        />
      </label>
      <label className="rango-simulador">
        <span>
          Marea <output>{marea.toFixed(1)} m</output>
        </span>
        <input
          type="range"
          min="0"
          max="4"
          step="0.1"
          value={marea}
          aria-label="Marea en metros"
          onChange={(e) => onCambio({ ...escenario, marea: Number(e.target.value) })}
        />
      </label>
      <label className="simulador-ver-agua">
        <input
          type="checkbox"
          checked={verAgua}
          onChange={() => onCambio({ ...escenario, verAgua: !verAgua })}
        />
        Ver el agua simulada en el mapa
      </label>
      <div className="simulador-visual" aria-hidden="true">
        <div
          className="simulador-agua"
          style={{ height: `${Math.min(92, alturaAgua * 21)}%` }}
        />
        <span className="simulador-cota">cota de agua: {alturaAgua} m</span>
      </div>
      <dl className="afectados">
        <div>
          <dt>Viviendas expuestas</dt>
          <dd>{numero(afectados.viviendas)}</dd>
        </div>
        <div>
          <dt>Personas estimadas</dt>
          <dd>{numero(afectados.personas)}</dd>
        </div>
      </dl>
      <p className="simulador-nota">
        Simulación visual para la demo. El recálculo oficial llega desde las capas y
        servicios de riesgo.
      </p>
    </aside>
  )
}
