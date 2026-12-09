#!/usr/bin/env python3
"""Valida ejemplos REALES contra los esquemas de docs/openapi.yaml.

Por que existe este script
--------------------------
`validar_contratos.py` revisa la ESTRUCTURA del contrato (que existan las
rutas, que no haya $ref roto, que los enum coincidan). Eso no basta: un
esquema puede estar bien formado y aun asi rechazar un cuerpo legitimo.

El caso concreto que motivo este script: en OpenAPI 3.0.3 `nullable: true`
solo tiene efecto como hermano de `type`. Si se escribe junto a un `$ref` o
dentro de un `allOf`, el validador lo ignora y el esquema deja de aceptar
`null` -- sin que nada falle al leer el YAML. Un reporte pendiente con
`clasificacion: null` seria rechazado en tiempo de ejecucion.

Que hace
--------
1. Carga docs/openapi.yaml, traduce el dialecto OpenAPI 3.0 a JSON Schema
   (`nullable: true` -> `type: [..., "null"]`) y resuelve los `$ref`.
2. Valida CADA `example` y `examples[*].value` embebido en el spec contra el
   esquema al que acompana.
3. Valida los ficheros de docs/ejemplos/rest/ contra el esquema que les
   corresponde.
4. Comprueba de forma explicita los tres casos nulos que pidio la revision:
   riesgo verde con `zona` y `tipo_riesgo` nulos, punto seguro inexistente y
   reporte pendiente con `clasificacion: null`.
5. Comprueba casos NEGATIVOS: cuerpos que el contrato DEBE rechazar. Si uno
   de ellos pasa, el contrato es demasiado permisivo y el script falla.

Dependencias
------------
    pip install pyyaml jsonschema

No sustituye a `openapi-spec-validator docs/openapi.yaml` (que valida el
documento OpenAPI en si). Ejecuta los dos.

Uso
---
    python tools/validar_instancias.py
"""

from __future__ import annotations

import copy
import json
import pathlib
import sys

RAIZ = pathlib.Path(__file__).resolve().parent.parent
SPEC = RAIZ / "docs" / "openapi.yaml"
EJEMPLOS_REST = RAIZ / "docs" / "ejemplos" / "rest"

fallos: list[str] = []
comprobaciones = 0


def revisar(condicion: bool, descripcion: str) -> bool:
    global comprobaciones
    comprobaciones += 1
    if not condicion:
        fallos.append(descripcion)
    return condicion


# --------------------------------------------------------------------------
# OpenAPI 3.0 -> JSON Schema
# --------------------------------------------------------------------------

def a_json_schema(nodo, raiz):
    """Traduce un esquema OpenAPI 3.0 a JSON Schema draft 2020-12.

    - `nullable: true` se convierte en la union del tipo con "null".
    - Los `$ref` se resuelven en linea (el spec no tiene ciclos).
    - Se eliminan las palabras que JSON Schema no entiende (`example`,
      `discriminator`, `xml`, extensiones `x-`).
    """
    if isinstance(nodo, list):
        return [a_json_schema(x, raiz) for x in nodo]
    if not isinstance(nodo, dict):
        return nodo

    if "$ref" in nodo:
        destino = resolver(nodo["$ref"], raiz)
        return a_json_schema(destino, raiz)

    salida = {}
    # OAS 3.0: nullable solo amplía el type declarado en este mismo objeto.
    anulable = nodo.get("nullable") is True and "type" in nodo
    for clave, valor in nodo.items():
        if clave in ("nullable", "example", "examples", "discriminator", "xml"):
            continue
        if clave.startswith("x-"):
            continue
        if clave == "format":
            # No validamos formatos (uuid, date-time) aqui: lo hace
            # validar_ejemplos.py con reglas propias del proyecto.
            continue
        salida[clave] = a_json_schema(valor, raiz)

    if anulable:
        tipo = salida.get("type")
        if isinstance(tipo, str):
            salida["type"] = [tipo, "null"]
        elif isinstance(tipo, list):
            if "null" not in tipo:
                salida["type"] = tipo + ["null"]
        # nullable no amplía enum: el contrato debe incluir null explícitamente.
        # `required` no aplica cuando el valor es null; con type union
        # jsonschema ya solo aplica las palabras de objeto a los objetos.
    return salida


def resolver(ref: str, raiz: dict):
    if not ref.startswith("#/"):
        raise ValueError(f"$ref externo no soportado: {ref}")
    actual = raiz
    for parte in ref[2:].split("/"):
        parte = parte.replace("~1", "/").replace("~0", "~")
        actual = actual[parte]
    return actual


# --------------------------------------------------------------------------
# Recorrido del spec
# --------------------------------------------------------------------------

