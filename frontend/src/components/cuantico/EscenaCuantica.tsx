import { useId, type CSSProperties } from 'react'
import {
  barriosCuanticos,
  ocupacionIlustrativa,
  repartoIlustrativo,
  type SolucionCuantica,
} from '../../lib/cuantico'

export type FaseCuantica = 'reto' | 'opciones' | 'resultado'

export function CasaCuantica({ refugio = false }: { refugio?: boolean }) {
  return (
    <svg viewBox="0 0 48 48" fill="none" aria-hidden="true">
      <path d="M6 22 24 8l18 14v20H6Z" fill="currentColor" opacity=".15" />
      <path
        d="M5 23 24 8l19 15M9 21v19h30V21"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinejoin="round"
      />
      {refugio ? (
        <path
          d="m17 27 5 5 10-12"
          stroke="currentColor"
          strokeWidth="2.7"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ) : (
        <>
          <path d="M20 40V28h8v12" stroke="currentColor" strokeWidth="2" />
          <path d="M13 25h3m16 0h3" stroke="currentColor" strokeWidth="2.5" />
        </>
      )}
    </svg>
  )
}

function Edificio({ x, y, altura }: { x: number; y: number; altura: number }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <path d={`M0 0 27-16 54 0 27 16Z`} fill="#24494a" />
      <path d={`M0 0v-${altura}l27 16v${altura}Z`} fill="#204344" />
      <path d={`m27 16 27-16v-${altura}L27 ${16 - altura}Z`} fill="#153536" />
      <path
        d={`M0-${altura} 27 ${-16 - altura} 54-${altura} 27 ${16 - altura}Z`}
        fill="#315859"
      />
      <path
        d={`M7 ${8 - altura}v8m9-2v8m20-8v8m10-14v8`}
        stroke="#629289"
        strokeWidth="2"
        opacity=".45"
      />
    </g>
  )
}

