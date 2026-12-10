import { useEffect, useRef, useState, type CSSProperties } from 'react'
import type { Ciudad } from '../lib/api'
import { ciudades } from '../lib/riesgo'
import { calcularAfectados, calcularAlturaAgua } from '../lib/simulacion'
import { Icono } from './Icono'

export type Escenario = { lluvia: number; marea: number; verAgua: boolean }
const numero = (valor: number) => valor.toLocaleString('es-EC')

function Casa({ x, y, color, escala = 1 }: { x: number; y: number; color: string; escala?: number }) {
  return <g transform={`translate(${x} ${y}) scale(${escala})`}>
    <path d="M0 36 48 0 96 36v68H0Z" fill={color} />
    <path d="m-8 38 56-43 56 43" fill="none" stroke="#315b4c" strokeWidth="9" strokeLinejoin="round" strokeLinecap="round" />
    <path d="M39 65h23v39H39Z" fill="#315b4c" />
    <rect x="11" y="51" width="18" height="22" rx="2" fill="#f4d79b" />
    <rect x="70" y="51" width="16" height="22" rx="2" fill="#f4d79b" />
    <path d="M20 51v22M11 62h18M78 51v22M70 62h16" stroke={color} strokeWidth="2" />
  </g>
}

/** Escena ilustrativa: sus niveles son los de la demo, no un modelo hidráulico. */
function EscenaBarrio({ lluvia, altura, ciudad }: { lluvia: number; altura: number; ciudad: Ciudad }) {
  const escena = useRef<HTMLDivElement>(null)
  const [animar, setAnimar] = useState(true)
  const [visible, setVisible] = useState(false)
  useEffect(() => {
    const elemento = escena.current
    if (!elemento) return
    if (!('IntersectionObserver' in window)) { setVisible(true); return }
    const observer = new IntersectionObserver(([entrada]) => setVisible(entrada.isIntersecting), { threshold: 0.1 })
    observer.observe(elemento)
    return () => observer.disconnect()
  }, [])
  const gotas = Math.round(lluvia / 160 * 44)
  return <div className="barrio-escena" ref={escena} data-animada={animar && visible}>
    <div className="barrio-escena-cabecera">
      <span><i />{ciudades[ciudad]}<small>Vista ilustrativa</small></span>
      <button type="button" className="barrio-pausa" aria-pressed={animar} onClick={() => setAnimar(v => !v)}>
        <span aria-hidden="true">{animar ? 'Ⅱ' : '▷'}</span>{animar ? 'Pausar' : 'Animar'}
      </button>
    </div>
    <svg viewBox="0 0 640 360" fill="none" aria-hidden="true" className="barrio-paisaje">
      <defs>
        <linearGradient id="barrio-cielo" x1="320" x2="320" y1="0" y2="360" gradientUnits="userSpaceOnUse"><stop stopColor="#dfece7"/><stop offset="1" stopColor="#f7f1df"/></linearGradient>
        <linearGradient id="barrio-agua" x1="320" x2="320" y1="0" y2="200" gradientUnits="userSpaceOnUse"><stop stopColor="#79b5be" stopOpacity=".83"/><stop offset="1" stopColor="#397f92"/></linearGradient>
      </defs>
      <path fill="url(#barrio-cielo)" d="M0 0h640v360H0z"/>
      <circle cx="535" cy="70" r="42" fill="#efd69b" opacity=".4"/><circle cx="535" cy="70" r="28" fill="#e8bc71"/>
      <path d="M0 202c62-69 121-117 205-63s123 31 196-29 169 7 239 59v191H0Z" fill="#b9cdb9"/>
      <path d="M0 225c101-60 154-32 230-3s131 5 201-28 134 1 209 44v122H0Z" fill="#8dae94"/>
      <path d="M0 273c143-56 216-20 319-20s213-44 321-9v116H0Z" fill="#668f77"/>
      <path d="M182 226c37 37 108 35 138 60s40 48 133 74" stroke="#e4d9bc" strokeWidth="25"/>
      <path d="M183 228c40 37 109 35 138 61s42 50 132 71" stroke="#f7efd9" strokeWidth="2" strokeDasharray="10 10"/>
      <g fill="#416f59"><path d="M60 248v-53h5v53Z"/><ellipse cx="63" cy="186" rx="25" ry="30"/><path d="M559 260v-59h5v59Z"/><ellipse cx="562" cy="193" rx="28" ry="35"/><path d="M485 200v-41h4v41Z"/><circle cx="487" cy="151" r="20"/></g>
      <Casa x={124} y={158} color="#f5edd9" escala={0.86}/><Casa x={268} y={130} color="#e4c78c" escala={0.8}/><Casa x={406} y={183} color="#c5ded2" escala={0.85}/>
      <g stroke="#d8e5d4" strokeWidth="3" strokeLinecap="round"><path d="m38 288 7-10m-2 14 12-5m468 11 6-12m-1 16 10-9m-187 2 7-11m-3 16 12-6"/></g>
      <g className="barrio-nubes" style={{ opacity: 0.45 + lluvia / 300 }}>
        <path d="M60 77c-20 0-24-26-5-34 1-30 44-38 58-12 27-12 48 12 39 31 25 3 25 30 1 30H63" fill="#819d98"/>
        <path d="M239 79c-20-2-21-28 0-31 6-32 48-30 58-5 22-8 43 9 38 28 17 7 9 27-8 25h-78" fill="#a0b6ae"/>
        <path d="M380 66c-19 1-24-20-8-30 8-27 42-25 52-6 25-9 42 16 28 30 15 10 10 25-10 25h-60" fill="#819d98"/>
      </g>
      <g className="barrio-lluvia" stroke="#659ca9" strokeWidth="2" strokeLinecap="round" opacity=".65">
        {Array.from({ length: gotas }, (_, i) => <path key={i} className="barrio-gota" d={`M${45 + i * 83 % 550} ${78 + i * 37 % 150}l-5 13`} style={{ animationDelay: `${-(i * 0.17)}s`, animationDuration: `${1.2 - lluvia / 320}s` }} />)}
      </g>
      <g className="barrio-nivel" style={{ transform: `translateY(${301 - altura * 20}px)` }}>
        <path d="M-40 14Q0 2 40 14T120 14T200 14T280 14T360 14T440 14T520 14T600 14T680 14V240H-40Z" fill="url(#barrio-agua)"/>
        <g className="barrio-olas"><path d="M-80 14Q-40 2 0 14T80 14T160 14T240 14T320 14T400 14T480 14T560 14T640 14T720 14" stroke="#e2f4ec" strokeWidth="2" opacity=".75"/><path d="M-30 49h64m55 20h85m80-26h70m95 30h98m-325 31h83m240-51h50" stroke="#d5efec" strokeWidth="2" strokeLinecap="round" opacity=".45"/></g>
      </g>
    </svg>
    <div className="barrio-escena-pie"><span>Nivel visual · demo</span><strong><small>cota de agua: </small>{altura.toFixed(1)} <small>m</small></strong></div>
  </div>
}

