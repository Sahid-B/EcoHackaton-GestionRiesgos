import { useEffect, useRef, useState } from 'react'
import evidenciaIBM from '../../../docs/evidencias/cuantico-ibm.json'
import { type ResultadoCuantico } from '../lib/cuantico'
import { EscenaCuantica, type FaseCuantica } from './cuantico/EscenaCuantica'
import './laboratorio-cuantico.css'

type Trabajo = {
  id: string
  estado: string
  job_id: string | null
  backend: string | null
  resultado: ResultadoCuantico | null
  error: string | null
}
type Salud = { ibm_configurado: boolean; envio_habilitado: boolean }
const pruebaGuardada = evidenciaIBM as ResultadoCuantico
const fechaPrueba = new Intl.DateTimeFormat('es-EC', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
}).format(new Date(evidenciaIBM.evidencia.registrada_en))
const pasos: { id: FaseCuantica; nombre: string; descripcion: string }[] = [
  {
    id: 'reto',
    nombre: 'El reto',
    descripcion: 'Tres barrios necesitan un lugar.',
  },
  {
    id: 'opciones',
    nombre: 'Las posibilidades',
    descripcion: 'Cada decisión cambia el reparto.',
  },
  {
    id: 'resultado',
    nombre: 'La propuesta',
    descripcion: 'Comprobamos que haya espacio.',
  },
]

async function pedir<T>(ruta: string, opciones?: RequestInit): Promise<T> {
  const respuesta = await fetch(`/laboratorio-api/${ruta}`, {
    ...opciones,
    cache: 'no-store',
  })
  const cuerpo = await respuesta.json().catch(() => null)
  if (!respuesta.ok) {
    const detalle = cuerpo?.detail
    throw new Error(
      typeof detalle === 'string'
        ? detalle
        : (detalle?.mensaje ??
          'No se pudo completar la consulta al laboratorio.'),
    )
  }
  return cuerpo as T
}

