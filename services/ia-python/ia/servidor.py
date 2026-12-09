import io
import math
import os
import time
import warnings
from concurrent import futures
from datetime import datetime, timezone
from uuid import UUID

import grpc
from PIL import Image, UnidentifiedImageError

from .generar import generar

generar()
import ia_pb2 as pb
import ia_pb2_grpc as rpc

CLASES_PROTO = {
    "grieta": pb.CLASE_GRIETA, "hundimiento": pb.CLASE_HUNDIMIENTO,
    "alcantarilla_tapada": pb.CLASE_ALCANTARILLA_TAPADA,
    "agua_estancada": pb.CLASE_AGUA_ESTANCADA, "otro": pb.CLASE_OTRO,
}
FORMATOS = {"JPEG": pb.FORMATO_IMAGEN_JPEG, "PNG": pb.FORMATO_IMAGEN_PNG,
            "WEBP": pb.FORMATO_IMAGEN_WEBP}


class ErrorPeticion(Exception):
    def __init__(self, codigo, mensaje):
        self.codigo, self.mensaje = codigo, mensaje


class Clasificador(rpc.ClasificadorFotosServicer):
    def __init__(self, modelo, confianza=0.55, maximo_mb=8):
        if not math.isfinite(confianza) or not 0 < confianza <= 1 or not 0 < maximo_mb <= 64:
            raise ValueError("Configuración IA inválida")
        self.modelo, self.confianza, self.maximo = modelo, confianza, int(maximo_mb * 1024 * 1024)
        Image.MAX_IMAGE_PIXELS = 20_000_000

    def clasificar(self, peticion):
        inicio = time.monotonic()
        try:
            identificador = UUID(peticion.reporte_id)
            if identificador.version != 4:
                raise ValueError()
        except ValueError:
            raise ErrorPeticion(grpc.StatusCode.INVALID_ARGUMENT, "reporte_id debe ser UUID v4")
        datos = peticion.imagen.contenido
        if len(datos) > self.maximo:
            raise ErrorPeticion(grpc.StatusCode.RESOURCE_EXHAUSTED, "La imagen supera el límite")
        if not datos:
            raise ErrorPeticion(grpc.StatusCode.INVALID_ARGUMENT, "La imagen está vacía")
        if peticion.HasField("ubicacion"):
            lat, lon = peticion.ubicacion.lat, peticion.ubicacion.lon
            if not math.isfinite(lat) or not math.isfinite(lon) or not -90 <= lat <= 90 or not -180 <= lon <= 180:
                raise ErrorPeticion(grpc.StatusCode.INVALID_ARGUMENT, "Coordenada inválida")
        minimo = peticion.confianza_minima or self.confianza
        if not math.isfinite(minimo) or not 0 < minimo <= 1 or peticion.maximo_detecciones < 0:
            raise ErrorPeticion(grpc.StatusCode.INVALID_ARGUMENT, "Umbral o límite de detecciones inválido")
        # Una llamada no puede bajar el umbral de seguridad configurado por el servicio.
        minimo = max(minimo, self.confianza)
        try:
            with warnings.catch_warnings():
                warnings.simplefilter("error", Image.DecompressionBombWarning)
                with Image.open(io.BytesIO(datos)) as original:
                    formato = original.format
                    if formato not in FORMATOS or peticion.imagen.formato not in (0, FORMATOS[formato]):
                        raise ValueError("Formato no admitido o distinto al declarado")
                    original.verify()
                with Image.open(io.BytesIO(datos)) as original:
                    imagen = original.convert("RGB")
        except (UnidentifiedImageError, OSError, ValueError, SyntaxError, Image.DecompressionBombError,
                Image.DecompressionBombWarning):
            raise ErrorPeticion(grpc.StatusCode.INVALID_ARGUMENT, "Imagen inválida; admite JPEG, PNG y WEBP")
        try:
            clase, confianza = self.modelo.predecir(imagen)
        except RuntimeError:
            raise ErrorPeticion(grpc.StatusCode.UNAVAILABLE, "Modelo especializado no disponible")
        except Exception:
            raise ErrorPeticion(grpc.StatusCode.INTERNAL, "No se pudo clasificar la imagen")
        if clase not in CLASES_PROTO or not math.isfinite(confianza) or not 0 <= confianza <= 1:
            raise ErrorPeticion(grpc.StatusCode.INTERNAL, "El modelo devolvió una predicción inválida")
        concreta = clase != "otro" and confianza >= minimo
        respuesta = pb.ClasificarRespuesta(
            reporte_id=peticion.reporte_id, clase=CLASES_PROTO[clase] if concreta else pb.CLASE_OTRO,
            confianza=confianza, supera_umbral=concreta, modelo=self.modelo.nombre,
            duracion_ms=int((time.monotonic() - inicio) * 1000),
        )
        respuesta.clasificado_en.FromDatetime(datetime.now(timezone.utc))
        if concreta:
            # Clasificador de imagen completa: la caja abarca toda la fotografía.
            respuesta.detecciones.add(clase=CLASES_PROTO[clase], confianza=confianza,
                                      caja_x=0, caja_y=0, caja_ancho=imagen.width, caja_alto=imagen.height)
        if self.modelo.red is None:
            respuesta.advertencia = "Sin pesos especializados: el reporte debe permanecer pendiente"
        return respuesta

    def Clasificar(self, request, context):
        try:
            return self.clasificar(request)
        except ErrorPeticion as error:
            context.abort(error.codigo, error.mensaje)

    def Salud(self, request, context):
        return pb.SaludRespuesta(
            estado="ok" if self.modelo.red is not None else "degradado", modelo=self.modelo.nombre,
            modelo_cargado=self.modelo.red is not None, version_servicio="1.0.0",
            clases_soportadas=list(CLASES_PROTO.values()) if self.modelo.red is not None else [],
        )


def iniciar_grpc(clasificador, direccion=None):
    limite = clasificador.maximo + 1024 * 1024
    servidor = grpc.server(futures.ThreadPoolExecutor(max_workers=2),
                           maximum_concurrent_rpcs=4,
                           options=[("grpc.max_receive_message_length", limite)])
    rpc.add_ClasificadorFotosServicer_to_server(clasificador, servidor)
    puerto = servidor.add_insecure_port(direccion or "[::]:" + os.getenv("PUERTO_IA_GRPC", "50051"))
    if not puerto:
        raise RuntimeError("No se pudo abrir el puerto gRPC")
    servidor.start()
    return servidor, puerto
