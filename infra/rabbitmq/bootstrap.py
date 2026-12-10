#!/usr/bin/env python3
"""Provisiona la topología de docs/eventos.md; --check prueba una ruta aislada."""
from __future__ import annotations

import argparse
import base64
import json
import os
import time
from urllib.error import HTTPError, URLError
from urllib.parse import quote
from urllib.request import Request, urlopen
import uuid

EXCHANGE = os.environ.get("RABBITMQ_EXCHANGE", "alertabarrio.eventos")
DLX = EXCHANGE + ".dlx"
VHOST = quote(os.environ.get("RABBITMQ_VHOST", "/"), safe="")
BASE = (f"http://{os.environ.get('RABBITMQ_HOST', 'rabbitmq')}:"
        f"{os.environ.get('RABBITMQ_MANAGEMENT_PORT', '15672')}/api")
AUTH = base64.b64encode(
    f"{os.environ['RABBITMQ_USUARIO']}:{os.environ['RABBITMQ_PASSWORD']}".encode()
).decode()
COLAS = ("riesgo.lluvia_extrema", "riesgo.reporte_confirmado", "alertas.riesgo_alto")


def api(method: str, path: str, body=None):
    data = None if body is None else json.dumps(body).encode()
    request = Request(BASE + path, data=data, method=method,
                      headers={"Authorization": "Basic " + AUTH,
                               "Content-Type": "application/json"})
    with urlopen(request, timeout=10) as response:
        raw = response.read()
        return json.loads(raw) if raw else None


def resource(kind: str, name: str) -> str:
    return f"/{kind}/{VHOST}/{quote(name, safe='')}"


def esperar() -> None:
    for intento in range(30):
        try:
            api("GET", "/overview")
            return
        except HTTPError as error:
            if error.code in (401, 403):
                raise RuntimeError("RabbitMQ rechazó las credenciales de .env") from None
            if intento == 29:
                raise RuntimeError(f"RabbitMQ Management respondió HTTP {error.code}") from None
        except (URLError, TimeoutError, ConnectionError):
            if intento == 29:
                raise RuntimeError("RabbitMQ Management no estuvo disponible en el plazo previsto") from None
        time.sleep(2)


def argumentos(cola: str) -> dict:
    return {"x-dead-letter-exchange": DLX,
            "x-dead-letter-routing-key": "dlq." + cola,
            "x-message-ttl": 3_600_000}


def provisionar() -> None:
    for exchange in (EXCHANGE, DLX):
        api("PUT", resource("exchanges", exchange),
            {"type": "topic", "durable": True, "auto_delete": False, "arguments": {}})
    for cola in (*COLAS, "dlq.todos"):
        api("PUT", resource("queues", cola),
            {"durable": True, "auto_delete": False,
             "arguments": argumentos(cola) if cola in COLAS else {}})
        exchange = EXCHANGE if cola in COLAS else DLX
        path = f"/bindings/{VHOST}/e/{quote(exchange, safe='')}/q/{quote(cola, safe='')}"
        api("POST", path, {"routing_key": cola if cola in COLAS else "dlq.#", "arguments": {}})
    path = f"/bindings/{VHOST}/e/{quote(EXCHANGE, safe='')}/q/{quote('alertas.riesgo_alto', safe='')}"
    api("POST", path, {"routing_key": "alertas.pronostico_lluvia", "arguments": {}})
    print("RabbitMQ: exchanges, 3 colas de eventos y DLQ preparados.", flush=True)


def comprobar() -> None:
    for exchange in (EXCHANGE, DLX):
        actual = api("GET", resource("exchanges", exchange))
        assert actual["type"] == "topic" and actual["durable"], exchange
    for cola in (*COLAS, "dlq.todos"):
        actual = api("GET", resource("queues", cola))
        assert actual["durable"] and not actual["auto_delete"], cola
        esperados = argumentos(cola) if cola in COLAS else {}
        # RabbitMQ añade metadatos como x-queue-type=classic al devolver la cola.
        assert all(actual["arguments"].get(k) == v for k, v in esperados.items()), \
            f"{cola}: argumentos de TTL/dead-letter diferentes del contrato"
        bindings = api("GET", resource("queues", cola) + "/bindings")
        exchange = EXCHANGE if cola in COLAS else DLX
        key = cola if cola in COLAS else "dlq.#"
        assert any(b["source"] == exchange and b["routing_key"] == key for b in bindings), cola

    # La clave aleatoria no coincide con las tres routing keys del negocio.
    # Los mensajes de prueba nunca llegan a sus colas ni a Telegram.
    probe = "infra.smoke." + uuid.uuid4().hex
    cola = probe + ".queue"
    dead = probe + ".dead"
    try:
        for name, args in ((cola, {"x-dead-letter-exchange": DLX,
                                  "x-dead-letter-routing-key": probe}), (dead, {})):
            api("PUT", resource("queues", name),
                {"durable": False, "auto_delete": False, "arguments": args})
        for exchange, name in ((EXCHANGE, cola), (DLX, dead)):
            api("POST", f"/bindings/{VHOST}/e/{quote(exchange, safe='')}/q/{name}",
                {"routing_key": probe, "arguments": {}})
        payload = json.dumps({"prueba": probe})
        published = api("POST", resource("exchanges", EXCHANGE) + "/publish",
                        {"routing_key": probe, "payload": payload,
                         "payload_encoding": "string", "properties": {}})
        assert published["routed"], "El exchange no enruta el mensaje de prueba"
        get = {"count": 1, "ackmode": "reject_requeue_false", "encoding": "auto"}
        for _ in range(30):
            messages = api("POST", resource("queues", cola) + "/get", get)
            if messages:
                break
            time.sleep(0.1)
        assert messages and messages[0]["payload"] == payload, "Mensaje de prueba no recibido"
        for _ in range(30):
            rejected = api("POST", resource("queues", dead) + "/get",
                           {**get, "ackmode": "ack_requeue_false"})
            if rejected:
                break
            time.sleep(0.1)
        assert rejected and rejected[0]["payload"] == payload, "El rechazo no pasó por la DLX"
    finally:
        for name in (cola, dead):
            try:
                api("DELETE", resource("queues", name))
            except HTTPError as error:
                if error.code != 404:
                    raise
    print("RabbitMQ: topología, publicación, consumo y dead-letter verificados.", flush=True)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    try:
        esperar()
        comprobar() if args.check else provisionar()
    except (AssertionError, RuntimeError, HTTPError, URLError) as error:
        # No imprimir peticiones, cabeceras ni credenciales.
        print(f"Error al preparar/comprobar RabbitMQ: {error}", flush=True)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
