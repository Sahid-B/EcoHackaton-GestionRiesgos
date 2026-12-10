"""Outbox en Redis: reintentos con evento_id estable y confirmación AMQP."""
import json
import logging
from datetime import datetime, timezone

import pika
from redis.exceptions import LockError

from .dominio import crear_evento, crear_pronostico

log = logging.getLogger(__name__)
REGISTRAR = """
if redis.call('EXISTS', KEYS[1]) == 1 then return 0 end
redis.call('SET', KEYS[2], ARGV[1], 'EX', tonumber(ARGV[2]) or 10800)
redis.call('SET', KEYS[1], '1', 'EX', tonumber(ARGV[2]) or 10800)
return 1
"""


class Publicador:
    def __init__(self, url, exchange):
        self.url, self.exchange = url, exchange

    def publicar(self, evento):
        parametros = pika.URLParameters(self.url)
        parametros.socket_timeout = 10
        parametros.stack_timeout = 20
        parametros.blocked_connection_timeout = 10
        conexion = pika.BlockingConnection(parametros)
        try:
            canal = conexion.channel()
            canal.exchange_declare(exchange=self.exchange, exchange_type="topic", durable=True)
            canal.confirm_delivery()
            canal.basic_publish(
                exchange=self.exchange, routing_key="alertas.pronostico_lluvia" if evento["tipo"] == "pronostico_lluvia" else "riesgo.lluvia_extrema",
                body=json.dumps(evento, allow_nan=False).encode(),
                mandatory=True,
                properties=pika.BasicProperties(
                    content_type="application/json", content_encoding="utf-8", delivery_mode=2,
                    message_id=evento["evento_id"], type=evento["tipo"], app_id="monitoreo-python",
                    timestamp=int(datetime.fromisoformat(evento["ocurrido_en"].replace("Z", "+00:00")).timestamp()),
                ),
            )
        finally:
            if conexion.is_open:
                conexion.close()


class Servicio:
    def __init__(self, redis, publicador):
        self.redis, self.publicador = redis, publicador

    def registrar(self, medicion, ahora=None, *, simulado=False):
        ahora = ahora or datetime.now(timezone.utc)
        if not simulado:
            self.redis.set("monitoreo:medicion:" + medicion.ciudad, medicion.model_dump_json(), ex=10800)
        evento = crear_evento(medicion, ahora, simulado=simulado)
        if evento is None:
            return None
        # Simulaciones separadas del límite horario de las mediciones reales.
        hora = ahora.astimezone(timezone.utc).strftime("%Y%m%d%H")
        identidad = evento["evento_id"] if simulado else medicion.ciudad + ":" + hora
        clave = "monitoreo:salida:" + identidad
        creado = self.redis.eval(REGISTRAR, 2, "monitoreo:reservado:" + identidad,
                                 clave, json.dumps(evento, allow_nan=False))
        if creado:
            return evento["evento_id"]
        return None

    def registrar_pronostico(self, medicion, ahora):
        evento = crear_pronostico(medicion, ahora)
        if evento is None:
            return None
        # Un aviso por ciudad y bloque UTC de seis horas; el ID se conserva en la outbox.
        bloque = int(ahora.timestamp()) // 21600
        identidad = f"pronostico:{medicion.ciudad}:{bloque}"
        creado = self.redis.eval(REGISTRAR, 2, "monitoreo:reservado:" + identidad,
            "monitoreo:salida:" + identidad, json.dumps(evento, allow_nan=False), 21600)
        return evento["evento_id"] if creado else None

    def vaciar(self):
        for clave in self.redis.scan_iter(match="monitoreo:salida:*", count=100):
            if clave.endswith(":lock"):
                continue
            try:
                with self.redis.lock(clave + ":lock", timeout=60, blocking_timeout=0):
                    texto = self.redis.get(clave)
                    if texto is None:
                        continue
                    evento = json.loads(texto)
                    ocurrido = datetime.fromisoformat(evento["ocurrido_en"].replace("Z", "+00:00"))
                    if (datetime.now(timezone.utc) - ocurrido).total_seconds() >= 3600:
                        log.warning("Se descarta evento meteorológico vencido %s", evento["evento_id"])
                    else:
                        self.publicador.publicar(evento)
                    self.redis.delete(clave)
            except LockError:
                continue
            except Exception:
                # No registrar URLs con claves; se conserva el mismo ID para reintentar.
                log.error("No se pudo publicar un evento; queda pendiente en Redis")