export function Simulador({ ciudad, escenario, onCambio }: { ciudad: Ciudad; escenario: Escenario; onCambio: (e: Escenario) => void }) {
  const { lluvia, marea, verAgua } = escenario
  const alturaAgua = calcularAlturaAgua(lluvia, marea)
  const afectados = calcularAfectados(ciudad, lluvia, marea)
  return <aside className="tarjeta simulador-tarjeta simulador-barrio" aria-labelledby="simulador-titulo">
    <div className="simulador-distribucion">
      <div className="simulador-ajustes">
        <div className="simulador-cabecera"><span className="icono-cuadro"><Icono nombre="ubicacion" /></span><span className="etiqueta">EXPLORA UN ESCENARIO</span></div>
        <h3 id="simulador-titulo">¿Qué pasa si<br/><em>llueve más?</em></h3>
        <p className="simulador-descripcion">Mueve los controles y observa cómo cambia el paisaje. Tú eliges la lluvia y la marea.</p>
        <label className="rango-simulador"><span>Lluvia <output>{lluvia} <small>mm</small></output></span>
          <input type="range" min="0" max="160" step="5" value={lluvia} aria-label="Lluvia en milímetros" onChange={e => onCambio({ ...escenario, lluvia: Number(e.target.value) })} style={{ '--avance': `${lluvia / 160 * 100}%` } as CSSProperties}/>
          <span className="rango-extremos"><small>Sin lluvia</small><small>160 mm</small></span>
        </label>
        <label className="rango-simulador"><span>Marea <output>{marea.toFixed(1)} <small>m</small></output></span>
          <input type="range" min="0" max="4" step="0.1" value={marea} aria-label="Marea en metros" onChange={e => onCambio({ ...escenario, marea: Number(e.target.value) })} style={{ '--avance': `${marea / 4 * 100}%` } as CSSProperties}/>
          <span className="rango-extremos"><small>0 m</small><small>4 m</small></span>
        </label>
        <label className="simulador-ver-agua"><input type="checkbox" checked={verAgua} onChange={() => onCambio({ ...escenario, verAgua: !verAgua })}/>Ver el agua simulada en el mapa</label>
      </div>
      <EscenaBarrio lluvia={lluvia} altura={alturaAgua} ciudad={ciudad}/>
    </div>
    <dl className="afectados"><div><dt>Viviendas expuestas · demo</dt><dd>{numero(afectados.viviendas)}</dd></div><div><dt>Personas estimadas · demo</dt><dd>{numero(afectados.personas)}</dd></div></dl>
    <p className="simulador-nota">Escenario ilustrativo con estimaciones de demostración. No es un pronóstico ni un cálculo oficial del riesgo.</p>
  </aside>
}
