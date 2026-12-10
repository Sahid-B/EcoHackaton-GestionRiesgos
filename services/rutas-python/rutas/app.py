"""Servicio interno; solo Riesgo arma las fuentes de obstáculos."""
import logging
import os
from datetime import datetime, timezone
from pathlib import Path
from typing import Literal

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field

from .calculo import SinRuta, calcular

app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)


class Coordenada(BaseModel):
    lat: float = Field(ge=-5.2, le=1.5, allow_inf_nan=False)
    lon: float = Field(ge=-81.2, le=-75, allow_inf_nan=False)


class Peticion(BaseModel):
    ciudad: Literal['guayaquil', 'santo-domingo', 'esmeraldas', 'san-vicente', 'babahoyo']
    origen: Coordenada
    destino: Coordenada
    zonas_rojas: dict
    bloqueos: list[Coordenada]


def problema(detalle, status=422):
    return JSONResponse(status_code=status, media_type='application/problem+json', content={
        'type': 'https://alertabarrio.ec/errores/ruta_no_disponible', 'title': 'Ruta no disponible',
        'status': status, 'detail': detalle, 'codigo': 'ruta_no_disponible', 'instance': '/ruta',
        'ocurrido_en': datetime.now(timezone.utc).isoformat(timespec='milliseconds').replace('+00:00', 'Z')})


@app.exception_handler(RequestValidationError)
async def invalidos(request: Request, error: RequestValidationError):
    return problema('Los datos para calcular la ruta no son válidos.')


@app.get('/salud')
def salud():
    return {'estado': 'ok', 'servicio': 'rutas-python'}


@app.post('/ruta')
def ruta(peticion: Peticion):
    try:
        resultado = calcular(Path(os.environ.get('REDES_RUTA', '/datos')) / f'red_{peticion.ciudad}.graphml',
                             peticion.origen.model_dump(), peticion.destino.model_dump(),
                             peticion.zonas_rojas, [p.model_dump() for p in peticion.bloqueos])
        return JSONResponse(content=resultado, media_type='application/geo+json', headers={'Cache-Control': 'no-store'})
    except SinRuta as ex:
        return problema(str(ex))
    except Exception:
        logging.exception('No se pudo leer o calcular la red vial')
        return problema('La red vial o los obstáculos no se pudieron comprobar.')
