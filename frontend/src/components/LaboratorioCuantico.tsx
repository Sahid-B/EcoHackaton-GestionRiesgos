import { useEffect, useState } from 'react'
import './laboratorio-cuantico.css'

type Asignacion = { barrio: string; personas: number; refugio: string; distancia_m: number }
type Solucion = { costo_persona_m: number; ocupacion: number[]; asignacion: Asignacion[] }
type Resultado = {
  escenario: { capacidad_a: number; capacidad_b: number }
  origen: 'simulador_local' | 'ibm_hardware'; backend: string; job_id?: string
  clasica: Solucion; cuantica: Solucion | null; fraccion_factible: number
  brecha_porcentaje: number | null; conteos: Record<string, number>; mediciones: number
  tiempo_clasico_s: number; tiempo_preparacion_s: number
}
type Trabajo = { id: string; estado: string; job_id: string | null; backend: string | null; resultado: Resultado | null; error: string | null }
type Salud = { ibm_configurado: boolean; envio_habilitado: boolean }

async function pedir<T>(ruta: string, opciones?: RequestInit): Promise<T> {
  const respuesta = await fetch(`/laboratorio-api/${ruta}`, { ...opciones, cache: 'no-store' })
  const cuerpo = await respuesta.json().catch(() => null)
  if (!respuesta.ok) {
    const detalle = cuerpo?.detail
    throw new Error(typeof detalle === 'string' ? detalle : detalle?.mensaje ?? 'No se pudo completar la consulta al laboratorio.')
  }
  return cuerpo as T
}

function TarjetaSolucion({ titulo, solucion }: { titulo: string; solucion: Solucion | null }) {
  return <article className="tarjeta laboratorio-solucion">
    <p className="etiqueta">{titulo}</p>
    {solucion ? <>
      <h2>{solucion.costo_persona_m.toLocaleString('es-EC')} <small>personas × metros</small></h2>
      <p>Ocupación: refugio A, {solucion.ocupacion[0]} personas; refugio B, {solucion.ocupacion[1]}.</p>
      <ul>{solucion.asignacion.map(a => <li key={a.barrio}><strong>{a.barrio} → refugio {a.refugio}</strong><span>{a.personas} personas · {a.distancia_m} m</span></li>)}</ul>
    </> : <p>No se obtuvieron muestras que respeten las capacidades. El óptimo clásico queda disponible para comparar.</p>}
  </article>
}