export function EscenaCuantica({
  fase,
  opcion,
  solucion,
  capacidades,
  reducirMovimiento,
}: {
  fase: FaseCuantica
  opcion: number
  solucion: SolucionCuantica | null
  capacidades: number[]
  reducirMovimiento: boolean
}) {
  const uid = useId().replace(/:/g, '')
  const destinos =
    fase === 'resultado'
      ? barriosCuanticos.map((b) => {
          const a = solucion?.asignacion.find((a) => a.barrio === b.nombre)
          return a ? 'AB'.indexOf(a.refugio) : -1
        })
      : repartoIlustrativo(fase === 'reto' ? 0 : opcion)
  const ocupaciones = ocupacionIlustrativa(destinos)
  const completa = fase === 'resultado' && !!solucion
  const camino = (i: number, r: number) => {
    const inicio = barriosCuanticos[i].y
    const fin = (r === 0 ? 180 : 420) + (i - 1) * 20
    return `M 270 ${inicio} C 425 ${inicio}, 510 ${fin}, 715 ${fin}`
  }

  return (
    <div
      className={`q-escena q-fase-${fase}`}
      data-testid="cuantico-escena"
      data-fase={fase}
    >
      <div className="q-escena-rotulo">
        <span className="q-punto-luz" />
        CIUDAD DE EJEMPLO <span>Esquema ilustrativo</span>
      </div>
      <svg
        className="q-ciudad"
        viewBox="0 0 960 600"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <defs>
          <pattern
            id={`${uid}-grid`}
            width="48"
            height="48"
            patternTransform="rotate(-26)"
            patternUnits="userSpaceOnUse"
          >
            <path
              d="M48 0H0v48"
              fill="none"
              stroke="#548e83"
              strokeWidth=".6"
              opacity=".11"
            />
          </pattern>
          <radialGradient id={`${uid}-halo`}>
            <stop stopColor="#7ee0c4" stopOpacity=".12" />
            <stop offset="1" stopColor="#7ee0c4" stopOpacity="0" />
          </radialGradient>
        </defs>
        <rect width="960" height="600" fill={`url(#${uid}-grid)`} />
        <ellipse
          cx="500"
          cy="300"
          rx="290"
          ry="260"
          fill={`url(#${uid}-halo)`}
        />
        <path
          d="M365-40c-70 130 200 130 120 275S310 460 460 640"
          fill="none"
          stroke="#173c45"
          strokeWidth="46"
        />
        <path
          d="M365-40c-70 130 200 130 120 275S310 460 460 640"
          fill="none"
          stroke="#78c9d7"
          strokeWidth="1"
          opacity=".2"
        />
        <g opacity=".7">
          <Edificio x={350} y={190} altura={46} />
          <Edificio x={430} y={140} altura={32} />
          <Edificio x={565} y={245} altura={64} />
          <Edificio x={355} y={420} altura={48} />
          <Edificio x={535} y={490} altura={42} />
          <Edificio x={595} y={365} altura={26} />
        </g>
        {barriosCuanticos.flatMap((_, i) =>
          [0, 1].map((r) => (
            <path
              key={`${i}-${r}`}
              d={camino(i, r)}
              fill="none"
              stroke="#9bbab0"
              strokeWidth="1"
              strokeDasharray="3 9"
              opacity=".15"
              vectorEffect="non-scaling-stroke"
            />
          )),
        )}
        {barriosCuanticos.map((b, i) =>
          destinos[i] < 0 ? null : (
            <g
              key={b.nombre}
              className="q-trayecto"
              style={{ '--ruta-color': b.color } as CSSProperties}
            >
              <path
                d={camino(i, destinos[i])}
                fill="none"
                stroke={b.color}
                strokeWidth="12"
                opacity=".06"
              />
              <path
                d={camino(i, destinos[i])}
                fill="none"
                stroke={b.color}
                strokeWidth="2.6"
                opacity={fase === 'reto' ? '.5' : '.95'}
                vectorEffect="non-scaling-stroke"
              />
              {!reducirMovimiento && (
                <g className="q-viajero">
                  <circle r="4" fill={b.color}>
                    <animateMotion
                      dur={`${3.4 + i * 0.6}s`}
                      path={camino(i, destinos[i])}
                      repeatCount="indefinite"
                    />
                  </circle>
                  <circle r="10" fill={b.color} opacity=".14">
                    <animateMotion
                      dur={`${3.4 + i * 0.6}s`}
                      path={camino(i, destinos[i])}
                      repeatCount="indefinite"
                    />
                  </circle>
                </g>
              )}
            </g>
          ),
        )}
      </svg>
      {barriosCuanticos.map((b, i) => (
        <div
          key={b.nombre}
          className="q-nodo q-barrio"
          style={
            { top: `${b.y / 6}%`, '--nodo-color': b.color } as CSSProperties
          }
        >
          <span className="q-icono-casa">
            <CasaCuantica />
          </span>
          <div>
            <strong>{b.nombre}</strong>
            <span>{b.personas} personas</span>
          </div>
          <div className="q-familias" aria-hidden="true">
            {Array.from({ length: 5 }, (_, n) => (
              <i key={n} style={{ animationDelay: `${(i * 5 + n) * 0.09}s` }} />
            ))}
          </div>
        </div>
      ))}
      {[0, 1].map((r) => {
        const excedido = ocupaciones[r] > capacidades[r]
        return (
          <div
            key={r}
            className={`q-nodo q-refugio ${excedido ? 'q-excedido' : completa ? 'q-confirmado' : ''}`}
            style={{ top: r === 0 ? '30%' : '70%' }}
          >
            <span className="q-icono-casa">
              <CasaCuantica refugio />
            </span>
            <strong>Refugio {'AB'[r]}</strong>
            <span className="q-cupo">
              {ocupaciones[r]} <small>de {capacidades[r]} plazas</small>
            </span>
            <div
              className="q-ocupacion"
              role="meter"
              aria-label={`Ocupación del refugio ${'AB'[r]}`}
              aria-valuenow={ocupaciones[r]}
              aria-valuemin={0}
              aria-valuemax={Math.max(capacidades[r], ocupaciones[r], 1)}
            >
              <i
                style={{
                  width: `${Math.min(100, (ocupaciones[r] / Math.max(1, capacidades[r])) * 100)}%`,
                }}
              />
            </div>
            <span className="q-refugio-estado">
              {excedido
                ? 'Faltan plazas'
                : completa
                  ? 'Capacidad respetada'
                  : ocupaciones[r] === 0
                    ? 'Plazas disponibles'
                    : 'Reparto por comprobar'}
            </span>
          </div>
        )
      })}
      <div className="q-chip" aria-hidden="true">
        <div className="q-chip-orbita" />
        <div className="q-chip-centro">
          {fase === 'resultado' ? '✓' : fase === 'opciones' ? '↔' : '?'}
        </div>
        <span>
          {fase === 'opciones'
            ? 'Otras posibilidades'
            : fase === 'resultado'
              ? 'Una propuesta'
              : 'Tres decisiones'}
        </span>
      </div>
      <div className="q-escena-pie">
        <span>
          <i style={{ background: '#ffb59f' }} />
          Barrio A
        </span>
        <span>
          <i style={{ background: '#a9ccff' }} />
          Barrio B
        </span>
        <span>
          <i style={{ background: '#a5e6b6' }} />
          Barrio C
        </span>
        <small>Los trazos explican el reparto; no son rutas geográficas.</small>
      </div>
    </div>
  )
}
