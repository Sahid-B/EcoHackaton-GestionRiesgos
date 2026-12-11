from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor
from contextlib import closing
import hmac
import json
import os
from pathlib import Path
import sqlite3
from threading import Lock
import time
from typing import Annotated
from uuid import UUID, uuid4

from dotenv import load_dotenv
from fastapi import FastAPI, Header, HTTPException
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, Field

from . import ibm
from .modelo import Escenario, analizar, preparar, simular

# En Docker las variables llegan por el entorno; en desarrollo se busca la raiz del proyecto.
for carpeta in Path(__file__).resolve().parents:
    if (carpeta / "docker-compose.yml").is_file():
        load_dotenv(carpeta / ".env", override=False)
        break
app = FastAPI(title="AlertaBarrio · Laboratorio cuántico", version="0.1.0",
              servers=[{"url": "http://localhost:8080", "description": "Gateway; API experimental separada de /api"}])
ejecutor = ThreadPoolExecutor(max_workers=1)
turno_rutas = Lock()
DB = Path(os.getenv("CUANTICO_DB", str(Path(__file__).resolve().parents[1] / "target/trabajos.sqlite3")))


def conexion():
    DB.parent.mkdir(parents=True, exist_ok=True)
    con = sqlite3.connect(DB, timeout=5)
    con.row_factory = sqlite3.Row
    con.execute("CREATE TABLE IF NOT EXISTS trabajos (id TEXT PRIMARY KEY, solicitud TEXT UNIQUE, escenario TEXT, estado TEXT, job_id TEXT, backend TEXT, detalle TEXT, resultado TEXT, error TEXT, actualizado REAL)")
    return con


def actualizar(id, **valores):
    valores["actualizado"] = time.time()
    with closing(conexion()) as con, con:
        con.execute("UPDATE trabajos SET " + ", ".join(k + "=?" for k in valores) + " WHERE id=?", [*valores.values(), id])


def leer(id):
    with closing(conexion()) as con:
        fila = con.execute("SELECT * FROM trabajos WHERE id=?", [id]).fetchone()
    if not fila:
        raise HTTPException(404, "No se encontró ese trabajo en este laboratorio.")
    return dict(fila)


def publicar(fila):
    return {k: (json.loads(v) if k == "resultado" and v else v)
            for k, v in fila.items() if k in {"id", "estado", "job_id", "backend", "resultado", "error"}}


def ejecutar_ibm(id, escenario):
    try:
        circuito, detalle = preparar(escenario)
        actualizar(id, detalle=json.dumps(detalle))
    except Exception:
        actualizar(id, estado="ERROR", error="No se pudo preparar el circuito local. No se envió ningún trabajo a IBM.")
        return
    try:
        job_id, backend = ibm.enviar(circuito)
        actualizar(id, estado="QUEUED", job_id=job_id, backend=backend)
    except ibm.PreparacionIBMError as error:
        actualizar(id, estado="ERROR", error=str(error))
    except Exception:
        # Nunca devolver excepciones del SDK: pueden incluir datos de la cuenta.
        # Un fallo de red al enviar puede ocurrir después de que IBM aceptara el job.
        actualizar(id, estado="ENVIO_INCIERTO", error="No se pudo confirmar el envío. Revisa Workloads en IBM antes de intentar otro; no se reenvía automáticamente.")


@app.get("/salud", include_in_schema=False)
@app.get("/laboratorio-api/salud")
def salud():
    return {"estado": "ok", "ibm_configurado": bool(os.getenv("IBM_QUANTUM_API_KEY")),
            "envio_habilitado": bool(os.getenv("CUANTICO_TOKEN_OPERADOR")), "plan_permitido": "open"}


@app.post("/laboratorio-api/simulaciones")
def simulaciones(escenario: Escenario):
    try:
        return simular(escenario)
    except ValueError as error:
        raise HTTPException(422, str(error)) from error


Personas = Annotated[int, Field(strict=True, ge=1, le=300)]
Plazas = Annotated[int, Field(strict=True, ge=0, le=300)]
Metros = Annotated[int, Field(strict=True, ge=0, le=100_000)]


class RepartoRutas(BaseModel):
    model_config = ConfigDict(extra="forbid")
    personas: tuple[Personas, Personas, Personas]
    plazas: tuple[Plazas, Plazas]
    distancias_m: tuple[tuple[Metros, Metros], tuple[Metros, Metros], tuple[Metros, Metros]]