export default function LaboratorioCuantico() {
  const [capacidadA, setCapacidadA] = useState(100)
  const [capacidadB, setCapacidadB] = useState(100)
  const [salud, setSalud] = useState<Salud | null>(null)
  const [resultado, setResultado] = useState<Resultado | null>(null)
  const [trabajo, setTrabajo] = useState<Trabajo | null>(null)
  const [error, setError] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [claveOperador, setClaveOperador] = useState('')
  const [confirmado, setConfirmado] = useState(false)
  const [idConsulta, setIdConsulta] = useState('')
  const pendiente = !!trabajo && !['DONE', 'ERROR', 'CANCELLED', 'ENVIO_INCIERTO'].includes(trabajo.estado)

  useEffect(() => {
    let vigente = true
    void pedir<Salud>('salud').then(d => { if (vigente) setSalud(d) }).catch(() => {
      if (vigente) setError('El laboratorio no está disponible. Comprueba que el servicio cuántico esté encendido y que tengas conexión.')
    })
    return () => { vigente = false }
  }, [])

  useEffect(() => {
    if (!pendiente || !trabajo) return
    let vigente = true
    const timer = window.setInterval(() => {
      void pedir<Trabajo>(`trabajos/${trabajo.id}`).then(d => {
        if (!vigente) return
        setTrabajo(d)
        if (d.resultado) {
          setResultado(d.resultado)
          setCapacidadA(d.resultado.escenario.capacidad_a)
          setCapacidadB(d.resultado.escenario.capacidad_b)
        }
        setError(d.error ?? '')
      }).catch(e => { if (vigente) setError(e.message) })
    }, 10000)
    return () => { vigente = false; window.clearInterval(timer) }
  }, [pendiente, trabajo?.id])

  async function ejecutar(ibm: boolean) {
    setOcupado(true); setError(''); setResultado(null)
    try {
      const body = JSON.stringify({ capacidad_a: capacidadA, capacidad_b: capacidadB })
      const headers: Record<string, string> = { 'Content-Type': 'application/json' }
      if (ibm) {
        headers['X-Cuantico-Operador'] = claveOperador
        headers['X-Solicitud-Id'] = crypto.randomUUID()
        const d = await pedir<Trabajo>('trabajos', { method: 'POST', headers, body })
        setTrabajo(d); setIdConsulta(d.id); setConfirmado(false)
      } else {
        setTrabajo(null)
        setResultado(await pedir<Resultado>('simulaciones', { method: 'POST', headers, body }))
      }
    } catch (e) { setError(e instanceof Error ? e.message : 'No se pudo iniciar el experimento.') }
    finally { setOcupado(false) }
  }

  async function recuperar() {
    if (!/^[0-9a-f-]{36}$/i.test(idConsulta)) { setError('Introduce un ID de trabajo del laboratorio válido.'); return }
    setOcupado(true); setError('')
    try {
      const d = await pedir<Trabajo>(`trabajos/${idConsulta}`)
      setTrabajo(d); setResultado(d.resultado); setError(d.error ?? '')
      if (d.resultado) {
        setCapacidadA(d.resultado.escenario.capacidad_a)
        setCapacidadB(d.resultado.escenario.capacidad_b)
      }
    } catch (e) { setError(e instanceof Error ? e.message : 'No se pudo recuperar el trabajo.') }
    finally { setOcupado(false) }
  }

  return <section className="laboratorio" aria-labelledby="laboratorio-titulo">
    <a href="#ayuda">← Cómo funciona</a>
    <p className="etiqueta">LABORATORIO · QISKIT + IBM QUANTUM</p>
    <h1 id="laboratorio-titulo" className="titulo-vista">Explorar otras formas de optimizar.</h1>
    <p>Tres barrios, dos refugios y una pregunta: ¿cómo distribuir a 100 personas respetando la capacidad y reduciendo el recorrido total?</p>
    <p className="laboratorio-aviso"><strong>Experimento académico con datos sintéticos.</strong> Compara un circuito QAOA con el óptimo clásico. No representa rutas reales, una instrucción de evacuación ni una ventaja cuántica demostrada.</p>
    <div className="laboratorio-rejilla">
      <article className="tarjeta">
        <h2>Escenario de prueba</h2>
        <div className="laboratorio-tabla"><table><caption>Distancias sintéticas por barrio</caption><thead><tr><th>Barrio</th><th>Personas</th><th>Refugio A</th><th>Refugio B</th></tr></thead><tbody>
          <tr><th>A</th><td>40</td><td>300 m</td><td>1.500 m</td></tr>
          <tr><th>B</th><td>35</td><td>500 m</td><td>700 m</td></tr>
          <tr><th>C</th><td>25</td><td>1.400 m</td><td>250 m</td></tr>
        </tbody></table></div>
        <div className="formulario">
          <label>Capacidad del refugio A<input type="number" min="0" max="300" step="1" value={capacidadA} disabled={ocupado || pendiente} onChange={e => setCapacidadA(Number(e.target.value))} /></label>
          <label>Capacidad del refugio B<input type="number" min="0" max="300" step="1" value={capacidadB} disabled={ocupado || pendiente} onChange={e => setCapacidadB(Number(e.target.value))} /></label>
          <button className="boton boton-principal" disabled={ocupado || pendiente} onClick={() => void ejecutar(false)}>{ocupado ? 'Preparando…' : 'Comparar en simulador'}</button>
        </div>
      </article>
      <article className="tarjeta">
        <h2>Ejecutar en IBM Quantum</h2>
        <p>Preparamos los parámetros localmente y enviamos un circuito de tres qubits, con 1.024 mediciones. La cola de IBM puede demorar.</p>
        <p role="status">{salud?.ibm_configurado ? 'Clave de IBM configurada en el servidor.' : 'Conexión con IBM pendiente de configuración.'}</p>
        <div className="formulario">
          <label>Clave local del operador<input type="password" value={claveOperador} onChange={e => setClaveOperador(e.target.value)} autoComplete="off" /></label>
          <label className="laboratorio-confirmacion"><input type="checkbox" checked={confirmado} onChange={e => setConfirmado(e.target.checked)} />Autorizo consumir parte del cupo gratuito Open Plan para este experimento.</label>
          <button className="boton boton-secundario" disabled={ocupado || pendiente || !salud?.ibm_configurado || !salud.envio_habilitado || !claveOperador || !confirmado} onClick={() => void ejecutar(true)}>Enviar un circuito a IBM</button>
        </div>
        <p className="subtle">La API key de IBM permanece en el servidor. La clave del operador solo autoriza el envío y no se guarda en este navegador.</p>
      </article>
    </div>
    {error && <p className="error-formulario" role="alert">{error}</p>}
    {trabajo && <div className="laboratorio-aviso" role="status"><strong>IBM: {trabajo.estado}</strong><p>ID del laboratorio: <code>{trabajo.id}</code></p>{trabajo.job_id && <p>Job IBM: <code>{trabajo.job_id}</code> · {trabajo.backend}</p>}<p>Conserva el ID para consultar el resultado después. Mientras espera no se vuelve a enviar el circuito.</p></div>}
    <details className="tarjeta"><summary>Recuperar un trabajo anterior de IBM</summary><div className="formulario"><label>ID del laboratorio<input value={idConsulta} onChange={e => setIdConsulta(e.target.value)} /></label><button className="boton boton-secundario" disabled={ocupado} onClick={() => void recuperar()}>Consultar trabajo</button></div></details>
    {resultado && <div aria-live="polite">
      <p className="etiqueta">{resultado.origen === 'ibm_hardware' ? 'MEDICIONES EN HARDWARE REAL DE IBM' : 'SIMULACIÓN LOCAL · SIN USO DE HARDWARE IBM'}</p>
      <p>{resultado.backend} · {resultado.mediciones} mediciones · {(100 * resultado.fraccion_factible).toFixed(1)} % de muestras factibles.</p>
      <p>Capacidades de esta ejecución: refugio A, {resultado.escenario.capacidad_a} personas; refugio B, {resultado.escenario.capacidad_b} personas.</p>
      <div className="laboratorio-rejilla"><TarjetaSolucion titulo="Óptimo clásico · 8 combinaciones" solucion={resultado.clasica} /><TarjetaSolucion titulo="Mejor muestra factible del circuito" solucion={resultado.cuantica} /></div>
      <p>Brecha respecto al óptimo clásico: {resultado.brecha_porcentaje === null ? 'sin muestra factible' : `${resultado.brecha_porcentaje.toFixed(2)} %`}. Se descartan las mediciones que exceden las capacidades.</p>
      <details><summary>Ver mediciones y tiempos locales</summary><pre>{JSON.stringify(resultado.conteos, null, 2)}</pre><p>Enumeración clásica: {resultado.tiempo_clasico_s.toFixed(6)} s. Preparación híbrida local: {resultado.tiempo_preparacion_s.toFixed(3)} s. Estos tiempos no miden una aceleración cuántica ni incluyen la cola de IBM.</p></details>
      <button className="boton boton-secundario" onClick={() => {
        const url = URL.createObjectURL(new Blob([JSON.stringify(resultado, null, 2)], { type: 'application/json' }))
        const a = document.createElement('a'); a.href = url; a.download = 'experimento-cuantico.json'; a.click(); URL.revokeObjectURL(url)
      }}>Descargar evidencia JSON</button>
    </div>}
    <article className="tarjeta"><h2>Qué estamos investigando</h2><p>La computación cuántica es una tecnología emergente que permite explorar algoritmos de optimización. En este caso pequeño, las computadoras clásicas ya encuentran el óptimo. El objetivo es experimentar, comparar y registrar resultados verificables.</p><a href="https://quantum.cloud.ibm.com/docs/en/tutorials/quantum-approximate-optimization-algorithm" target="_blank" rel="noreferrer">Conocer QAOA en la documentación de IBM</a></article>
  </section>
}
