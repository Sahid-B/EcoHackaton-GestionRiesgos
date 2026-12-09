#!/usr/bin/env python3
"""Genera un .env local coherente, con claves aleatorias y sin sobrescribir."""
from __future__ import annotations

import argparse
import base64
from pathlib import Path
import secrets

RAIZ = Path(__file__).resolve().parent.parent


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=RAIZ / ".env")
    args = parser.parse_args()
    texto = (RAIZ / ".env.example").read_text(encoding="utf-8")
    # El mismo reemplazo se aplica a la variable y a sus cadenas de conexión.
    for componente in ("postgis", "postgres", "mongo", "redis", "rabbitmq"):
        texto = texto.replace(f"<password-{componente}>", secrets.token_urlsafe(24))
    texto = texto.replace("<secreto-jwt-base64-min-32-bytes>",
                          base64.b64encode(secrets.token_bytes(48)).decode("ascii"))
    try:
        with args.output.open("x", encoding="utf-8", newline="\n") as archivo:
            archivo.write(texto)
    except FileExistsError:
        parser.exit(1, f"Ya existe {args.output}; se conserva sin cambios.\n")
    print(f"Entorno creado: {args.output}")
    print("Las claves quedan en ese archivo. Los tokens externos se completan cuando se usen.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