def recoger_pares_ejemplo(spec):
    """Devuelve [(ruta_legible, esquema_openapi, instancia), ...]."""
    pares = []

    def visitar_media(ruta, media):
        if not isinstance(media, dict):
            return
        esquema = media.get("schema")
        if esquema is None:
            return
        if "example" in media:
            pares.append((f"{ruta}.example", esquema, media["example"]))
        for nombre, caso in (media.get("examples") or {}).items():
            if isinstance(caso, dict) and "value" in caso:
                pares.append((f"{ruta}.examples.{nombre}", esquema, caso["value"]))

    def visitar_contenido(ruta, nodo):
        for tipo_mime, media in (nodo.get("content") or {}).items():
            if tipo_mime.endswith(("json", "geo+json")):
                visitar_media(f"{ruta}[{tipo_mime}]", media)

    for ruta, operaciones in (spec.get("paths") or {}).items():
        for metodo, op in operaciones.items():
            if metodo not in ("get", "post", "put", "patch", "delete"):
                continue
            base = f"paths.{ruta}.{metodo}"
            if isinstance(op.get("requestBody"), dict):
                visitar_contenido(f"{base}.requestBody", op["requestBody"])
            for codigo, resp in (op.get("responses") or {}).items():
                if isinstance(resp, dict) and "content" in resp:
                    visitar_contenido(f"{base}.responses.{codigo}", resp)

    for nombre, resp in ((spec.get("components") or {}).get("responses") or {}).items():
        if isinstance(resp, dict) and "content" in resp:
            visitar_contenido(f"components.responses.{nombre}", resp)

    return pares


# --------------------------------------------------------------------------
# Casos nulos exigidos por la revision + casos negativos
# --------------------------------------------------------------------------

CASOS_NULOS = [
    (
        "Riesgo verde: zona y tipo_riesgo nulos",
        "RiesgoRespuesta",
        {
            "nivel": "verde",
            "tipo_riesgo": None,
            "mensaje": "No hay riesgo detectado en tu ubicacion.",
            "zona": None,
            "punto": {"lat": -2.145, "lon": -79.89},
            "punto_seguro": None,
            "factores": {
                "lluvia_mm_24h": 4.2,
                "marea_m": 1.1,
                "velocidad_mm_ano": None,
                "reportes_confirmados_24h": 0,
            },
            "actualizado_en": "2026-12-08T14:35:02.418Z",
        },
    ),
    (
        "Punto seguro inexistente (punto_seguro null) con zona presente",
        "RiesgoRespuesta",
        {
            "nivel": "naranja",
            "tipo_riesgo": "socavon",
            "mensaje": "Se confirmo un hundimiento cerca de tu calle.",
            "zona": {
                "zona_id": "c2f5e3b1-0a4d-4b8f-9e62-7d1a0b3c4e52",
                "nombre": "Cooperativa Juan Eulogio Paz y Mino",
                "ciudad": "santo-domingo",
            },
            "punto": {"lat": -0.25304, "lon": -79.17529},
            "punto_seguro": None,
            "factores": {
                "lluvia_mm_24h": 74.1,
                "marea_m": None,
                "velocidad_mm_ano": -18.5,
                "reportes_confirmados_24h": 1,
            },
            "actualizado_en": "2026-12-08T14:40:55.300Z",
        },
    ),
    (
        "Reporte pendiente con clasificacion null",
        "Reporte",
        {
            "reporte_id": "9d2f1c3b-4a5e-4f60-9b71-c2d3e4f5a6b7",
            "usuario_id": "3f1a2b4c-5d6e-4f70-8a91-b2c3d4e5f607",
            "ciudad": "babahoyo",
            "tipo_riesgo": "inundacion",
            "descripcion": None,
            "lat": -1.80154,
            "lon": -79.53437,
            "estado": "pendiente",
            "foto_url": "/api/reportes/9d2f1c3b-4a5e-4f60-9b71-c2d3e4f5a6b7/foto",
            "clasificacion": None,
            "creado_en": "2026-12-08T14:40:12.005Z",
        },
    ),
    (
        "Error problem+json minimo (sin type ni instance)",
        "Error",
        {
            "title": "No encontrado",
            "status": 404,
            "detail": "No existe un reporte con ese identificador.",
            "codigo": "no_encontrado",
            "ocurrido_en": "2026-12-08T14:35:02.418Z",
        },
    ),
]

