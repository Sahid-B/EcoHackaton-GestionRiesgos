#!/usr/bin/env python3
"""Prueba Docker aislada: Gateway, Usuarios, Reportes, Riesgo y Alertas. Sin Telegram real."""

from __future__ import annotations

import base64
from datetime import datetime, timezone
import hashlib
import hmac
import json
import os
from pathlib import Path
import re
import struct
import subprocess
import sys
import time
import traceback
import urllib.error
import urllib.request
import uuid
import zlib

RAIZ = Path(__file__).resolve().parent.parent
SERVICIOS = [
    "gateway-spring",
    "usuarios-net",
    "riesgo-net",
    "reportes-spring",
    "alertas-node",
]


def ahora() -> str:
    return (
        datetime.now(timezone.utc)
        .isoformat(timespec="milliseconds")
        .replace("+00:00", "Z")
    )


def pedir(url, datos=None, *, headers=None, cuerpo=None):
    cabeceras = dict(headers or {})
    if datos is not None:
        cuerpo = json.dumps(datos).encode()
        cabeceras["Content-Type"] = "application/json"
    req = urllib.request.Request(url, data=cuerpo, headers=cabeceras)
    try:
        respuesta = urllib.request.urlopen(req, timeout=20)
    except urllib.error.HTTPError as error:
        respuesta = error
    with respuesta:
        raw = respuesta.read()
        es_json = "json" in respuesta.headers.get("Content-Type", "")
        return respuesta.status, json.loads(raw) if es_json and raw else raw


def esperar(comprobar, descripcion, segundos=30):
    limite = time.monotonic() + segundos
    while time.monotonic() < limite:
        valor = comprobar()
        if valor:
            return valor
        time.sleep(0.2)
    raise RuntimeError("Tiempo agotado: " + descripcion)


def multipart(campos):
    frontera = "prueba-" + uuid.uuid4().hex
    partes = []
    for nombre, valor in campos.items():
        partes.append(
            f'--{frontera}\r\nContent-Disposition: form-data; name="{nombre}"\r\n\r\n{valor}\r\n'.encode()
        )

    def bloque(tipo, datos):
        return (
            struct.pack(">I", len(datos))
            + tipo
            + datos
            + struct.pack(">I", zlib.crc32(tipo + datos))
        )

    png = b"\x89PNG\r\n\x1a\n" + bloque(
        b"IHDR", struct.pack(">IIBBBBB", 1, 1, 8, 2, 0, 0, 0)
    )
    png += bloque(b"IDAT", zlib.compress(b"\x00\x00\xff\x00")) + bloque(b"IEND", b"")
    partes += [
        f'--{frontera}\r\nContent-Disposition: form-data; name="foto"; filename="prueba.png"\r\nContent-Type: image/png\r\n\r\n'.encode(),
        png,
        f"\r\n--{frontera}--\r\n".encode(),
    ]
    return b"".join(partes), "multipart/form-data; boundary=" + frontera


