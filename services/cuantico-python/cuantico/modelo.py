"""Ensayo de tres grupos y dos sitios: distancias sintéticas o de calles reales.

Personas y capacidades son supuestos; no representa una evacuación operativa.
"""
from __future__ import annotations

from time import perf_counter
from typing import Literal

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
    ciudad: Literal['guayaquil', 'santo-domingo', 'esmeraldas', 'san-vicente', 'babahoyo'] | None = None


def datos_escenario(escenario: Escenario) -> dict:
    if escenario.ciudad:
        from .geografia import datos_ciudad
        return datos_ciudad(escenario.ciudad)
    return {'barrios': list(NOMBRES), 'personas': list(PERSONAS),
            'distancias_m': list(DISTANCIAS), 'refugios': ['A', 'B']}


def evaluar(estado: int, escenario: Escenario, datos: dict | None = None) -> dict:
    datos = datos if datos is not None else datos_escenario(escenario)
    personas, distancias, nombres = datos['personas'], datos['distancias_m'], datos['barrios']
    refugios = datos.get('refugios', ['A', 'B'])
    # El qubit i corresponde al barrio i; 0 = refugio A, 1 = refugio B.
    destinos = [(estado >> i) & 1 for i in range(3)]
    ocupacion = [sum(p for p, d in zip(personas, destinos) if d == r) for r in (0, 1)]
    exceso = max(0, ocupacion[0] - escenario.capacidad_a) + max(0, ocupacion[1] - escenario.capacidad_b)
    costo = sum(p * ds[d] for p, ds, d in zip(personas, distancias, destinos))
    return {
        "bits": format(estado, "03b"),
        "valida": exceso == 0,
        "exceso_personas": exceso,
        "costo_persona_m": costo,
        "ocupacion": ocupacion,
        "asignacion": [
            {"barrio": n, "personas": p, "refugio": refugios[d], "distancia_m": ds[d]}
            for n, p, ds, d in zip(nombres, personas, distancias, destinos)
        ],
    }


def preparar(escenario: Escenario, datos: dict | None = None):
    inicio = perf_counter()
    datos = datos if datos is not None else datos_escenario(escenario)
    candidatos = [evaluar(i, escenario, datos) for i in range(8)]
    factibles = [c for c in candidatos if c["valida"]]
    if not factibles:
        raise ValueError("No existe una asignación válida para estas capacidades.")
    clasica = min(factibles, key=lambda c: (c["costo_persona_m"], c["bits"]))
    tiempo_clasico = perf_counter() - inicio
    # Penalización superior al costo de cualquier asignación: las inviables
    # nunca superan al óptimo factible. Es un Hamiltoniano diagonal general,
    # no un QUBO escalable: se enumeran explícitamente ocho posibilidades.
    penalizacion = sum(p * max(ds) for p, ds in zip(datos['personas'], datos['distancias_m'])) + 1
    costos = np.array([c["costo_persona_m"] + penalizacion * c["exceso_personas"] for c in candidatos], dtype=float)
    normalizados = costos / max(1, max(costos))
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
        "datos": datos,
        "qubits": 3,
        "repeticiones_qaoa": 1,
        "clasica": clasica,
        "tiempo_clasico_s": tiempo_clasico,
        "tiempo_preparacion_s": perf_counter() - inicio,
        "parametros": [float(x) for x in mejor.x],
        "orden_parametros": [str(p) for p in ansatz.parameters],
        "sintetico": True,
        "geografia_real": escenario.ciudad is not None,
        "personas_y_capacidades_son_supuestos": True,
        "ventaja_cuantica_demostrada": False,
    }
    return circuito, detalle


def analizar(conteos: dict[str, int], detalle: dict) -> dict:
    escenario = Escenario(**detalle["escenario"])
    total = sum(conteos.values())
    if total <= 0 or any(len(b) != 3 or set(b) - {"0", "1"} or n < 0 for b, n in conteos.items()):
        raise ValueError("IBM devolvió mediciones que no corresponden a tres qubits.")
    # Analizar con los datos exactos enviados, incluso si cambia el catálogo después.
    muestras = [{**evaluar(int(b, 2), escenario, detalle.get('datos')), "mediciones": int(n)} for b, n in conteos.items() if n > 0]
    validas = [m for m in muestras if m["valida"]]
    seleccionada = min(validas, key=lambda m: (m["costo_persona_m"], -m["mediciones"], m["bits"])) if validas else None
    optimo = detalle["clasica"]["costo_persona_m"]
    brecha = None
    if seleccionada is not None:
        costo = seleccionada["costo_persona_m"]
        brecha = 100 * (costo / optimo - 1) if optimo else (0.0 if costo == 0 else None)
    return {
        **detalle,
        "conteos": {b: int(n) for b, n in conteos.items()},
        "mediciones": int(total),
        "fraccion_factible": sum(m["mediciones"] for m in validas) / total,
        "cuantica": seleccionada,
        "brecha_porcentaje": brecha,
        "seleccion": "Mejor costo entre las muestras factibles; posprocesamiento clásico.",
    }


def simular(escenario: Escenario, datos: dict | None = None) -> dict:
    circuito, detalle = preparar(escenario, datos)
    inicio = perf_counter()
    resultado = StatevectorSampler(seed=2026).run([circuito], shots=1024).result()[0]
    return {**analizar(resultado.data.meas.get_counts(), detalle),
            "origen": "simulador_local", "backend": "StatevectorSampler",
            "tiempo_muestreo_s": perf_counter() - inicio}