@app.post("/api/rutas/reparto-cuantico", include_in_schema=False)
def reparto_rutas(peticion: RepartoRutas):
    """Asigna tres grupos a dos destinos usando únicamente una matriz de distancias."""
    if not turno_rutas.acquire(blocking=False):
        raise HTTPException(503, "El simulador está calculando otro reparto. Intenta nuevamente.")
    try:
        datos = {
            "barrios": ["Tu grupo", "Grupo de referencia 1", "Grupo de referencia 2"],
            "personas": peticion.personas,
            "distancias_m": peticion.distancias_m,
            "refugios": ["A", "B"],
        }
        resultado = simular(Escenario(capacidad_a=peticion.plazas[0], capacidad_b=peticion.plazas[1]), datos)
        asignada = resultado["cuantica"]
        if asignada is None:
            raise HTTPException(422, "El simulador no encontró una asignación factible en las mediciones.")
        return {
            "destinos": [int(grupo["refugio"] == "B") for grupo in asignada["asignacion"]],
            "ocupacion": asignada["ocupacion"],
            "mediciones": resultado["mediciones"],
            "origen": resultado["origen"],
            "backend": resultado["backend"],
        }
    except ValueError as error:
        raise HTTPException(422, str(error)) from error
    finally:
        turno_rutas.release()


@app.post("/laboratorio-api/trabajos")
def enviar_trabajo(escenario: Escenario, x_solicitud_id: UUID = Header(), x_cuantico_operador: str = Header(default="")):
    secreto = os.getenv("CUANTICO_TOKEN_OPERADOR", "")
    if not secreto or not hmac.compare_digest(x_cuantico_operador.encode(), secreto.encode()):
        raise HTTPException(403, "Se requiere la clave local del operador para consumir cupo IBM.")
    if not os.getenv("IBM_QUANTUM_API_KEY"):
        raise HTTPException(503, "IBM todavía no está configurado en el servidor.")
    # Comprobar factibilidad antes de reservar o contactar con IBM.
    from .modelo import evaluar
    if not any(evaluar(i, escenario)["valida"] for i in range(8)):
        raise HTTPException(422, "No existe una asignación válida para estas capacidades.")
    with closing(conexion()) as con, con:
        con.execute("BEGIN IMMEDIATE")
        anterior = con.execute("SELECT * FROM trabajos WHERE solicitud=?", [str(x_solicitud_id)]).fetchone()
        if anterior:
            if json.loads(anterior["escenario"]) != escenario.model_dump():
                raise HTTPException(409, "Ese identificador ya corresponde a otro escenario.")
            return JSONResponse(publicar(dict(anterior)), status_code=202)
        activo = con.execute("SELECT id FROM trabajos WHERE estado NOT IN ('DONE', 'ERROR', 'CANCELLED') LIMIT 1").fetchone()
        if activo:
            raise HTTPException(409, {"mensaje": "Ya hay un envío activo o pendiente de comprobar en este laboratorio.", "id": activo["id"]})
        id = str(uuid4())
        con.execute("INSERT INTO trabajos (id, solicitud, escenario, estado, actualizado) VALUES (?, ?, ?, 'PREPARANDO', ?)",
                    [id, str(x_solicitud_id), escenario.model_dump_json(), time.time()])
    ejecutor.submit(ejecutar_ibm, id, escenario)
    return JSONResponse({"id": id, "estado": "PREPARANDO", "job_id": None, "backend": None, "resultado": None, "error": None}, status_code=202)


@app.get("/laboratorio-api/trabajos/{id}")
def consultar_trabajo(id: UUID):
    fila = leer(str(id))
    if fila["job_id"] and fila["estado"] not in {"DONE", "ERROR", "CANCELLED"} and time.time() - fila["actualizado"] >= 5:
        try:
            estado, conteos = ibm.consultar(fila["job_id"])
            valores = {"estado": estado}
            if estado == "DONE":
                valores["resultado"] = json.dumps({**analizar(conteos, json.loads(fila["detalle"])),
                                                  "origen": "ibm_hardware", "backend": fila["backend"], "job_id": fila["job_id"]})
            if estado in {"ERROR", "CANCELLED"}:
                valores["error"] = "IBM no completó este trabajo. Comprueba su estado en Workloads."
            actualizar(str(id), **valores)
        except Exception:
            # Fallar la consulta no cambia la procedencia ni crea otro trabajo.
            raise HTTPException(502, "No se pudo consultar IBM. Conserva el ID y vuelve a consultar más tarde.") from None
        fila = leer(str(id))
    return publicar(fila)
