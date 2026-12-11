import json
from pathlib import Path
from types import SimpleNamespace
from uuid import uuid4

from fastapi.testclient import TestClient
import pytest
from qiskit.primitives import StatevectorSampler

from cuantico import app as api
from cuantico import ibm
from cuantico.modelo import Escenario, analizar, evaluar, preparar, simular


@pytest.fixture(autouse=True)
def aislar_cache_ibm():
    original = ibm.servicio
    original.cache_clear()
    yield
    original.cache_clear()


def test_contrato_experimental_coincide_con_api():
    contrato = Path(__file__).resolve().parents[3] / "docs/laboratorio-cuantico-openapi.json"
    assert json.loads(contrato.read_text(encoding="utf-8")) == api.app.openapi()


@pytest.fixture(scope="module")
def preparado():
    return preparar(Escenario())


def test_optimo_y_capacidad_cambian_asignacion():
    normal = min((evaluar(i, Escenario()) for i in range(8)), key=lambda x: x["costo_persona_m"])
    assert normal["bits"] == "100" and normal["costo_persona_m"] == 35750
    limitado = [evaluar(i, Escenario(capacidad_a=60, capacidad_b=60)) for i in range(8)]
    mejor = min((x for x in limitado if x["valida"]), key=lambda x: x["costo_persona_m"])
    assert mejor["bits"] == "110" and mejor["ocupacion"] == [40, 60]
    assert mejor["costo_persona_m"] == 42750
    assert mejor["asignacion"][0]["refugio"] == "A"
    assert mejor["asignacion"][2]["refugio"] == "B"


def test_capacidades_inviables_no_generan_circuito():
    with pytest.raises(ValueError, match="No existe"):
        preparar(Escenario(capacidad_a=40, capacidad_b=40))


def test_muestras_inviables_nunca_se_presentan_como_solucion(preparado):
    _, detalle = preparado
    detalle = {**detalle, "escenario": {"capacidad_a": 60, "capacidad_b": 60}}
    resultado = analizar({"000": 1000, "110": 24}, detalle)
    assert resultado["cuantica"]["bits"] == "110"
    assert resultado["fraccion_factible"] == 24 / 1024
    assert analizar({"000": 1024}, detalle)["cuantica"] is None
    assert analizar({"000": 1024}, detalle)["brecha_porcentaje"] is None


def test_circuito_real_qiskit_y_simulacion_reproducible(preparado):
    circuito, detalle = preparado
    assert circuito.num_qubits == 3 and circuito.num_clbits == 3
    primero = StatevectorSampler(seed=2026).run([circuito], shots=1024).result()[0].data.meas.get_counts()
    segundo = StatevectorSampler(seed=2026).run([circuito], shots=1024).result()[0].data.meas.get_counts()
    assert primero == segundo and sum(primero.values()) == 1024
    resultado = analizar(primero, detalle)
    assert resultado["cuantica"]["valida"]
    assert resultado["brecha_porcentaje"] >= -1e-10
    assert resultado["ventaja_cuantica_demostrada"] is False


def test_simulacion_marca_origen_sin_llamadas_ibm(monkeypatch):
    monkeypatch.setattr(ibm, "servicio", lambda: pytest.fail("Una simulación no debe consultar IBM"))
    resultado = simular(Escenario())
    assert resultado["origen"] == "simulador_local"
    assert resultado["mediciones"] == 1024
    assert resultado["clasica"]["costo_persona_m"] == 35750


def test_reparto_de_rutas_usa_distancias_y_cupos_sin_llamar_ibm(monkeypatch):
    monkeypatch.setattr(ibm, "servicio", lambda: pytest.fail("La ruta no debe consultar IBM"))
    http = TestClient(api.app)
    datos = {"personas": [1, 35, 25], "plazas": [0, 61], "distancias_m": [[100, 300], [150, 400], [500, 200]]}
    ruta = "/api/rutas/reparto-cuantico"
    resultado = http.post(ruta, json=datos)
    assert resultado.status_code == 200
    assert resultado.json() == {"destinos": [1, 1, 1], "ocupacion": [0, 61], "mediciones": 1024,
                                "origen": "simulador_local", "backend": "StatevectorSampler"}
    assert http.post(ruta, json={**datos, "plazas": [1, 1]}).status_code == 422
    assert http.post(ruta, json={**datos, "distancias_m": [[0, 0]] * 3}).status_code == 200


@pytest.fixture
def cliente(tmp_path, monkeypatch):
    monkeypatch.setattr(api, "DB", tmp_path / "trabajos.sqlite3")
    monkeypatch.setenv("IBM_QUANTUM_API_KEY", "clave-ficticia-para-test")
    monkeypatch.setenv("CUANTICO_TOKEN_OPERADOR", "operador-test")
    monkeypatch.setattr(api.ejecutor, "submit", lambda *args: None)
    return TestClient(api.app)


def cabeceras(id=None):
    return {"X-Cuantico-Operador": "operador-test", "X-Solicitud-Id": str(id or uuid4())}


def test_api_simulador_y_capacidades_inviables(cliente):
    respuesta = cliente.post("/laboratorio-api/simulaciones", json={"capacidad_a": 40, "capacidad_b": 40})
    assert respuesta.status_code == 422
    assert cliente.post("/laboratorio-api/simulaciones", json={"capacidad_a": 1.5}).status_code == 422
    assert cliente.get("/laboratorio-api/salud").json()["plan_permitido"] == "open"


