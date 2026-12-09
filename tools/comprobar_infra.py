#!/usr/bin/env python3
"""Prueba salud, acceso a datos y RabbitMQ en la infraestructura ya levantada."""
from __future__ import annotations

import argparse
import json
from pathlib import Path
import subprocess
import time
import uuid

RAIZ = Path(__file__).resolve().parent.parent
SERVICIOS = {"postgis", "postgres", "mongo", "redis", "rabbitmq"}
INICIALIZADORES = {"rabbitmq-init", "postgis-init", "postgres-init"}


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--env-file", default=".env")
    parser.add_argument("--project-name", default="alertabarrio")
    parser.add_argument("--timeout", type=int, default=180)
    args = parser.parse_args()
    compose = ["docker", "compose", "--env-file", args.env_file,
               "--project-name", args.project_name]

    def ejecutar(*command: str) -> str:
        result = subprocess.run([*compose, *command], cwd=RAIZ,
                                capture_output=True, text=True, encoding="utf-8",
                                errors="replace", timeout=60)
        if result.returncode:
            detalle = "\n".join(s for s in (result.stdout.strip(), result.stderr.strip()) if s)
            raise RuntimeError(detalle or f"Falló docker compose {command[0]}")
        return result.stdout

    def ejecutar_en(servicio: str, *command: str) -> str:
        return ejecutar("exec", "-T", servicio, *command)

    try:
        ejecutar("config", "--quiet")
        limite = time.monotonic() + args.timeout
        print("Esperando servicios healthy y bootstrap terminado...", flush=True)
        while True:
            raw = ejecutar("ps", "--all", "--format", "json").strip()
            states = (json.loads(raw) if raw.startswith("[") else
                      [json.loads(line) for line in raw.splitlines() if line])
            actual = {s["Service"]: s for s in states}
            if not (SERVICIOS | INICIALIZADORES).issubset(actual):
                raise RuntimeError("Faltan contenedores. Ejecuta primero docker compose up -d.")
            for nombre in INICIALIZADORES:
                init = actual[nombre]
                if init["State"] == "exited" and init.get("ExitCode", 0) != 0:
                    raise RuntimeError(f"{nombre} falló. Revisa docker compose logs {nombre}.")
            if (all(actual[s].get("Health") == "healthy" for s in SERVICIOS)
                    and all(actual[n]["State"] == "exited" and actual[n].get("ExitCode", 0) == 0
                            for n in INICIALIZADORES)):
                break
            if time.monotonic() >= limite:
                summary = ", ".join(f"{s}: {v['State']}/{v.get('Health', '')}"
                                    for s, v in actual.items())
                raise RuntimeError("Se agotó la espera: " + summary)
            time.sleep(2)
        print("OK: cinco servicios healthy, migraciones y bootstrap con exit 0.", flush=True)

        sql = '''PGPASSWORD="$POSTGRES_PASSWORD" psql -h postgis -U "$POSTGRES_USER" \
            -d "$POSTGRES_DB" -v ON_ERROR_STOP=1 -tAc \
            "BEGIN; CREATE TEMP TABLE infra_smoke(p geometry(Point,4326)); \
            INSERT INTO infra_smoke VALUES(ST_SetSRID(ST_MakePoint(-79.92,-2.17),4326)); \
            SELECT ST_AsText(p) FROM infra_smoke; ROLLBACK;"'''
        assert "POINT(-79.92 -2.17)" in ejecutar_en("postgis", "sh", "-ec", sql)
        print("OK: PostGIS almacena y consulta geometrías WGS84.", flush=True)

        sql = '''PGPASSWORD="$POSTGRES_PASSWORD" psql -h postgres -U "$POSTGRES_USER" \
            -d "$POSTGRES_DB" -v ON_ERROR_STOP=1 -tAc \
            "BEGIN; CREATE TEMP TABLE infra_smoke(valor int); \
            INSERT INTO infra_smoke VALUES(42); SELECT valor FROM infra_smoke; ROLLBACK;"'''
        assert "42" in ejecutar_en("postgres", "sh", "-ec", sql)
        ejecutar_en("postgres", "pg_isready", "-h", "postgis", "-p", "5432")
        print("OK: PostgreSQL escribe/lee y alcanza PostGIS por la red compartida.", flush=True)

        mongo = '''const u=encodeURIComponent(process.env.MONGO_INITDB_ROOT_USERNAME);
const p=encodeURIComponent(process.env.MONGO_INITDB_ROOT_PASSWORD);
const conn=new Mongo(`mongodb://${u}:${p}@mongo:27017/admin`);
const c=conn.getDB(process.env.MONGO_INITDB_DATABASE).getCollection('_infra_smoke');
const id=new ObjectId();
try { c.insertOne({_id:id,valor:42});
      if(c.findOne({_id:id}).valor!==42) quit(1); print('OK'); }
finally { c.deleteOne({_id:id}); }'''
        assert "OK" in ejecutar_en("mongo", "mongosh", "--quiet", "--eval", mongo)
        print("OK: MongoDB autentica, escribe y lee en la base de reportes.", flush=True)

        key = "infra:smoke:" + uuid.uuid4().hex
        redis = '''export REDISCLI_AUTH="$REDIS_PASSWORD"
for db in 0 1; do
  redis-cli -h redis -n "$db" SET "$1" prueba EX 30 > /dev/null
  test "$(redis-cli -h redis -n "$db" --raw GET "$1")" = prueba
  redis-cli -h redis -n "$db" DEL "$1" > /dev/null
done'''
        ejecutar_en("redis", "sh", "-ec", redis, "sh", key)
        print("OK: Redis autentica y escribe/lee las bases 0 y 1.", flush=True)
        print(ejecutar("run", "--rm", "--no-deps", "rabbitmq-init",
                       "python", "/bootstrap/rabbitmq.py", "--check").strip(), flush=True)
    except (RuntimeError, AssertionError, OSError, subprocess.TimeoutExpired) as error:
        print(f"FALLO: {error}", flush=True)
        return 1
    print("Infraestructura verificada.", flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
