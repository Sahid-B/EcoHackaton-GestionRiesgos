import os
from contextlib import asynccontextmanager
from uuid import uuid4

import grpc
from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.responses import JSONResponse
from google.protobuf.json_format import MessageToDict

from .modelo import Modelo
from .servidor import Clasificador, ErrorPeticion, iniciar_grpc, pb


def crear_app(clasificador=None, abrir_grpc=True):
    clasificador = clasificador or Clasificador(
        Modelo(os.getenv("IA_MODELO_RUTA", "/app/modelos/yolo-alertabarrio.pt")),
        float(os.getenv("IA_CONFIANZA_MINIMA", "0.55")),
        float(os.getenv("IA_TAMANO_MAXIMO_IMAGEN_MB", "8")),
    )

    @asynccontextmanager
    async def vida(app):
        servidor = iniciar_grpc(clasificador)[0] if abrir_grpc else None
        yield
        if servidor:
            servidor.stop(grace=5).wait()

    app = FastAPI(title="Clasificación IA AlertaBarrio", lifespan=vida)

    @app.get("/salud")
    def salud():
        modelo = clasificador.modelo
        return JSONResponse(
            status_code=503 if modelo.error else 200,
            content={"estado": "ok" if modelo.red is not None else "degradado",
                     "modelo": modelo.nombre, "modelo_cargado": modelo.red is not None,
                     "confirma_peligros": modelo.red is not None},
        )

    @app.post("/clasificar")
    async def clasificar(imagen: UploadFile = File()):
        # Diagnóstico local. El flujo público sigue usando Reportes -> gRPC.
        datos = await imagen.read(clasificador.maximo + 1)
        await imagen.close()
        peticion = pb.ClasificarPeticion(
            reporte_id=str(uuid4()), imagen=pb.Imagen(contenido=datos),
        )
        try:
            # FastAPI no debe bloquear su bucle durante inferencias CPU.
            from starlette.concurrency import run_in_threadpool
            respuesta = await run_in_threadpool(clasificador.clasificar, peticion)
        except ErrorPeticion as error:
            estado = {grpc.StatusCode.INVALID_ARGUMENT: 422, grpc.StatusCode.RESOURCE_EXHAUSTED: 413,
                      grpc.StatusCode.UNAVAILABLE: 503}.get(error.codigo, 500)
            raise HTTPException(estado, error.mensaje)
        return MessageToDict(respuesta, preserving_proto_field_name=True,
                             always_print_fields_with_no_presence=True)

    return app


app = crear_app()
