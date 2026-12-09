import io
from pathlib import Path
from uuid import uuid4

import grpc
import pytest
from fastapi.testclient import TestClient
from PIL import Image

from ia.app import crear_app
from ia.modelo import Modelo
from ia.servidor import Clasificador, ErrorPeticion, iniciar_grpc, pb, rpc
from entrenar import validar_dataset


class ModeloDePrueba:
    """Doble para verificar transporte y reglas, no precisión de un modelo real."""
    red = object()
    error = None
    nombre = "doble-solo-pruebas"

    def __init__(self, clase="grieta", confianza=0.9):
        self.clase, self.confianza = clase, confianza

    def predecir(self, imagen):
        return self.clase, self.confianza


def foto(formato="PNG"):
    archivo = io.BytesIO()
    Image.new("RGB", (32, 24), "white").save(archivo, format=formato)
    return archivo.getvalue()


def peticion(datos=None, **kwargs):
    return pb.ClasificarPeticion(reporte_id=str(uuid4()),
        imagen=pb.Imagen(contenido=foto() if datos is None else datos), **kwargs)


@pytest.mark.parametrize("clase,valor", [("grieta", pb.CLASE_GRIETA), ("hundimiento", pb.CLASE_HUNDIMIENTO),
    ("alcantarilla_tapada", pb.CLASE_ALCANTARILLA_TAPADA), ("agua_estancada", pb.CLASE_AGUA_ESTANCADA)])
def test_clase_concreta_respeta_contrato(clase, valor):
    p = peticion()
    r = Clasificador(ModeloDePrueba(clase)).clasificar(p)
    assert r.reporte_id == p.reporte_id
    assert r.clase == valor and r.supera_umbral
    assert len(r.detecciones) == 1
    assert r.detecciones[0].caja_ancho == 32 and r.detecciones[0].caja_alto == 24
    assert r.clasificado_en.seconds > 0


@pytest.mark.parametrize("clase,confianza", [("otro", 1.0), ("grieta", 0.2)])
def test_otro_o_confianza_insuficiente_nunca_confirma(clase, confianza):
    r = Clasificador(ModeloDePrueba(clase, confianza)).clasificar(peticion())
    assert r.clase == pb.CLASE_OTRO and not r.supera_umbral and not r.detecciones


def test_sin_modelo_no_descarga_pesos_ni_inventa_detecciones(tmp_path):
    modelo = Modelo(tmp_path / "ausente.pt")
    r = Clasificador(modelo).clasificar(peticion())
    assert modelo.red is None and not modelo.error
    assert r.clase == pb.CLASE_OTRO and r.confianza == 0 and not r.supera_umbral
    assert not r.detecciones and r.advertencia


@pytest.mark.parametrize("datos", [b"", b"esto no es imagen", b"\x89PNG\r\n\x1a\n"])
def test_rechaza_imagenes_invalidas(datos):
    with pytest.raises(ErrorPeticion) as error:
        Clasificador(ModeloDePrueba()).clasificar(peticion(datos))
    assert error.value.codigo == grpc.StatusCode.INVALID_ARGUMENT


def test_limite_real_de_bytes():
    with pytest.raises(ErrorPeticion) as error:
        Clasificador(ModeloDePrueba(), maximo_mb=0.001).clasificar(peticion(b"x" * 1100))
    assert error.value.codigo == grpc.StatusCode.RESOURCE_EXHAUSTED


@pytest.mark.parametrize("campo,valor", [("confianza_minima", float("nan")),
    ("confianza_minima", 1.2), ("maximo_detecciones", -1), ("reporte_id", "no-uuid")])
def test_rechaza_parametros_invalidos(campo, valor):
    p = peticion()
    setattr(p, campo, valor)
    with pytest.raises(ErrorPeticion) as error:
        Clasificador(ModeloDePrueba()).clasificar(p)
    assert error.value.codigo == grpc.StatusCode.INVALID_ARGUMENT


def test_llamada_no_puede_bajar_umbral_configurado():
    r = Clasificador(ModeloDePrueba("grieta", 0.5), confianza=0.7).clasificar(
        peticion(confianza_minima=0.1))
    assert not r.supera_umbral


@pytest.mark.parametrize("formato", ["JPEG", "PNG", "WEBP"])
def test_formatos_admitidos(formato):
    assert Clasificador(ModeloDePrueba()).clasificar(peticion(foto(formato))).supera_umbral


def test_grpc_real_errores_y_respuesta():
    servidor, puerto = iniciar_grpc(Clasificador(ModeloDePrueba()), "127.0.0.1:0")
    try:
        with grpc.insecure_channel(f"127.0.0.1:{puerto}") as canal:
            cliente = rpc.ClasificadorFotosStub(canal)
            assert cliente.Clasificar(peticion(), timeout=5).supera_umbral
            with pytest.raises(grpc.RpcError) as error:
                cliente.Clasificar(peticion(b"rota"), timeout=5)
            assert error.value.code() == grpc.StatusCode.INVALID_ARGUMENT
    finally:
        servidor.stop(0).wait()


def test_http_salud_y_foto_sin_modelo(tmp_path):
    servicio = Clasificador(Modelo(tmp_path / "ausente.pt"))
    with TestClient(crear_app(servicio, abrir_grpc=False)) as cliente:
        salud = cliente.get("/salud").json()
        assert salud["estado"] == "degradado" and not salud["confirma_peligros"]
        resultado = cliente.post("/clasificar", files={"imagen": ("foto.png", foto(), "image/png")})
        assert resultado.status_code == 200
        assert resultado.json()["clase"] == "CLASE_OTRO"
        assert resultado.json()["supera_umbral"] is False


def test_entrenamiento_exige_fotos_separadas_por_clase(tmp_path):
    with pytest.raises(ValueError, match="train"):
        validar_dataset(tmp_path)
    assert not Path(tmp_path / "train").exists()
