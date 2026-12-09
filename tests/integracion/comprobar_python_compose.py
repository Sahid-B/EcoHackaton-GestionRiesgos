"""Prueba local aislada: Monitoreo -> RabbitMQ -> Riesgo -> riesgo_alto.

Usar únicamente el proyecto Docker sahid-verificacion, sin Telegram conectado.
Crea una zona sintética identificada como prueba y la elimina al terminar.
"""
import json
import os
from pathlib import Path
import subprocess
import sys
import time
from datetime import datetime, timezone
from uuid import uuid4

import httpx
import pika

RAIZ = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(RAIZ / "services" / "ia-python"))
from ia.servidor import pb, rpc
import grpc
from PIL import Image
import io


def sql(texto):
    resultado = subprocess.run(
        ["docker", "compose", "-p", "sahid-verificacion", "exec", "-T", "postgis",
         "psql", "-U", "riesgo_app", "-d", "riesgo", "-v", "ON_ERROR_STOP=1", "-tAc", texto],
        cwd=RAIZ, text=True, capture_output=True, check=True,
    )
    return resultado.stdout.strip()


def main():
    if os.getenv("PERMITIR_PRUEBA_LOCAL_AISLADA") != "1":
        raise SystemExit("Configura PERMITIR_PRUEBA_LOCAL_AISLADA=1 solo para el proyecto de pruebas")
    configuracion = {}
    for linea in (RAIZ / ".env").read_text(encoding="utf-8").splitlines():
        if "=" in linea and not linea.lstrip().startswith("#"):
            clave, valor = linea.split("=", 1)
            configuracion[clave.strip()] = valor.split(" #", 1)[0].strip()
    url = configuracion["RABBITMQ_URL"].replace("@rabbitmq:", "@127.0.0.1:")
    token = os.environ["MONITOREO_TOKEN_SIMULACION"]
    conexion = pika.BlockingConnection(pika.URLParameters(url))
    canal = conexion.channel()
    cola = canal.queue_declare(queue="", exclusive=True).method.queue
    canal.queue_bind(exchange="alertabarrio.eventos", queue=cola, routing_key="alertas.riesgo_alto")
    zona_id = str(uuid4())
    try:
        sql("INSERT INTO zonas_riesgo (zona_id, ciudad, nombre, tipo_riesgo, nivel, fuente, geom) "
            f"VALUES ('{zona_id}', 'guayaquil', 'PRUEBA SINTETICA MON - no oficial', 'inundacion', "
            "'amarillo', 'prueba-integracion', ST_Multi(ST_MakeEnvelope(-79.924,-2.172,-79.920,-2.169,4326)))")
        with httpx.Client(timeout=20) as cliente:
            for puerto in (8000, 8001, 5001, 5002):
                respuesta = cliente.get(f"http://127.0.0.1:{puerto}/salud")
                respuesta.raise_for_status()
                print(f"Salud puerto {puerto}: {respuesta.json()['estado']}")
            respuesta = cliente.post("http://127.0.0.1:8001/simular",
                headers={"X-Token-Simulacion": token},
                json={"ciudad": "guayaquil", "medido_en": datetime.now(timezone.utc).isoformat(),
                      "lluvia_mm_1h": 50, "lluvia_mm_24h": 160, "marea_m": 2.8, "fuente": "combinado"})
            respuesta.raise_for_status()
            evento_id = respuesta.json()["evento_id"]
            limite = time.monotonic() + 30
            encontrado = None
            while time.monotonic() < limite:
                metodo, _, cuerpo = canal.basic_get(cola, auto_ack=True)
                if metodo:
                    evento = json.loads(cuerpo)
                    if evento["datos"]["zona_id"] == zona_id and evento.get("correlacion_id") == evento_id:
                        encontrado = evento
                        break
                time.sleep(0.5)
            assert encontrado and encontrado["datos"]["nivel"] == "rojo", "No llegó riesgo_alto correlacionado"
            print("Flujo Monitoreo -> RabbitMQ -> Riesgo -> riesgo_alto: OK (zona sintética)")
            assert sql(f"SELECT nivel FROM zonas_riesgo WHERE zona_id='{zona_id}'") == "rojo"
            print("Cambio de nivel persistido en PostGIS: OK")
            resultado = cliente.get("http://127.0.0.1:5001/riesgo", params={"lat": -2.1705, "lon": -79.922})
            resultado.raise_for_status()
            assert resultado.json()["nivel"] == "rojo"
            print("Consulta REST de riesgo después del evento: OK")

        archivo = io.BytesIO()
        Image.new("RGB", (24, 24), "white").save(archivo, "PNG")
        with grpc.insecure_channel("127.0.0.1:50051") as canal_ia:
            resultado = rpc.ClasificadorFotosStub(canal_ia).Clasificar(
                pb.ClasificarPeticion(reporte_id=str(uuid4()),
                                      imagen=pb.Imagen(contenido=archivo.getvalue())), timeout=5)
            assert resultado.clase == pb.CLASE_OTRO and not resultado.supera_umbral and not resultado.detecciones
        print("IA en contenedor sin pesos: gRPC responde otro, sin confirmar peligro: OK")
    finally:
        sql(f"DELETE FROM zonas_riesgo WHERE zona_id='{zona_id}'")
        conexion.close()


if __name__ == "__main__":
    main()
