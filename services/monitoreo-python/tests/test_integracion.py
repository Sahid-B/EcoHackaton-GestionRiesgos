"""Redis y RabbitMQ reales en instancias exclusivas de pruebas."""
import json
import os
from datetime import datetime, timedelta, timezone
from uuid import uuid4

import httpx
import pika
import pytest
import redis
from fastapi.testclient import TestClient

from monitoreo.app import crear_app
from monitoreo.dominio import Medicion
from monitoreo.servicio import Publicador, Servicio

pytestmark = pytest.mark.skipif(not os.getenv("TEST_REDIS_URL") or not os.getenv("TEST_RABBITMQ_URL"),
                                reason="Requiere instancias exclusivas de Redis y RabbitMQ")


@pytest.fixture
def entorno():
    base = redis.Redis.from_url(os.environ["TEST_REDIS_URL"], decode_responses=True)
    base.flushdb()  # El runner crea una base Redis exclusiva y efímera.
    conexion = pika.BlockingConnection(pika.URLParameters(os.environ["TEST_RABBITMQ_URL"]))
    canal = conexion.channel()
    exchange = "pruebas." + uuid4().hex
    canal.exchange_declare(exchange=exchange, exchange_type="topic", durable=True)
    cola = canal.queue_declare(queue="", exclusive=True).method.queue
    canal.queue_bind(exchange=exchange, queue=cola, routing_key="riesgo.lluvia_extrema")
    servicio = Servicio(base, Publicador(os.environ["TEST_RABBITMQ_URL"], exchange))
    yield servicio, canal, cola
    canal.exchange_delete(exchange=exchange)
    conexion.close()
    base.flushdb()
    base.close()


def crear_medicion():
    return Medicion(ciudad="guayaquil", medido_en=datetime.now(timezone.utc),
                    lluvia_mm_1h=31, lluvia_mm_24h=96, marea_m=2.7, fuente="combinado")


def test_publicacion_confirmada_y_limite_horario(entorno):
    servicio, canal, cola = entorno
    m = crear_medicion()
    primero = servicio.registrar(m)
    assert servicio.registrar(m) is None
    servicio.vaciar()
    metodo, propiedades, cuerpo = canal.basic_get(cola, auto_ack=True)
    assert metodo is not None
    evento = json.loads(cuerpo)
    assert propiedades.message_id == primero == evento["evento_id"]
    assert propiedades.delivery_mode == 2
    assert evento["datos"]["umbral_superado"] == "combinado"
    servicio.vaciar()
    assert canal.basic_get(cola, auto_ack=True)[0] is None
    siguiente = servicio.registrar(m, datetime.now(timezone.utc) + timedelta(hours=1))
    assert siguiente is not None and siguiente != primero


def test_sin_ruta_conserva_outbox_y_reintenta_mismo_id(entorno):
    servicio, canal, cola = entorno
    exchange = servicio.publicador.exchange
    canal.queue_unbind(queue=cola, exchange=exchange, routing_key="riesgo.lluvia_extrema")
    identidad = servicio.registrar(crear_medicion())
    servicio.vaciar()
    pendientes = list(servicio.redis.scan_iter("monitoreo:salida:*"))
    assert len(pendientes) == 1
    assert json.loads(servicio.redis.get(pendientes[0]))["evento_id"] == identidad
    canal.queue_bind(queue=cola, exchange=exchange, routing_key="riesgo.lluvia_extrema")
    servicio.vaciar()
    assert json.loads(canal.basic_get(cola, auto_ack=True)[2])["evento_id"] == identidad
    assert not list(servicio.redis.scan_iter("monitoreo:salida:*"))


def test_api_diagnostico_y_simulacion_protegida(entorno, monkeypatch):
    servicio, canal, cola = entorno
    with TestClient(crear_app(servicio, httpx.Client(), programar=False)) as cliente:
        assert cliente.get("/salud").status_code == 200
        assert cliente.get("/mediciones/guayaquil").status_code == 404
        assert cliente.get("/mediciones/ciudad-desconocida").status_code == 422
        datos = crear_medicion().model_dump(mode="json")
        assert cliente.post("/simular", json=datos).status_code == 404
        monkeypatch.setenv("MONITOREO_TOKEN_SIMULACION", "solo-pruebas")
        assert cliente.post("/simular", json=datos).status_code == 403
        respuesta = cliente.post("/simular", json=datos, headers={"X-Token-Simulacion": "solo-pruebas"})
        assert respuesta.status_code == 202
        evento = json.loads(canal.basic_get(cola, auto_ack=True)[2])
        assert evento["simulado"] is True
        assert cliente.get("/mediciones/guayaquil").status_code == 404
        servicio.registrar(crear_medicion())
        assert cliente.get("/mediciones/guayaquil").status_code == 200
