"""Escenario sintético acotado a tres qubits; no representa una evacuación real."""
from __future__ import annotations

from time import perf_counter

import numpy as np
from pydantic import BaseModel, ConfigDict, Field
from qiskit.circuit.library import QAOAAnsatz
from qiskit.primitives import StatevectorSampler
from qiskit.quantum_info import Operator, SparsePauliOp, Statevector
from scipy.optimize import minimize

PERSONAS = (40, 35, 25)
DISTANCIAS = ((300, 1500), (500, 700), (1400, 250))
NOMBRES = ("Barrio A", "Barrio B", "Barrio C")


class Escenario(BaseModel):
    model_config = ConfigDict(extra="forbid")
    capacidad_a: int = Field(default=100, ge=0, le=300, strict=True)
    capacidad_b: int = Field(default=100, ge=0, le=300, strict=True)


def evaluar(estado: int, escenario: Escenario) -> dict:
    # El qubit i corresponde al barrio i; 0 = refugio A, 1 = refugio B.
    destinos = [(estado >> i) & 1 for i in range(3)]
    ocupacion = [sum(p for p, d in zip(PERSONAS, destinos) if d == r) for r in (0, 1)]
    exceso = max(0, ocupacion[0] - escenario.capacidad_a) + max(0, ocupacion[1] - escenario.capacidad_b)
    costo = sum(p * ds[d] for p, ds, d in zip(PERSONAS, DISTANCIAS, destinos))
    return {
        "bits": format(estado, "03b"),
        "valida": exceso == 0,
        "exceso_personas": exceso,
        "costo_persona_m": costo,
        "ocupacion": ocupacion,
        "asignacion": [
            {"barrio": n, "personas": p, "refugio": "AB"[d], "distancia_m": ds[d]}
            for n, p, ds, d in zip(NOMBRES, PERSONAS, DISTANCIAS, destinos)
        ],
    }


def preparar(escenario: Escenario):
    inicio = perf_counter()
    candidatos = [evaluar(i, escenario) for i in range(8)]
    factibles = [c for c in candidatos if c["valida"]]
    if not factibles:
        raise ValueError("No existe una asignación válida para estas capacidades.")
    clasica = min(factibles, key=lambda c: (c["costo_persona_m"], c["bits"]))
    tiempo_clasico = perf_counter() - inicio
    # Penalización superior al costo de cualquier asignación: las inviables
    # nunca superan al óptimo factible. Es un Hamiltoniano diagonal general,
    # no un QUBO escalable: se enumeran explícitamente ocho posibilidades.
    penalizacion = sum(p * max(ds) for p, ds in zip(PERSONAS, DISTANCIAS)) + 1
    costos = np.array([c["costo_persona_m"] + penalizacion * c["exceso_personas"] for c in candidatos], dtype=float)
    normalizados = costos / max(costos)
    operador = SparsePauliOp.from_operator(Operator(np.diag(normalizados)))
    ansatz = QAOAAnsatz(operador, reps=1, flatten=True)

    def energia(parametros):
        probabilidades = Statevector.from_instruction(ansatz.assign_parameters(parametros)).probabilities()
        return float(np.dot(probabilidades, normalizados))

    inicio = perf_counter()
    # Tres arranques deterministas, optimización clásica local sin consultas QPU.
    intentos = [minimize(energia, x, method="COBYLA", options={"maxiter": 70})
                for x in ([0.3, 0.8], [0.7, 2.1], [1.2, 4.5])]
    mejor = min(intentos, key=lambda r: r.fun)
    circuito = ansatz.assign_parameters(mejor.x)
    circuito.measure_all()
    detalle = {
        "escenario": escenario.model_dump(),
        "datos": {"barrios": list(NOMBRES), "personas": list(PERSONAS), "distancias_m": list(DISTANCIAS)},
        "qubits": 3,
        "repeticiones_qaoa": 1,
        "clasica": clasica,
        "tiempo_clasico_s": tiempo_clasico,
        "tiempo_preparacion_s": perf_counter() - inicio,
        "parametros": [float(x) for x in mejor.x],
        "orden_parametros": [str(p) for p in ansatz.parameters],
        "sintetico": True,
        "ventaja_cuantica_demostrada": False,
    }
    return circuito, detalle


def analizar(conteos: dict[str, int], detalle: dict) -> dict:
    escenario = Escenario(**detalle["escenario"])
    total = sum(conteos.values())
    if total <= 0 or any(len(b) != 3 or set(b) - {"0", "1"} or n < 0 for b, n in conteos.items()):
        raise ValueError("IBM devolvió mediciones que no corresponden a tres qubits.")
    muestras = [{**evaluar(int(b, 2), escenario), "mediciones": int(n)} for b, n in conteos.items() if n > 0]
    validas = [m for m in muestras if m["valida"]]
    seleccionada = min(validas, key=lambda m: (m["costo_persona_m"], -m["mediciones"], m["bits"])) if validas else None
    return {
        **detalle,
        "conteos": {b: int(n) for b, n in conteos.items()},
        "mediciones": int(total),
        "fraccion_factible": sum(m["mediciones"] for m in validas) / total,
        "cuantica": seleccionada,
        "brecha_porcentaje": (100 * (seleccionada["costo_persona_m"] / detalle["clasica"]["costo_persona_m"] - 1)) if seleccionada else None,
        "seleccion": "Mejor costo entre las muestras factibles; posprocesamiento clásico.",
    }


def simular(escenario: Escenario) -> dict:
    circuito, detalle = preparar(escenario)
    inicio = perf_counter()
    resultado = StatevectorSampler(seed=2026).run([circuito], shots=1024).result()[0]
    return {**analizar(resultado.data.meas.get_counts(), detalle),
            "origen": "simulador_local", "backend": "StatevectorSampler",
            "tiempo_muestreo_s": perf_counter() - inicio}