CASOS_NEGATIVOS = [
    (
        "nivel fuera de la enumeracion",
        "RiesgoRespuesta",
        {
            "nivel": "morado",
            "tipo_riesgo": None,
            "mensaje": "x",
            "zona": None,
            "punto": {"lat": 0, "lon": 0},
            "punto_seguro": None,
            "factores": {},
            "actualizado_en": "2026-12-08T14:35:02.418Z",
        },
    ),
    (
        "tipo_riesgo inventado en lugar de null",
        "RiesgoRespuesta",
        {
            "nivel": "verde",
            "tipo_riesgo": "tsunami",
            "mensaje": "x",
            "zona": None,
            "punto": {"lat": 0, "lon": 0},
            "punto_seguro": None,
            "factores": {},
            "actualizado_en": "2026-12-08T14:35:02.418Z",
        },
    ),
    (
        "clasificacion con clase 'otro' (nunca debe confirmar)",
        "Clasificacion",
        {
            "clase": "otro",
            "confianza": 0.91,
            "modelo": "yolo-alertabarrio-v1",
            "clasificado_en": "2026-12-08T14:35:02.418Z",
        },
    ),
    (
        "confianza expresada como porcentaje (87 en vez de 0.87)",
        "Clasificacion",
        {
            "clase": "hundimiento",
            "confianza": 87,
            "modelo": "yolo-alertabarrio-v1",
            "clasificado_en": "2026-12-08T14:35:02.418Z",
        },
    ),
    (
        "Error con los nombres antiguos en espanol (detalle/mensaje)",
        "Error",
        {
            "codigo": "no_encontrado",
            "mensaje": "No encontrado",
            "detalle": "No existe un reporte con ese identificador.",
            "ocurrido_en": "2026-12-08T14:35:02.418Z",
        },
    ),
    (
        "chat_id numerico en vez de cadena",
        "SuscripcionPeticion",
        {"chat_id": 123456789, "ciudad": "guayaquil", "lat": -2.17, "lon": -79.92},
    ),
    (
        "zona presente pero sin zona_id",
        "RiesgoRespuesta",
        {
            "nivel": "rojo",
            "tipo_riesgo": "inundacion",
            "mensaje": "x",
            "zona": {"nombre": "Sector sin id", "ciudad": "guayaquil"},
            "punto": {"lat": 0, "lon": 0},
            "punto_seguro": None,
            "factores": {},
            "actualizado_en": "2026-12-08T14:35:02.418Z",
        },
    ),
]

FICHEROS_REST = {
    "riesgo_respuesta.json": "RiesgoRespuesta",
    "reporte_creado.json": "Reporte",
    "reporte_pendiente.json": "Reporte",
    "capa_geojson.json": "GeoJsonFeatureCollection",
    "error_no_encontrado.json": "Error",
    "sesion_respuesta.json": "SesionRespuesta",
}


def main() -> int:
    try:
        import yaml
    except ImportError:
        print("Falta PyYAML. Instala: pip install pyyaml jsonschema")
        return 2
    try:
        from jsonschema import Draft202012Validator
    except ImportError:
        print("Falta jsonschema. Instala: pip install pyyaml jsonschema")
        return 2

    spec = yaml.safe_load(SPEC.read_text(encoding="utf-8"))
    esquemas = (spec.get("components") or {}).get("schemas") or {}

    def validador(nombre_o_esquema):
        bruto = (
            esquemas[nombre_o_esquema]
            if isinstance(nombre_o_esquema, str)
            else nombre_o_esquema
        )
        return Draft202012Validator(a_json_schema(copy.deepcopy(bruto), spec))

    print("== Ejemplos embebidos en docs/openapi.yaml ==")
    pares = recoger_pares_ejemplo(spec)
    revisar(len(pares) >= 20, f"se esperaban >=20 ejemplos embebidos, hay {len(pares)}")
    for ruta, esquema, instancia in pares:
        errores = sorted(validador(esquema).iter_errors(instancia), key=str)
        revisar(
            not errores,
            f"{ruta}: {errores[0].message if errores else ''} "
            f"(en /{'/'.join(str(p) for p in errores[0].absolute_path)})"
            if errores
            else ruta,
        )
    print(f"   {len(pares)} ejemplos validados contra su esquema")

    print("== Casos nulos exigidos por la revision ==")
    for titulo, nombre, instancia in CASOS_NULOS:
        errores = sorted(validador(nombre).iter_errors(instancia), key=str)
        ok = revisar(not errores, f"DEBIA ACEPTARSE -- {titulo}: "
                                  f"{errores[0].message if errores else ''}")
        print(f"   [{'ok' if ok else 'FALLA'}] {titulo}")

    print("== Casos negativos (el contrato debe rechazarlos) ==")
    for titulo, nombre, instancia in CASOS_NEGATIVOS:
        errores = list(validador(nombre).iter_errors(instancia))
        ok = revisar(bool(errores), f"DEBIA RECHAZARSE y fue aceptado -- {titulo}")
        print(f"   [{'ok' if ok else 'FALLA'}] rechazado: {titulo}")

    print("== Ficheros de docs/ejemplos/rest/ ==")
    for fichero, nombre in FICHEROS_REST.items():
        ruta = EJEMPLOS_REST / fichero
        if not revisar(ruta.exists(), f"falta el fichero {fichero}"):
            continue
        instancia = json.loads(ruta.read_text(encoding="utf-8"))
        errores = sorted(validador(nombre).iter_errors(instancia), key=str)
        ok = revisar(
            not errores,
            f"{fichero} no cumple {nombre}: {errores[0].message if errores else ''}",
        )
        print(f"   [{'ok' if ok else 'FALLA'}] {fichero} -> {nombre}")

    print("\n" + "-" * 62)
    if fallos:
        print(f"FALLOS ({len(fallos)}) de {comprobaciones} comprobaciones:")
        for f in fallos:
            print(f"  - {f}")
        return 1
    print(f"OK: {comprobaciones} comprobaciones, 0 fallos.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