def test_autorizacion_y_factibilidad_antes_de_consumir_cupo(cliente):
    assert cliente.post("/laboratorio-api/trabajos", json={}, headers={"X-Solicitud-Id": str(uuid4())}).status_code == 403
    assert cliente.post("/laboratorio-api/trabajos", json={"capacidad_a": 40, "capacidad_b": 40}, headers=cabeceras()).status_code == 422


def test_envio_idempotente_y_un_trabajo_activo(cliente):
    headers = cabeceras()
    primero = cliente.post("/laboratorio-api/trabajos", json={}, headers=headers)
    assert primero.status_code == 202
    segundo = cliente.post("/laboratorio-api/trabajos", json={}, headers=headers)
    assert segundo.json()["id"] == primero.json()["id"]
    assert cliente.post("/laboratorio-api/trabajos", json={}, headers=cabeceras()).status_code == 409
    assert cliente.post("/laboratorio-api/trabajos", json={"capacidad_a": 50}, headers=headers).status_code == 409


def test_resultado_ibm_persistente_con_procedencia_real(cliente, monkeypatch, preparado):
    _, detalle = preparado
    respuesta = cliente.post("/laboratorio-api/trabajos", json={}, headers=cabeceras())
    id = respuesta.json()["id"]
    api.actualizar(id, estado="QUEUED", job_id="id-ibm-test", backend="backend-test", detalle=json.dumps(detalle))
    with api.conexion() as con, con:
        con.execute("UPDATE trabajos SET actualizado=0 WHERE id=?", [id])
    monkeypatch.setattr(ibm, "consultar", lambda job: ("DONE", {"100": 1024}))
    resultado = cliente.get(f"/laboratorio-api/trabajos/{id}").json()
    assert resultado["estado"] == "DONE"
    assert resultado["resultado"]["origen"] == "ibm_hardware"
    assert resultado["resultado"]["job_id"] == "id-ibm-test"
    monkeypatch.setattr(ibm, "consultar", lambda _: pytest.fail("No repetir consultas terminadas"))
    assert cliente.get(f"/laboratorio-api/trabajos/{id}").json() == resultado


def test_error_previo_no_filtra_clave_ni_simula_exito(cliente, monkeypatch):
    id = cliente.post("/laboratorio-api/trabajos", json={}, headers=cabeceras()).json()["id"]
    monkeypatch.setattr(api, "preparar", lambda _: (_ for _ in ()).throw(RuntimeError("clave-ficticia-para-test")))
    api.ejecutar_ibm(id, Escenario())
    r = cliente.get(f"/laboratorio-api/trabajos/{id}")
    assert r.json()["estado"] == "ERROR"
    assert "clave-ficticia" not in r.text
    assert r.json()["resultado"] is None


def test_envio_incierto_bloquea_reenvios(cliente, monkeypatch, preparado):
    id = cliente.post("/laboratorio-api/trabajos", json={}, headers=cabeceras()).json()["id"]
    monkeypatch.setattr(api, "preparar", lambda _: preparado)
    monkeypatch.setattr(ibm, "enviar", lambda _: (_ for _ in ()).throw(TimeoutError("secreto")))
    api.ejecutar_ibm(id, Escenario())
    assert api.leer(id)["estado"] == "ENVIO_INCIERTO"
    assert "secreto" not in api.leer(id)["error"]
    assert cliente.post("/laboratorio-api/trabajos", json={}, headers=cabeceras()).status_code == 409


def test_adaptador_transpila_y_envia_un_circuito(preparado, monkeypatch):
    from qiskit.providers.fake_provider import GenericBackendV2
    backend = GenericBackendV2(num_qubits=5, seed=2026)
    monkeypatch.delenv("IBM_QUANTUM_BACKEND", raising=False)
    monkeypatch.setattr(ibm, "servicio", lambda: SimpleNamespace(least_busy=lambda **_: backend))
    envios = []
    class Muestreador:
        def __init__(self, mode, options):
            assert mode is backend and options["max_execution_time"] == 60
        def run(self, circuitos, shots):
            envios.append((circuitos, shots))
            return SimpleNamespace(job_id=lambda: "job-prueba")
    monkeypatch.setattr(ibm, "SamplerV2", Muestreador)
    assert ibm.enviar(preparado[0]) == ("job-prueba", backend.name)
    assert len(envios) == 1 and len(envios[0][0]) == 1 and envios[0][1] == 1024
    assert envios[0][0][0].num_clbits == 3


@pytest.mark.parametrize("instancias", [[{"plan": "pay-as-you-go", "crn": "pago"}], []])
def test_servicio_rechaza_planes_de_pago(monkeypatch, instancias):
    monkeypatch.setenv("IBM_QUANTUM_API_KEY", "test")
    llamadas = []
    def fabrica(**kwargs):
        llamadas.append(kwargs)
        return SimpleNamespace(instances=lambda: instancias)
    monkeypatch.setattr(ibm, "QiskitRuntimeService", fabrica)
    with pytest.raises(ValueError, match="Open Plan"):
        ibm.servicio()
    assert len(llamadas) == 1 and llamadas[0]["plans_preference"] == ["open"]


def test_servicio_fija_instancia_open_verificada(monkeypatch):
    monkeypatch.setenv("IBM_QUANTUM_API_KEY", "test")
    monkeypatch.setenv("IBM_QUANTUM_INSTANCE", "abierta")
    llamadas = []
    def fabrica(**kwargs):
        llamadas.append(kwargs)
        return SimpleNamespace(instances=lambda: [{"plan": "open", "crn": "abierta"}, {"plan": "premium", "crn": "pago"}])
    monkeypatch.setattr(ibm, "QiskitRuntimeService", fabrica)
    ibm.servicio()
    assert llamadas[-1]["instance"] == "abierta"