def main() -> int:
    identificador = uuid.uuid4().hex[:12]
    proyecto = "alertabarrio-prueba-" + identificador
    carpeta = RAIZ / "target" / "integracion" / identificador
    carpeta.mkdir(parents=True)
    entorno = carpeta / ".env"
    subprocess.run(
        [
            sys.executable,
            str(RAIZ / "tools/preparar_entorno.py"),
            "--output",
            str(entorno),
        ],
        check=True,
        capture_output=True,
    )
    texto = entorno.read_text(encoding="utf-8")
    texto = re.sub(
        r"^((?:PUERTO_[A-Z_]+|RABBITMQ_PUERTO|RABBITMQ_PUERTO_PANEL))=.*$",
        r"\1=0",
        texto,
        flags=re.M,
    )
    entorno.write_text(texto, encoding="utf-8")
    variables = dict(re.findall(r"^([A-Z_]+)=([^\n]*)", texto, re.M))
    # El shell tiene prioridad sobre --env-file: excluir sus credenciales y destinos.
    limpio = {k: v for k, v in os.environ.items() if k not in variables}
    limpio.update({"COMPOSE_PARALLEL_LIMIT": "1", "COMPOSE_BAKE": "false"})
    compose = [
        "docker",
        "compose",
        "--project-name",
        proyecto,
        "--env-file",
        str(entorno),
        "-f",
        str(RAIZ / "docker-compose.yml"),
        "-f",
        str(RAIZ / "infra/pruebas/compose.yml"),
    ]
    registros = carpeta / "docker.log"
    pasos = []
    propio = False
    codigo = 1

    def ejecutar(*args, entrada=None, timeout=120):
        resultado = subprocess.run(
            [*compose, *args],
            cwd=RAIZ,
            env=limpio,
            input=entrada,
            text=True,
            encoding="utf-8",
            errors="replace",
            capture_output=True,
            timeout=timeout,
        )
        with registros.open("a", encoding="utf-8") as archivo:
            archivo.write(
                "\nCOMPOSE "
                + " ".join(args[:3])
                + "\n"
                + resultado.stdout
                + resultado.stderr
            )
        if resultado.returncode:
            raise RuntimeError(f"docker compose {args[0]} fallo; consulta {registros}")
        return resultado.stdout.strip()

    def sql(consulta, motor="postgis"):
        return ejecutar(
            "exec",
            "-T",
            motor,
            "sh",
            "-ec",
            'export PGPASSWORD="$POSTGRES_PASSWORD"; exec psql -X -U "$POSTGRES_USER" -d "$POSTGRES_DB" -v ON_ERROR_STOP=1 -At',
            entrada=consulta,
        )

    def puerto(servicio, interno):
        publicado = ejecutar("port", servicio, str(interno)).splitlines()[0]
        return publicado.rsplit(":", 1)[1]

    def ok(descripcion):
        pasos.append(descripcion)
        print("OK: " + descripcion, flush=True)

    try:
        ejecutar("config", "--quiet")
        assert not ejecutar("ps", "--all", "--quiet"), (
            "El proyecto de prueba debe ser nuevo"
        )
        propio = True
        print("Construyendo y levantando un proyecto Docker aislado...", flush=True)
        ejecutar(
            "up",
            "-d",
            "--build",
            "--wait",
            "--wait-timeout",
            "240",
            *SERVICIOS,
            timeout=1800,
        )
        base = "http://127.0.0.1:" + puerto("gateway-spring", 8080)
        telegram = "http://127.0.0.1:" + puerto("telegram-simulado", 8082)
        alertas = "http://127.0.0.1:" + puerto("alertas-node", 3000)
        rabbit = "http://127.0.0.1:" + puerto("rabbitmq", 15672) + "/api"
        auth_rabbit = {
            "Authorization": "Basic "
            + base64.b64encode(
                (
                    variables["RABBITMQ_USUARIO"] + ":" + variables["RABBITMQ_PASSWORD"]
                ).encode()
            ).decode()
        }
        esperar(
            lambda: pedir(alertas + "/salud")[1].get("alertas_activas"),
            "consumidor de Alertas activo",
        )
        ok("Servicios reales saludables; Telegram simulado, sin token externo")

        assert sql("SELECT count(*) FROM ciudades;").strip() == "5"
        sql((RAIZ / "infra/pruebas/semilla.sql").read_text(encoding="utf-8"))
        correo = f"integracion.{identificador}@example.invalid"
        acceso = {
            "correo": correo,
            "password": "Clave-Solo-Pruebas-2026",
            "nombre": "Prueba Integracion",
            "ciudad": "guayaquil",
        }
        status, sesion = pedir(base + "/api/usuarios/auth/registro", acceso)
        assert status == 201, "Registro real debe devolver 201"
        assert pedir(base + "/api/usuarios/auth/registro", acceso)[0] == 409
        assert (
            pedir(
                base + "/api/usuarios/auth/login",
                {"correo": correo, "password": "incorrecta"},
            )[0]
            == 401
        )
        status, sesion = pedir(
            base + "/api/usuarios/auth/login",
            {"correo": correo, "password": acceso["password"]},
        )
        assert status == 200, "Login real debe devolver 200"
        token = sesion["token"]
        partes = token.split(".")
        firma = hmac.new(
            base64.b64decode(variables["JWT_SECRETO"]),
            (partes[0] + "." + partes[1]).encode(),
            hashlib.sha256,
        ).digest()
        assert hmac.compare_digest(
            firma, base64.urlsafe_b64decode(partes[2] + "=" * (-len(partes[2]) % 4))
        )
        headers = {
            "Authorization": "Bearer " + token,
            "X-Usuario-Id": str(uuid.uuid4()),
            "X-Usuario-Rol": "autoridad",
        }
        assert pedir(base + "/api/alertas/suscripciones/yo")[0] == 401
        assert pedir(base + "/api/alertas/suscripciones/yo", headers=headers) == (
            200,
            [],
        )
        ok("Registro/login/PostgreSQL y JWT de Usuarios aceptado por el Gateway")

        status, riesgo = pedir(base + "/api/riesgo?lat=-2.171&lon=-79.922")
        assert status == 200 and riesgo["nivel"] == "verde"
        assert riesgo["punto_seguro"]["nombre"] == "REFUGIO SIMULADO - SOLO PRUEBA"
        status, capa = pedir(base + "/api/riesgo/capas/guayaquil/inundacion")
        assert (
            status == 200
            and capa["type"] == "FeatureCollection"
            and len(capa["features"]) == 1
        )
        ok("Consulta de riesgo y GeoJSON a traves del Gateway y PostGIS")

        cuerpo, tipo = multipart(
            {
                "tipo_riesgo": "inundacion",
                "ciudad": "guayaquil",
                "lat": "-2.171",
                "lon": "-79.922",
                "descripcion": "PRUEBA AISLADA SIN EMERGENCIA",
            }
        )
        status, reporte = pedir(
            base + "/api/reportes",
            cuerpo=cuerpo,
            headers={**headers, "Content-Type": tipo},
        )
        assert status == 201 and reporte["estado"] == "pendiente", (
            "Sin IA real el reporte debe quedar pendiente"
        )
        assert reporte["usuario_id"] == sesion["usuario"]["usuario_id"], (
            "El Gateway debe reescribir cabeceras falsas"
        )
        assert pedir(base + reporte["foto_url"], headers=headers)[0] == 200
        ok(
            "JWT real -> Reportes -> Mongo/foto; sin IA queda pendiente y no confirma falsamente"
        )

        chat = "9007199254740993"

        def mensajes():
            return pedir(telegram + "/prueba/mensajes")[1]

        def update(datos):
            assert pedir(telegram + "/prueba/updates", datos)[0] == 200

        def mensaje(texto):
            return {
                "message": {
                    "date": int(time.time()),
                    "chat": {"id": chat, "type": "private"},
                    "from": {"id": chat},
                    "text": texto,
                }
            }

        update(mensaje("/start"))
        esperar(
            lambda: any("Tu chat_id" in m["text"] for m in mensajes()),
            "respuesta a /start",
        )
        status, pendiente = pedir(
            base + "/api/alertas/suscripciones",
            {"chat_id": chat, "ciudad": "guayaquil", "lat": -2.171, "lon": -79.922},
            headers=headers,
        )
        assert status == 201 and pendiente["activa"] is False
        assert pendiente["usuario_id"] == sesion["usuario"]["usuario_id"]
        assert pendiente["enlace_telegram"].startswith(
            "https://t.me/integracion_bot?start="
        )
        update(mensaje("/start " + pendiente["suscripcion_id"]))
        esperar(
            lambda: any("Confirma solo" in m["text"] for m in mensajes()),
            "solicitud de confirmacion",
        )
        update(
            {
                "callback_query": {
                    "id": str(uuid.uuid4()),
                    "data": "confirmar:" + pendiente["suscripcion_id"],
                    "from": {"id": chat},
                    "message": {"chat": {"id": chat, "type": "private"}},
                }
            }
        )
        esperar(
            lambda: pedir(base + "/api/alertas/suscripciones/yo", headers=headers)[1][
                0
            ]["activa"],
            "confirmacion de suscripcion",
        )
        ok("PWA/API autenticada -> Redis -> confirmacion desde el mismo chat")

        def publicar(evento, clave):
            status, respuesta = pedir(
                rabbit + "/exchanges/%2F/alertabarrio.eventos/publish",
                {
                    "properties": {
                        "message_id": evento["evento_id"],
                        "content_type": "application/json",
                        "delivery_mode": 2,
                    },
                    "routing_key": clave,
                    "payload": json.dumps(evento),
                    "payload_encoding": "string",
                },
                headers=auth_rabbit,
            )
            assert status == 200 and respuesta["routed"], (
                "RabbitMQ debe enrutar el evento"
            )

        def alertas_recibidas():
            return [m for m in mensajes() if m["text"].startswith("AlertaBarrio EC · ")]

        lluvia = json.loads(
            (RAIZ / "docs/ejemplos/eventos/lluvia_extrema.json").read_text(
                encoding="utf-8"
            )
        )
        lluvia["evento_id"] = str(uuid.uuid4())
        lluvia["ocurrido_en"] = ahora()
        lluvia["datos"]["medido_en"] = ahora()
        lluvia["datos"].update(
            {"ciudad": "guayaquil", "lluvia_mm_24h": 160, "lluvia_mm_1h": 40}
        )
        publicar(lluvia, "riesgo.lluvia_extrema")
        esperar(
            lambda: len(alertas_recibidas()) == 1,
            "lluvia -> Riesgo -> Telegram simulado",
        )
        assert "NARANJA" in alertas_recibidas()[0]["text"], (
            "La primera alerta debe ser naranja"
        )
        assert "REFUGIO SIMULADO" in alertas_recibidas()[0]["text"], (
            "La alerta debe incluir el punto seguro de prueba"
        )
        esperar(
            lambda: (
                pedir(base + "/api/riesgo?lat=-2.171&lon=-79.922")[1]["nivel"]
                == "naranja"
            ),
            "nivel recalculado en PostGIS",
        )
        ok(
            "lluvia_extrema simulada -> RabbitMQ -> Riesgo/PostGIS -> Alertas/Redis -> Telegram simulado"
        )

        confirmado = json.loads(
            (RAIZ / "docs/ejemplos/eventos/reporte_confirmado.json").read_text(
                encoding="utf-8"
            )
        )
        confirmado["evento_id"] = str(uuid.uuid4())
        confirmado["ocurrido_en"] = ahora()
        confirmado["datos"].update(
            {
                "reporte_id": str(uuid.uuid4()),
                "ciudad": "guayaquil",
                "tipo_riesgo": "inundacion",
                "lat": -2.171,
                "lon": -79.922,
            }
        )
        publicar(confirmado, "riesgo.reporte_confirmado")
        esperar(
            lambda: len(alertas_recibidas()) == 2,
            "reporte confirmado simulado -> Riesgo -> alerta",
        )
        assert "ROJO" in alertas_recibidas()[1]["text"]
        publicar(lluvia, "riesgo.lluvia_extrema")
        publicar(confirmado, "riesgo.reporte_confirmado")
        time.sleep(1)
        assert len(alertas_recibidas()) == 2, (
            "Eventos duplicados no deben generar alertas adicionales"
        )
        assert sql("SELECT count(*) FROM reportes_confirmados;").strip() == "1"
        assert sql("SELECT count(*) FROM eventos_procesados;").strip() == "2"
        ok(
            "reporte_confirmado simulado -> alerta roja; duplicados sin efectos repetidos"
        )

        sql(
            "UPDATE ciudades SET nombre='Nombre preservado en prueba' WHERE slug='guayaquil';"
        )
        ejecutar("run", "--rm", "--no-deps", "postgis-init")
        ejecutar("run", "--rm", "--no-deps", "postgres-init")
        assert (
            sql("SELECT nombre FROM ciudades WHERE slug='guayaquil';").strip()
            == "Nombre preservado en prueba"
        )
        assert sql("SELECT count(*) FROM reportes_confirmados;").strip() == "1"
        assert sql("SELECT count(*) FROM usuarios;", motor="postgres").strip() == "1"
        assert (
            pedir(
                base + "/api/usuarios/auth/login",
                {"correo": correo, "password": acceso["password"]},
            )[0]
            == 200
        )
        ok(
            "Migraciones repetibles sobre volumen existente conservan usuarios, eventos y ciudades"
        )

        update(mensaje("/baja"))
        esperar(
            lambda: (
                pedir(base + "/api/alertas/suscripciones/yo", headers=headers)
                == (200, [])
            ),
            "baja del chat",
        )
        ok("Baja de suscripciones a traves del bot")
        codigo = 0
    except (Exception, KeyboardInterrupt) as error:
        (carpeta / "fallo.log").write_text(traceback.format_exc(), encoding="utf-8")
        print(f"FALLO: {type(error).__name__}: {error}", flush=True)
        if propio:
            try:
                ejecutar("logs", "--no-color", "--tail", "100")
            except Exception:
                pass
        codigo = 1
    finally:
        if propio:
            # Solo se retiran recursos creados por esta ejecución con nombre y ruta propios.
            assert re.fullmatch(r"alertabarrio-prueba-[a-f0-9]{12}", proyecto)
            assert carpeta.resolve().is_relative_to(
                (RAIZ / "target/integracion").resolve()
            )
            try:
                ejecutar("down", "--volumes", "--remove-orphans", timeout=180)
                print(
                    "Proyecto de prueba eliminado; entorno del usuario conservado.",
                    flush=True,
                )
            except Exception:
                codigo = 1
                print(
                    "No se completo la limpieza del proyecto de prueba: " + proyecto,
                    flush=True,
                )
        (carpeta / "resultado.json").write_text(
            json.dumps(
                {
                    "correcto": codigo == 0,
                    "pasos_correctos": pasos,
                    "telegram": "simulado",
                    "ia": "no iniciada en esta prueba; reporte queda pendiente",
                    "monitoreo": "evento sintetico",
                },
                ensure_ascii=False,
                indent=2,
            ),
            encoding="utf-8",
        )
        print("Evidencia: " + str(carpeta), flush=True)
    return codigo


if __name__ == "__main__":
    raise SystemExit(main())