export default function LaboratorioCuantico() {
  const [capacidadA, setCapacidadA] = useState(
    pruebaGuardada.escenario.capacidad_a,
  )
  const [capacidadB, setCapacidadB] = useState(
    pruebaGuardada.escenario.capacidad_b,
  )
  const [salud, setSalud] = useState<Salud | null>(null)
  const [resultado, setResultado] = useState<ResultadoCuantico | null>(
    pruebaGuardada,
  )
  const [guardada, setGuardada] = useState(true)
  const [trabajo, setTrabajo] = useState<Trabajo | null>(null)
  const [error, setError] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [claveOperador, setClaveOperador] = useState('')
  const [confirmado, setConfirmado] = useState(false)
  const [idConsulta, setIdConsulta] = useState('')
  const [fase, setFase] = useState<FaseCuantica>('reto')
  const [opcion, setOpcion] = useState(0)
  const [reproduciendo, setReproduciendo] = useState(false)
  const [presentacion, setPresentacion] = useState(false)
  const panel = useRef<HTMLDivElement>(null)
  const cerrarPresentacion = useRef<HTMLButtonElement>(null)
  const [reducirMovimiento, setReducirMovimiento] = useState(
    () => window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  )
  const pendiente =
    !!trabajo &&
    !['DONE', 'ERROR', 'CANCELLED', 'ENVIO_INCIERTO'].includes(trabajo.estado)
  const bloqueado = ocupado || pendiente
  const real = resultado?.origen === 'ibm_hardware'
  const solucion = resultado?.cuantica ?? null
  const capacidades =
    fase === 'resultado' && resultado
      ? [resultado.escenario.capacidad_a, resultado.escenario.capacidad_b]
      : [capacidadA, capacidadB]

  useEffect(() => {
    if (!presentacion) return
    const anterior =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null
    const desborde = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    cerrarPresentacion.current?.focus()
    const teclado = (evento: KeyboardEvent) => {
      if (evento.key === 'Escape') {
        setPresentacion(false)
        return
      }
      if (evento.key !== 'Tab') return
      const botones = [
        ...(panel.current?.querySelectorAll<HTMLButtonElement>(
          'button:not(:disabled)',
        ) ?? []),
      ]
      const primero = botones[0],
        ultimo = botones[botones.length - 1]
      if (evento.shiftKey && document.activeElement === primero) {
        evento.preventDefault()
        ultimo?.focus()
      } else if (!evento.shiftKey && document.activeElement === ultimo) {
        evento.preventDefault()
        primero?.focus()
      }
    }
    document.addEventListener('keydown', teclado)
    return () => {
      document.body.style.overflow = desborde
      document.removeEventListener('keydown', teclado)
      anterior?.focus({ preventScroll: true })
    }
  }, [presentacion])

  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)')
    const cambiar = () => setReducirMovimiento(media.matches)
    media.addEventListener('change', cambiar)
    return () => media.removeEventListener('change', cambiar)
  }, [])

  useEffect(() => {
    let vigente = true
    void pedir<Salud>('salud')
      .then((d) => {
        if (vigente) setSalud(d)
      })
      .catch(() => {
        if (vigente) setSalud(null)
      })
    return () => {
      vigente = false
    }
  }, [])

  useEffect(() => {
    if (!reproduciendo) return
    if (reducirMovimiento) {
      setFase('resultado')
      setReproduciendo(false)
      return
    }
    let instante = 0
    const reloj = window.setInterval(() => {
      instante++
      if (instante < 3) setFase('reto')
      else if (instante < 11) {
        setFase('opciones')
        setOpcion(instante - 3)
      } else {
        setFase('resultado')
        setReproduciendo(false)
      }
    }, 700)
    return () => window.clearInterval(reloj)
  }, [reproduciendo, reducirMovimiento])

  function mostrarResultado(d: ResultadoCuantico, esGuardada = false) {
    setResultado(d)
    setGuardada(esGuardada)
    setCapacidadA(d.escenario.capacidad_a)
    setCapacidadB(d.escenario.capacidad_b)
    setFase('resultado')
    setReproduciendo(false)
  }

  useEffect(() => {
    if (!pendiente || !trabajo) return
    let vigente = true
    const timer = window.setInterval(() => {
      void pedir<Trabajo>(`trabajos/${trabajo.id}`)
        .then((d) => {
          if (!vigente) return
          setTrabajo(d)
          if (d.resultado) mostrarResultado(d.resultado)
          setError(d.error ?? '')
        })
        .catch((e) => {
          if (vigente) setError(e.message)
        })
    }, 10000)
    return () => {
      vigente = false
      window.clearInterval(timer)
    }
  }, [pendiente, trabajo?.id])

  function demostracion(saltar = false) {
    setError('')
    setTrabajo(null)
    setResultado(pruebaGuardada)
    setGuardada(true)
    setCapacidadA(pruebaGuardada.escenario.capacidad_a)
    setCapacidadB(pruebaGuardada.escenario.capacidad_b)
    setOpcion(0)
    setFase(saltar || reducirMovimiento ? 'resultado' : 'reto')
    setReproduciendo(!saltar && !reducirMovimiento)
  }

  function cambiarCapacidad(a: number, b: number) {
    setCapacidadA(a)
    setCapacidadB(b)
    setResultado(null)
    setGuardada(false)
    setReproduciendo(false)
    setFase('reto')
    setError('')
    setTrabajo(null)
  }

  async function ejecutar(ibm: boolean) {
    setOcupado(true)
    setError('')
    setResultado(null)
    setGuardada(false)
    setReproduciendo(false)
    setFase('opciones')
    try {
      const body = JSON.stringify({
        capacidad_a: capacidadA,
        capacidad_b: capacidadB,
      })
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      }
      if (ibm) {
        headers['X-Cuantico-Operador'] = claveOperador
        headers['X-Solicitud-Id'] = crypto.randomUUID()
        const d = await pedir<Trabajo>('trabajos', {
          method: 'POST',
          headers,
          body,
        })
        setTrabajo(d)
        setIdConsulta(d.id)
        setConfirmado(false)
      } else {
        setTrabajo(null)
        mostrarResultado(
          await pedir<ResultadoCuantico>('simulaciones', {
            method: 'POST',
            headers,
            body,
          }),
        )
      }
    } catch (e) {
      setFase('reto')
      setError(
        e instanceof Error ? e.message : 'No se pudo iniciar el experimento.',
      )
    } finally {
      setOcupado(false)
    }
  }

  async function recuperar() {
    if (!/^[0-9a-f-]{36}$/i.test(idConsulta)) {
      setError('Introduce un ID de trabajo del laboratorio válido.')
      return
    }
    setOcupado(true)
    setError('')
    setReproduciendo(false)
    try {
      const d = await pedir<Trabajo>(`trabajos/${idConsulta}`)
      setTrabajo(d)
      setError(d.error ?? '')
      if (d.resultado) mostrarResultado(d.resultado)
      else {
        setResultado(null)
        setFase('opciones')
      }
    } catch (e) {
      setError(
        e instanceof Error ? e.message : 'No se pudo recuperar el trabajo.',
      )
    } finally {
      setOcupado(false)
    }
  }

  const tituloFase =
    fase === 'reto'
      ? '¿Hay espacio para todos?'
      : fase === 'opciones'
        ? 'Una elección cambia la ciudad.'
        : solucion
          ? 'Cada barrio encuentra su lugar.'
          : 'Todavía falta una opción válida.'
  const mensajeFase =
    fase === 'reto'
      ? 'Si todos llegan al mismo refugio, pueden faltar plazas. Necesitamos repartir mejor a las familias.'
      : fase === 'opciones'
        ? 'Visualizamos distintas asignaciones. Cambiar el destino de un barrio cambia el espacio disponible.'
        : solucion
          ? 'La propuesta elegida distribuye a las 100 personas sin superar la capacidad de los refugios.'
          : 'En esta ejecución no encontramos una muestra que respete las capacidades. No la presentamos como una solución.'

  return (
    <section
      className="laboratorio q-laboratorio"
      aria-labelledby="laboratorio-titulo"
    >
      <a className="q-volver" href="#ayuda">
        ← Volver a AlertaBarrio
      </a>
      <div className="q-hero">
        <div className="q-hero-texto">
          <p className="q-sobretitulo">
            <span className="q-simbolo" aria-hidden="true">
              ✧
            </span>{' '}
            ALERTABARRIO LAB <span>/</span> IBM QUANTUM
          </p>
          <h1 id="laboratorio-titulo">
            Un lugar
            <br />
            para <em>todos.</em>
          </h1>
          <p className="q-bajada">
            Tres barrios. Dos refugios. Descubre cómo un experimento cuántico
            explora el reparto de las familias.
          </p>
          <button
            className="q-abrir-presentacion"
            disabled={bloqueado}
            onClick={() => {
              setPresentacion(true)
              demostracion()
            }}
          >
            Ver en grande <span aria-hidden="true">↗</span>
          </button>
        </div>
        <div className="q-hero-sello">
          <div className="q-sello-orbitas" aria-hidden="true">
            <i />
            <i />
            <i />
            <b>Q</b>
          </div>
          <p>
            Tecnología emergente.
            <br />
            <strong>Una prueba real.</strong>
          </p>
        </div>
      </div>

      <div
        ref={panel}
        className={`q-demostracion ${presentacion ? 'q-presentacion' : ''}`}
        role={presentacion ? 'dialog' : undefined}
        aria-modal={presentacion ? true : undefined}
        aria-label={
          presentacion
            ? 'Demostración visual de computación cuántica'
            : undefined
        }
      >
        <div className="q-demostracion-cabecera">
          <span className="q-live">
            <i />
            {resultado
              ? real
                ? guardada
                  ? 'Prueba real de IBM · guardada'
                  : 'Resultado de hardware IBM'
                : 'Simulación local'
              : 'Tu escenario de prueba'}
          </span>
          <span>DATOS SINTÉTICOS · DEMOSTRACIÓN ACADÉMICA</span>
          {presentacion ? (
            <button
              ref={cerrarPresentacion}
              className="q-ampliar"
              onClick={() => setPresentacion(false)}
              aria-label="Salir del modo presentación"
            >
              Cerrar <span aria-hidden="true">×</span>
            </button>
          ) : (
            <button className="q-ampliar" onClick={() => setPresentacion(true)}>
              Ampliar <span aria-hidden="true">↗</span>
            </button>
          )}
        </div>
        <div className="q-pasos" aria-label="Etapas de la demostración">
          {pasos.map((p, i) => (
            <button
              key={p.id}
              className={fase === p.id ? 'q-paso-activo' : ''}
              aria-current={fase === p.id ? 'step' : undefined}
              disabled={bloqueado || (p.id === 'resultado' && !resultado)}
              onClick={() => {
                setReproduciendo(false)
                setFase(p.id)
              }}
            >
              <span>0{i + 1}</span>
              <div>
                <strong>{p.nombre}</strong>
                <small>{p.descripcion}</small>
              </div>
            </button>
          ))}
        </div>
        <EscenaCuantica
          fase={fase}
          opcion={opcion}
          solucion={solucion}
          capacidades={capacidades}
          reducirMovimiento={reducirMovimiento}
        />
        <div className="q-narracion" aria-live="polite">
          <span className="q-narracion-numero">
            {fase === 'reto' ? '01' : fase === 'opciones' ? '02' : '03'}
          </span>
          <div>
            <h2>{tituloFase}</h2>
            <p>{mensajeFase}</p>
          </div>
          {fase === 'resultado' && solucion && (
            <span className="q-resultado-sello">
              ✓ Capacidad
              <br />
              respetada
            </span>
          )}
        </div>
        <div className="q-acciones">
          <button
            className="q-boton-principal"
            disabled={bloqueado}
            onClick={() =>
              reproduciendo ? setReproduciendo(false) : demostracion()
            }
          >
            <span aria-hidden="true">{reproduciendo ? 'Ⅱ' : '▶'}</span>
            {reproduciendo ? 'Detener animación' : 'Ver la demostración'}
          </button>
          <button
            className="q-boton-texto"
            disabled={bloqueado}
            onClick={() => demostracion(true)}
          >
            Mostrar la prueba de IBM <span aria-hidden="true">↗</span>
          </button>
          <p>
            Reproduce la prueba guardada del {fechaPrueba}.<br />
            No envía trabajos nuevos ni consume cupo.
          </p>
        </div>
      </div>

      {pendiente && (
        <p className="q-nota" role="status">
          IBM está preparando o ejecutando el trabajo. El esquema es
          explicativo; todavía esperamos su resultado.
        </p>
      )}
      {error && (
        <p className="error-formulario" role="alert">
          {error}
        </p>
      )}
      {fase === 'resultado' && resultado && (
        <div className="q-conclusion" aria-live="polite">
          <div className="q-comparacion-icono" aria-hidden="true">
            {solucion ? '✓' : '?'}
          </div>
          <div>
            <p className="q-sobretitulo">
              {real
                ? 'DE UN CIRCUITO REAL A UNA PROPUESTA VISIBLE'
                : 'LO QUE MUESTRA ESTA SIMULACIÓN'}
            </p>
            <h2>
              {solucion
                ? resultado.brecha_porcentaje === 0
                  ? 'Dos métodos. El mismo mejor reparto.'
                  : 'Una propuesta que podemos comprobar.'
                : 'Este intento necesita revisarse.'}
            </h2>
            <p>
              {solucion
                ? resultado.brecha_porcentaje === 0
                  ? 'La mejor muestra válida coincidió con la solución del cálculo clásico en este pequeño ejemplo.'
                  : 'Obtuvimos una asignación válida; el cálculo clásico permite comprobar cuánto se aleja de la mejor opción.'
                : 'Conservamos el resultado tal como se obtuvo, sin inventar una asignación exitosa.'}{' '}
              Este experimento no demuestra que la computación cuántica sea más
              rápida o mejor.
            </p>
          </div>
        </div>
      )}

      <div className="q-explicacion">
        <div>
          <span>01 / PLANTEAR</span>
          <h3>Un problema cercano.</h3>
          <p>
            Las plazas son limitadas. El objetivo es repartir a las personas
            respetando el espacio y reduciendo el recorrido total.
          </p>
        </div>
        <div>
          <span>02 / EXPERIMENTAR</span>
          <h3>Un circuito cuántico.</h3>
          <p>
            Qiskit prepara el experimento. La animación explica posibles
            repartos; no representa el interior del procesador.
          </p>
        </div>
        <div>
          <span>03 / COMPROBAR</span>
          <h3>Un resultado verificable.</h3>
          <p>
            Leemos las mediciones, descartamos repartos inviables y comparamos
            la mejor muestra válida con el cálculo clásico.
          </p>
        </div>
      </div>
      <p className="q-aclaracion">
        Esta ciudad es ficticia. La demostración no es una indicación de
        evacuación ni calcula rutas seguras reales.
      </p>

      <details className="q-detalles">
        <summary>
          <span>Controles para el presentador</span>
          <small>Otro escenario, simulador o nueva ejecución en IBM</small>
          <b aria-hidden="true">+</b>
        </summary>
        <div className="q-detalles-contenido">
          <div className="q-controles-rejilla">
            <article>
              <h2>Probar otro reparto</h2>
              <p>
                Las distancias y las personas son las mismas del ejemplo. Cambia
                las plazas y ejecuta una simulación local.
              </p>
              <div className="q-presets">
                <button
                  className="boton boton-secundario"
                  disabled={bloqueado}
                  onClick={() => cambiarCapacidad(100, 100)}
                >
                  Espacio amplio
                </button>
                <button
                  className="boton boton-secundario"
                  disabled={bloqueado}
                  onClick={() => cambiarCapacidad(60, 60)}
                >
                  Plazas limitadas
                </button>
              </div>
              <div className="formulario">
                <label>
                  Capacidad del refugio A
                  <input
                    type="number"
                    min="0"
                    max="300"
                    step="1"
                    value={capacidadA}
                    disabled={bloqueado}
                    onChange={(e) =>
                      cambiarCapacidad(Number(e.target.value), capacidadB)
                    }
                  />
                </label>
                <label>
                  Capacidad del refugio B
                  <input
                    type="number"
                    min="0"
                    max="300"
                    step="1"
                    value={capacidadB}
                    disabled={bloqueado}
                    onChange={(e) =>
                      cambiarCapacidad(capacidadA, Number(e.target.value))
                    }
                  />
                </label>
                <button
                  className="boton boton-principal"
                  disabled={bloqueado}
                  onClick={() => void ejecutar(false)}
                >
                  {ocupado ? 'Preparando…' : 'Comparar en simulador'}
                </button>
              </div>
            </article>
            <article>
              <h2>Nueva ejecución en IBM Quantum</h2>
              <p>
                Esta acción sí consume cupo: un circuito preparado localmente y
                1.024 mediciones. La cola puede demorar.
              </p>
              <p role="status">
                {salud?.ibm_configurado
                  ? 'IBM está configurado en el servidor.'
                  : 'La conexión del servicio no está disponible. La prueba guardada sigue accesible.'}
              </p>
              <div className="formulario">
                <label>
                  Clave local del operador
                  <input
                    type="password"
                    value={claveOperador}
                    onChange={(e) => setClaveOperador(e.target.value)}
                    autoComplete="off"
                  />
                </label>
                <label className="laboratorio-confirmacion">
                  <input
                    type="checkbox"
                    checked={confirmado}
                    onChange={(e) => setConfirmado(e.target.checked)}
                  />
                  Autorizo consumir parte del cupo gratuito Open Plan para este
                  experimento.
                </label>
                <button
                  className="boton boton-secundario"
                  disabled={
                    bloqueado ||
                    !salud?.ibm_configurado ||
                    !salud.envio_habilitado ||
                    !claveOperador ||
                    !confirmado
                  }
                  onClick={() => void ejecutar(true)}
                >
                  Enviar un circuito a IBM
                </button>
              </div>
              <p className="subtle">
                La API key permanece en el servidor. La clave del operador no se
                guarda en el navegador.
              </p>
            </article>
          </div>
          {trabajo && (
            <div className="q-nota" role="status">
              <strong>Estado IBM: {trabajo.estado}</strong>
              <p>
                ID del laboratorio: <code>{trabajo.id}</code>
              </p>
              {trabajo.job_id && (
                <p>
                  Job: <code>{trabajo.job_id}</code> · {trabajo.backend}
                </p>
              )}
              <p>
                Conserva el ID para recuperar el resultado. No se reenvía el
                circuito automáticamente.
              </p>
            </div>
          )}
          <details>
            <summary>Recuperar un trabajo anterior de IBM</summary>
            <div className="formulario">
              <label>
                ID del laboratorio
                <input
                  value={idConsulta}
                  onChange={(e) => setIdConsulta(e.target.value)}
                />
              </label>
              <button
                className="boton boton-secundario"
                disabled={ocupado}
                onClick={() => void recuperar()}
              >
                Consultar trabajo
              </button>
            </div>
          </details>
        </div>
      </details>

      <details className="q-detalles">
        <summary>
          <span>Ver el comprobante del experimento</span>
          <small>Origen, mediciones y comparación</small>
          <b aria-hidden="true">+</b>
        </summary>
        <div className="q-detalles-contenido">
          {resultado ? (
            <>
              <p className="etiqueta">
                {real
                  ? guardada
                    ? 'EJECUCIÓN REAL GUARDADA · NO ES UNA NUEVA EJECUCIÓN'
                    : 'MEDICIONES EN HARDWARE REAL DE IBM'
                  : 'SIMULACIÓN LOCAL · SIN USO DE HARDWARE IBM'}
              </p>
              <dl className="q-comprobante">
                <div>
                  <dt>Procesador o simulador</dt>
                  <dd>{resultado.backend}</dd>
                </div>
                {resultado.job_id && (
                  <div>
                    <dt>Job de IBM</dt>
                    <dd>{resultado.job_id}</dd>
                  </div>
                )}
                <div>
                  <dt>Mediciones factibles</dt>
                  <dd>
                    {(resultado.fraccion_factible * 100).toFixed(2)} % de{' '}
                    {resultado.mediciones}
                  </dd>
                </div>
                <div>
                  <dt>Capacidades de esta ejecución</dt>
                  <dd>
                    Refugio A: {resultado.escenario.capacidad_a} · Refugio B:{' '}
                    {resultado.escenario.capacidad_b}
                  </dd>
                </div>
                <div>
                  <dt>Costo clásico / mejor muestra válida</dt>
                  <dd>
                    {resultado.clasica.costo_persona_m.toLocaleString('es-EC')}{' '}
                    /{' '}
                    {resultado.cuantica?.costo_persona_m.toLocaleString(
                      'es-EC',
                    ) ?? 'Sin muestra válida'}{' '}
                    personas × metros
                  </dd>
                </div>
                <div>
                  <dt>Brecha frente al óptimo clásico</dt>
                  <dd>
                    {resultado.brecha_porcentaje === null
                      ? 'Sin muestra factible'
                      : `${resultado.brecha_porcentaje.toFixed(2)} %`}
                  </dd>
                </div>
              </dl>
              <p>
                Seleccionamos el mejor costo entre las muestras factibles
                mediante posprocesamiento clásico. Los repartos inviables se
                descartan. Igualar el óptimo no demuestra ventaja cuántica.
              </p>
              <details>
                <summary>Conteos y tiempos locales</summary>
                <pre>{JSON.stringify(resultado.conteos, null, 2)}</pre>
                <p>
                  Enumeración clásica: {resultado.tiempo_clasico_s.toFixed(6)}{' '}
                  s. Preparación local:{' '}
                  {resultado.tiempo_preparacion_s.toFixed(3)} s. No incluyen la
                  cola de IBM ni miden aceleración cuántica.
                </p>
              </details>
              <button
                className="boton boton-secundario"
                onClick={() => {
                  const url = URL.createObjectURL(
                    new Blob([JSON.stringify(resultado, null, 2)], {
                      type: 'application/json',
                    }),
                  )
                  const a = document.createElement('a')
                  a.href = url
                  a.download = 'experimento-cuantico.json'
                  a.click()
                  URL.revokeObjectURL(url)
                }}
              >
                Descargar evidencia JSON
              </button>
            </>
          ) : (
            <p>
              Este escenario todavía no tiene resultado. Ejecuta una simulación
              o muestra la prueba guardada de IBM.
            </p>
          )}
          <a
            href="https://quantum.cloud.ibm.com/docs/en/tutorials/quantum-approximate-optimization-algorithm"
            target="_blank"
            rel="noreferrer"
          >
            Documentación de QAOA en IBM
          </a>
        </div>
      </details>
    </section>
  )
}
