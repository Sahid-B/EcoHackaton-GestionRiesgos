"""Adaptador IBM: un circuito, job mode y únicamente Open Plan."""
import os
from functools import lru_cache

from qiskit.transpiler import generate_preset_pass_manager
from qiskit_ibm_runtime import QiskitRuntimeService, SamplerV2


class PreparacionIBMError(RuntimeError):
    """Fallo anterior a sampler.run: ningún circuito se ha enviado."""


@lru_cache(maxsize=1)
def servicio():
    clave = os.getenv("IBM_QUANTUM_API_KEY", "").strip()
    if not clave:
        raise ValueError("Falta configurar la API key de IBM en el servidor.")
    descubrimiento = QiskitRuntimeService(channel="ibm_quantum_platform", token=clave,
                                         plans_preference=["open"], region="us-east")
    instancia = os.getenv("IBM_QUANTUM_INSTANCE", "").strip()
    candidatas = [i for i in descubrimiento.instances() if i.get("plan") == "open"
                 and (not instancia or i.get("crn") == instancia)]
    if not candidatas:
        raise ValueError("No se encontró una instancia Open Plan disponible para esta cuenta.")
    crn = candidatas[0]["crn"]
    return QiskitRuntimeService(channel="ibm_quantum_platform", token=clave, instance=crn)


def enviar(circuito):
    try:
        cliente = servicio()
        nombre = os.getenv("IBM_QUANTUM_BACKEND", "").strip()
        backend = cliente.backend(nombre) if nombre else cliente.least_busy(operational=True, simulator=False, min_num_qubits=3)
        gestor = generate_preset_pass_manager(backend=backend, optimization_level=1, seed_transpiler=2026)
        isa = gestor.run(circuito)
        # Se limita tiempo de ejecución, no la espera en cola; nunca se abre Session.
        muestreador = SamplerV2(mode=backend, options={"max_execution_time": 60})
    except Exception:
        raise PreparacionIBMError("No se inició el envío. Comprueba la API key, la instancia Open Plan y el backend en IBM.") from None
    trabajo = muestreador.run([isa], shots=1024)
    return trabajo.job_id(), backend.name


def consultar(job_id):
    trabajo = servicio().job(job_id)
    estado = str(trabajo.status())
    if estado == "DONE":
        resultado = trabajo.result()[0]
        return estado, resultado.data.meas.get_counts()
    return estado, None
