#!/usr/bin/env python3
"""Validacion estructural de docs/openapi.yaml y proto/ia.proto.

ATENCION — alcance de esta herramienta:

  * NO sustituye a un validador de la especificacion OpenAPI
    (`redocly lint`, `openapi-spec-validator`) ni al compilador `protoc`.
    Esos exigen instalar paquetes; este script solo usa la biblioteca
    estandar mas PyYAML, para que corra en cualquier maquina del equipo.
  * Lo que SI comprueba son los errores que de verdad rompen la integracion
    entre nuestros servicios: referencias rotas, enums descuadrados entre
    REST/gRPC/eventos, operationId repetidos, numeros de campo duplicados en
    el proto, etc.

Para la validacion formal, cuando haya red disponible:

    npx @redocly/cli lint docs/openapi.yaml
    python -m grpc_tools.protoc -I proto --python_out=/tmp proto/ia.proto

Uso, desde la raiz del repositorio:

    python tools/validar_contratos.py
"""

from __future__ import annotations

import pathlib
import re
import sys

try:
    import yaml
except ImportError:  # pragma: no cover
    print("Falta PyYAML.  Instalar con:  pip install pyyaml")
    sys.exit(1)

RAIZ = pathlib.Path(__file__).resolve().parent.parent
OPENAPI = RAIZ / "docs" / "openapi.yaml"
PROTO = RAIZ / "proto" / "ia.proto"

# Enumeraciones de docs/convenciones.md: la unica fuente de verdad.
CIUDADES = ["guayaquil", "santo-domingo", "esmeraldas", "san-vicente", "babahoyo"]
NIVELES = ["verde", "amarillo", "naranja", "rojo"]
TIPOS_RIESGO = ["inundacion", "socavon", "deslave"]
CLASES_FOTO = ["grieta", "hundimiento", "alcantarilla_tapada", "agua_estancada", "otro"]
ROLES = ["ciudadano", "autoridad"]
ESTADOS_REPORTE = ["pendiente", "confirmado", "descartado"]

METODOS_HTTP = {"get", "put", "post", "delete", "options", "head", "patch", "trace"}

fallos: list[str] = []
comprobaciones = 0


def revisar(condicion: bool, mensaje: str) -> bool:
    global comprobaciones
    comprobaciones += 1
    if not condicion:
        fallos.append(mensaje)
    return condicion


# ════════════════════════════ OpenAPI ════════════════════════════

def recoger_refs(nodo: object, ruta: str = "") -> list[tuple[str, str]]:
    """Devuelve todas las parejas (ruta_en_el_documento, valor_del_$ref)."""
    encontrados: list[tuple[str, str]] = []
    if isinstance(nodo, dict):
        for clave, valor in nodo.items():
            if clave == "$ref" and isinstance(valor, str):
                encontrados.append((ruta, valor))
            else:
                encontrados.extend(recoger_refs(valor, f"{ruta}/{clave}"))
    elif isinstance(nodo, list):
        for i, item in enumerate(nodo):
            encontrados.extend(recoger_refs(item, f"{ruta}[{i}]"))
    return encontrados


def resolver_puntero(doc: dict, ref: str) -> bool:
    """Resuelve un $ref interno estilo '#/components/schemas/Nivel'."""
    if not ref.startswith("#/"):
        return False
    nodo: object = doc
    for parte in ref[2:].split("/"):
        parte = parte.replace("~1", "/").replace("~0", "~")
        if isinstance(nodo, dict) and parte in nodo:
            nodo = nodo[parte]
        else:
            return False
    return True


def validar_openapi() -> None:
    print(f"-- {OPENAPI.relative_to(RAIZ)}")
    if not revisar(OPENAPI.is_file(), f"no existe {OPENAPI}"):
        return

    texto = OPENAPI.read_text(encoding="utf-8")
    try:
        doc = yaml.safe_load(texto)
    except yaml.YAMLError as exc:
        fallos.append(f"openapi.yaml: YAML invalido: {exc}")
        return
    print("   YAML se parsea correctamente")

    # -- Raiz --
    revisar(isinstance(doc, dict), "openapi.yaml: la raiz debe ser un mapa")
    version = str(doc.get("openapi", ""))
    revisar(version.startswith("3."), f"openapi.yaml: campo 'openapi' invalido: {version!r}")
    info = doc.get("info", {})
    revisar(bool(info.get("title")), "openapi.yaml: info.title es obligatorio")
    revisar(bool(info.get("version")), "openapi.yaml: info.version es obligatorio")
    revisar(isinstance(doc.get("paths"), dict) and doc["paths"],
            "openapi.yaml: 'paths' es obligatorio y no puede estar vacio")

    componentes = doc.get("components", {})
    esquemas = componentes.get("schemas", {})

    # -- Todas las $ref resuelven --
    refs = recoger_refs(doc)
    rotas = [(r, v) for r, v in refs if not resolver_puntero(doc, v)]
    revisar(not rotas, "openapi.yaml: $ref sin resolver: " +
            ", ".join(f"{v} (en {r})" for r, v in rotas))
    print(f"   {len(refs)} referencias $ref, todas resueltas" if not rotas
          else f"   {len(rotas)} referencias $ref ROTAS")

    # -- Operaciones --
    operation_ids: dict[str, str] = {}
    n_ops = 0
    for ruta, item in doc["paths"].items():
        revisar(ruta.startswith("/"), f"openapi.yaml: la ruta {ruta!r} debe empezar por '/'")
        if not isinstance(item, dict):
            continue

        # Cada {parametro} de la ruta debe declararse
        esperados = set(re.findall(r"\{([^}]+)\}", ruta))
        for metodo, op in item.items():
            if metodo.lower() not in METODOS_HTTP or not isinstance(op, dict):
                continue
            n_ops += 1
            donde = f"{metodo.upper()} {ruta}"

            revisar(bool(op.get("summary")), f"openapi.yaml: {donde} sin 'summary'")
            revisar(isinstance(op.get("responses"), dict) and op["responses"],
                    f"openapi.yaml: {donde} sin 'responses'")

            oid = op.get("operationId")
            if revisar(bool(oid), f"openapi.yaml: {donde} sin 'operationId'"):
                revisar(oid not in operation_ids,
                        f"openapi.yaml: operationId duplicado {oid!r}: "
                        f"{donde} y {operation_ids.get(oid)}")
                operation_ids[oid] = donde

            # Parametros de ruta declarados
            declarados = set()
            for p in list(op.get("parameters", [])) + list(item.get("parameters", [])):
                if isinstance(p, dict):
                    if "$ref" in p:
                        nombre = p["$ref"].rsplit("/", 1)[-1]
                        comp = componentes.get("parameters", {}).get(nombre, {})
                        if comp.get("in") == "path":
                            declarados.add(comp.get("name"))
                    elif p.get("in") == "path":
                        declarados.add(p.get("name"))
                        revisar(p.get("required") is True,
                                f"openapi.yaml: {donde}: el parametro de ruta "
                                f"{p.get('name')!r} debe ser required: true")
            faltan = esperados - declarados
            revisar(not faltan,
                    f"openapi.yaml: {donde}: parametros de ruta sin declarar: {sorted(faltan)}")

            # Codigos de respuesta plausibles
            for codigo in op.get("responses", {}):
                revisar(str(codigo) == "default" or re.fullmatch(r"[1-5]\d\d", str(codigo)) is not None,
                        f"openapi.yaml: {donde}: codigo de respuesta invalido {codigo!r}")

            # Las operaciones con cuerpo deben declararlo
            if metodo.lower() in {"post", "put", "patch"}:
                revisar("requestBody" in op,
                        f"openapi.yaml: {donde} deberia declarar 'requestBody'")

    print(f"   {len(doc['paths'])} rutas, {n_ops} operaciones, "
          f"{len(operation_ids)} operationId unicos")

    # -- Los enums coinciden con convenciones.md --
    esperados_enum = {
        "Ciudad": CIUDADES,
        "Nivel": NIVELES,
        "TipoRiesgo": TIPOS_RIESGO,
        "ClaseFoto": CLASES_FOTO,
        "Rol": ROLES,
        "EstadoReporte": ESTADOS_REPORTE,
    }
    for nombre, valores in esperados_enum.items():
        esquema = esquemas.get(nombre)
        if revisar(isinstance(esquema, dict), f"openapi.yaml: falta el esquema {nombre}"):
            revisar(esquema.get("enum") == valores,
                    f"openapi.yaml: {nombre}.enum no coincide con convenciones.md\n"
                    f"      esperado: {valores}\n"
                    f"      obtenido: {esquema.get('enum')}")
    print(f"   {len(esperados_enum)} enumeraciones cuadran con convenciones.md")

    # -- ClaseFoto es la enumeracion completa del dominio (incluye 'otro') y
    #    se declara solo como documentacion compartida; Clasificacion.clase
    #    debe ser exactamente esa lista SIN 'otro', porque 'otro' nunca
    #    confirma un reporte (docs/api.md 3.1).
    documentales = {"ClaseFoto"}
    clase_confirmable = (esquemas.get("Clasificacion", {})
                         .get("properties", {}).get("clase", {}))
    revisar("$ref" not in clase_confirmable,
            "openapi.yaml: Clasificacion.clase no debe referenciar ClaseFoto: "
            "ClaseFoto incluye 'otro', que nunca confirma un reporte")
    revisar(clase_confirmable.get("enum") == [c for c in CLASES_FOTO if c != "otro"],
            "openapi.yaml: Clasificacion.clase.enum debe ser ClaseFoto sin 'otro'\n"
            f"      esperado: {[c for c in CLASES_FOTO if c != 'otro']}\n"
            f"      obtenido: {clase_confirmable.get('enum')}")

    # -- Esquemas declarados y no usados --
    usados = {v.rsplit("/", 1)[-1] for _, v in refs if "/schemas/" in v}
    huerfanos = sorted(set(esquemas) - usados - documentales)
    revisar(not huerfanos, f"openapi.yaml: esquemas declarados y nunca usados: {huerfanos}")

    # -- Alcance declarado en cada operacion (contrato minimo vs opcional) --
    sin_alcance = []
    for ruta, operaciones in doc["paths"].items():
        for metodo, op in operaciones.items():
            if metodo not in ("get", "post", "put", "patch", "delete"):
                continue
            if op.get("x-alcance") not in ("minimo", "opcional"):
                sin_alcance.append(f"{metodo.upper()} {ruta}")
            revisar(isinstance(op.get("x-ruta-interna"), str),
                    f"openapi.yaml: {metodo.upper()} {ruta} debe declarar "
                    "x-ruta-interna con su destino exacto en el Gateway")
    revisar(not sin_alcance,
            "openapi.yaml: operaciones sin x-alcance (minimo|opcional): "
            f"{sin_alcance}")
    print("   todas las operaciones declaran x-alcance y x-ruta-interna")

    # Contrastar el contrato público con los destinos internos de los issues.
    # Mantiene los cuatro prefijos de BACK-001 sin cambiar los controladores.
    for ruta, operaciones in doc["paths"].items():
        if ruta.startswith("/usuarios/"):
            interna, destino = ruta.removeprefix("/usuarios"), "usuarios-net:5002"
        elif ruta.startswith("/riesgo/capas/"):
            interna, destino = ruta.removeprefix("/riesgo"), "riesgo-net:5001"
        elif ruta == "/riesgo" or ruta.startswith("/riesgo/"):
            interna, destino = ruta, "riesgo-net:5001"
        elif ruta == "/reportes" or ruta.startswith("/reportes/"):
            interna, destino = ruta, "reportes-spring:8081"
        elif ruta.startswith("/alertas/"):
            interna, destino = ruta.removeprefix("/alertas"), "alertas-node:3000"
        elif ruta == "/monitoreo/pronosticos/{ciudad}":
            interna, destino = ruta.removeprefix("/monitoreo"), "monitoreo-python:8001"
        else:
            revisar(False, f"prefijo publico fuera de BACK-001: {ruta}")
            continue
        for metodo, op in operaciones.items():
            if metodo not in METODOS_HTTP:
                continue
            esperado = f"{metodo.upper()} {interna} -> {destino}"
            revisar(" ".join(op.get("x-ruta-interna", "").split()) == esperado,
                    f"{metodo.upper()} {ruta}: destino interno esperado {esperado}")

    # -- El unico servidor es el Gateway: los puertos internos no sirven
    #    estas rutas, porque las internas no llevan el prefijo /api --
    servidores = doc.get("servers", [])
    revisar(len(servidores) == 1,
            "openapi.yaml: debe declarar un solo server (el Gateway); "
            f"hay {len(servidores)}. Las rutas internas no llevan /api.")
    if servidores:
        revisar(servidores[0].get("url", "").endswith(":8080/api"),
                "openapi.yaml: el server debe ser la base del Gateway "
                f"(.../:8080/api); es {servidores[0].get('url')!r}")

    # -- El esquema de error usa los nombres estandar del RFC 9457 --
    error = esquemas.get("Error", {})
    propiedades_error = error.get("properties", {})
    for estandar in ("type", "title", "status", "detail", "instance"):
        revisar(estandar in propiedades_error,
                f"openapi.yaml: Error debe tener el miembro estandar "
                f"'{estandar}' del RFC 9457")
    for extension in ("codigo", "ocurrido_en", "errores"):
        revisar(extension in propiedades_error,
                f"openapi.yaml: Error debe conservar la extension '{extension}'")
    for antiguo in ("mensaje", "detalle", "titulo", "estado"):
        revisar(antiguo not in propiedades_error,
                f"openapi.yaml: Error no debe usar el nombre antiguo "
                f"'{antiguo}'; usa los miembros del RFC 9457")
    revisar(error.get("required") == ["title", "status", "detail",
                                      "codigo", "ocurrido_en"],
            "openapi.yaml: Error.required debe ser "
            "[title, status, detail, codigo, ocurrido_en]; "
            f"es {error.get('required')}")

    # -- Nullable valido en OAS 3.0.3: 'nullable' solo surte efecto como
    #    hermano de 'type'. Un allOf con nullable/default hermano se ignora
    #    en silencio, y el esquema deja de aceptar null sin que falle nada. --
    def buscar_allof_con_hermanos(nodo, camino=""):
        malos = []
        if isinstance(nodo, dict):
            if "allOf" in nodo:
                hermanos = set(nodo) & {"nullable", "default", "enum", "type"}
                if hermanos:
                    malos.append(f"{camino} [allOf + {sorted(hermanos)}]")
            if "$ref" in nodo and nodo.get("nullable") is True:
                malos.append(f"{camino} [$ref + nullable, se ignora en 3.0.3]")
            for clave, valor in nodo.items():
                malos += buscar_allof_con_hermanos(valor, f"{camino}/{clave}")
        elif isinstance(nodo, list):
            for i, valor in enumerate(nodo):
                malos += buscar_allof_con_hermanos(valor, f"{camino}/{i}")
        return malos

    malos = buscar_allof_con_hermanos(componentes, "/components")
    revisar(not malos,
            "openapi.yaml: en OAS 3.0.3 'nullable'/'default' junto a allOf o "
            "$ref no tienen efecto. Corrige:\n      " + "\n      ".join(malos))
    print("   sin allOf/$ref con nullable o default hermano (OAS 3.0.3)")

    # -- Seguridad --
    seguridad = componentes.get("securitySchemes", {})
    revisar("bearerAuth" in seguridad,
            "openapi.yaml: falta components.securitySchemes.bearerAuth")
    if "bearerAuth" in seguridad:
        revisar(seguridad["bearerAuth"].get("scheme") == "bearer",
                "openapi.yaml: bearerAuth.scheme debe ser 'bearer'")
        revisar(seguridad["bearerAuth"].get("bearerFormat") == "JWT",
                "openapi.yaml: bearerAuth.bearerFormat debe ser 'JWT'")
    revisar(isinstance(doc.get("security"), list),
            "openapi.yaml: falta el bloque 'security' en la raiz")

    # -- Las rutas publicas deben desactivar la seguridad con 'security: []' --
    publicas = [
        ("/riesgo", "get"),
        ("/riesgo/capas/{ciudad}/{tipo}", "get"),
        ("/reportes", "get"),
        ("/usuarios/auth/login", "post"),
        ("/usuarios/auth/registro", "post"),
    ]
    for ruta, metodo in publicas:
        op = doc["paths"].get(ruta, {}).get(metodo, {})
        revisar(op.get("security") == [],
                f"openapi.yaml: {metodo.upper()} {ruta} es publico y debe llevar 'security: []'")

    # -- Las rutas protegidas NO deben llevarlo --
    protegidas = [
        ("/reportes", "post"),
        ("/reportes/{reporte_id}/estado", "patch"),
        ("/alertas/suscripciones", "post"),
        ("/usuarios/auth/yo", "get"),
    ]
    for ruta, metodo in protegidas:
        op = doc["paths"].get(ruta, {}).get(metodo, {})
        revisar("security" not in op,
                f"openapi.yaml: {metodo.upper()} {ruta} requiere token: "
                "no debe sobrescribir 'security'")
        revisar("401" in op.get("responses", {}),
                f"openapi.yaml: {metodo.upper()} {ruta} requiere token y debe documentar el 401")

    # -- Los errores usan problem+json --
    for nombre, resp in componentes.get("responses", {}).items():
        contenido = resp.get("content", {})
        revisar("application/problem+json" in contenido,
                f"openapi.yaml: la respuesta de error {nombre} debe usar application/problem+json")
    print(f"   {len(componentes.get('responses', {}))} respuestas de error en problem+json")


# ════════════════════════════ Proto ════════════════════════════

def validar_proto() -> None:
    print(f"\n-- {PROTO.relative_to(RAIZ)}")
    if not revisar(PROTO.is_file(), f"no existe {PROTO}"):
        return

    texto = PROTO.read_text(encoding="utf-8")
    # Quitar comentarios y cadenas para analizar solo la estructura.
    sin_bloque = re.sub(r"/\*.*?\*/", "", texto, flags=re.S)
    limpio = re.sub(r"//[^\n]*", "", sin_bloque)

    revisar('syntax = "proto3";' in limpio, "ia.proto: falta 'syntax = \"proto3\";'")
    revisar(limpio.count("package ia.v1;") == 1,
            "ia.proto: debe declarar exactamente una vez 'package ia.v1;'")
    revisar('option java_package = "ec.alertabarrio.ia.v1";' in limpio,
            "ia.proto: falta option java_package = \"ec.alertabarrio.ia.v1\"")
    revisar("option java_multiple_files = true;" in limpio,
            "ia.proto: falta option java_multiple_files = true")

    # Llaves balanceadas y punto y coma en las declaraciones
    revisar(limpio.count("{") == limpio.count("}"),
            f"ia.proto: llaves desbalanceadas ({limpio.count('{')} '{{' vs {limpio.count('}')} '}}')")

    # Los import declarados deben usarse
    for imp in re.findall(r'import\s+"([^"]+)"\s*;', limpio):
        tipo = imp.rsplit("/", 1)[-1].replace(".proto", "")
        nombre = {"timestamp": "google.protobuf.Timestamp"}.get(tipo)
        if nombre:
            revisar(nombre in limpio, f"ia.proto: import {imp!r} declarado pero {nombre} no se usa")

    # -- Mensajes: numeros de campo unicos y validos --
    mensajes = re.findall(r"\bmessage\s+(\w+)\s*\{", limpio)
    revisar(len(mensajes) == len(set(mensajes)),
            f"ia.proto: hay mensajes con el nombre repetido: {mensajes}")

    bloques = re.findall(r"\b(message|enum)\s+(\w+)\s*\{((?:[^{}]|\{[^{}]*\})*)\}", limpio)
    n_campos = 0
    for clase, nombre, cuerpo in bloques:
        revisar(nombre[0].isupper(),
                f"ia.proto: {clase} {nombre} deberia ir en PascalCase")
        if clase == "message":
            campos = re.findall(
                r"(?:optional\s+|repeated\s+)?[\w.]+\s+(\w+)\s*=\s*(\d+)\s*;", cuerpo)
            numeros = [int(n) for _, n in campos]
            n_campos += len(campos)
            revisar(len(numeros) == len(set(numeros)),
                    f"ia.proto: message {nombre} tiene numeros de campo duplicados: {numeros}")
            for nombre_campo, numero in campos:
                num = int(numero)
                revisar(1 <= num <= 536870911 and not (19000 <= num <= 19999),
                        f"ia.proto: {nombre}.{nombre_campo} = {num} esta fuera del rango valido "
                        "(1..536870911, reservado 19000..19999)")
                revisar(nombre_campo == nombre_campo.lower(),
                        f"ia.proto: el campo {nombre}.{nombre_campo} deberia ir en snake_case")
        else:
            valores = re.findall(r"(\w+)\s*=\s*(\d+)\s*;", cuerpo)
            numeros = [int(n) for _, n in valores]
            revisar(0 in numeros,
                    f"ia.proto: enum {nombre} necesita un valor = 0 (lo exige proto3)")
            revisar(len(numeros) == len(set(numeros)),
                    f"ia.proto: enum {nombre} tiene valores duplicados: {numeros}")
            for nombre_valor, _ in valores:
                revisar(nombre_valor == nombre_valor.upper(),
                        f"ia.proto: el valor {nombre}.{nombre_valor} deberia ir en MAYUSCULAS")

    print(f"   proto3 declarado, paquete ia.v1, llaves balanceadas")
    print(f"   {len(mensajes)} mensajes y {n_campos} campos con numeracion valida")

    # -- Servicio y rpc --
    servicios = re.findall(r"\bservice\s+(\w+)\s*\{((?:[^{}]|\{[^{}]*\})*)\}", limpio)
    revisar(len(servicios) == 1, f"ia.proto: se espera exactamente 1 service, hay {len(servicios)}")
    tipos_definidos = set(mensajes) | {"google.protobuf.Timestamp"}
    for nombre_servicio, cuerpo in servicios:
        revisar(nombre_servicio == "ClasificadorFotos",
                f"ia.proto: el service deberia llamarse ClasificadorFotos, no {nombre_servicio}")
        rpcs = re.findall(r"rpc\s+(\w+)\s*\(\s*([\w.]+)\s*\)\s*returns\s*\(\s*([\w.]+)\s*\)", cuerpo)
        revisar(len(rpcs) >= 1, "ia.proto: el service no declara ningun rpc")
        nombres_rpc = [r[0] for r in rpcs]
        revisar("Clasificar" in nombres_rpc,
                "ia.proto: falta el rpc Clasificar, que es el que usa reportes-spring")
        revisar(len(nombres_rpc) == len(set(nombres_rpc)),
                f"ia.proto: hay rpc con nombre repetido: {nombres_rpc}")
        for nombre_rpc, entrada, salida in rpcs:
            revisar(entrada in tipos_definidos,
                    f"ia.proto: rpc {nombre_rpc} recibe {entrada}, que no esta definido")
            revisar(salida in tipos_definidos,
                    f"ia.proto: rpc {nombre_rpc} devuelve {salida}, que no esta definido")
        print(f"   service {nombre_servicio} con {len(rpcs)} rpc: {', '.join(nombres_rpc)}")

    # -- Tipos de campo conocidos --
    escalares = {"double", "float", "int32", "int64", "uint32", "uint64", "sint32",
                 "sint64", "fixed32", "fixed64", "sfixed32", "sfixed64", "bool",
                 "string", "bytes"}
    for clase, nombre, cuerpo in bloques:
        if clase != "message":
            continue
        for tipo in re.findall(r"(?:optional\s+|repeated\s+)?([\w.]+)\s+\w+\s*=\s*\d+\s*;", cuerpo):
            revisar(tipo in escalares or tipo in tipos_definidos or
                    tipo in {e[1] for e in bloques if e[0] == "enum"},
                    f"ia.proto: el campo de {nombre} usa el tipo desconocido {tipo!r}")

    # -- El enum Clase debe cuadrar con clase_foto de convenciones.md --
    bloque_clase = re.search(r"\benum\s+Clase\s*\{((?:[^{}])*)\}", limpio)
    if revisar(bloque_clase is not None, "ia.proto: falta el enum Clase"):
        assert bloque_clase
        valores = re.findall(r"(\w+)\s*=\s*\d+\s*;", bloque_clase.group(1))
        obtenidos = [v[len("CLASE_"):].lower() for v in valores if v.startswith("CLASE_")]
        revisar("no_especificada" in obtenidos,
                "ia.proto: enum Clase necesita CLASE_NO_ESPECIFICADA = 0")
        reales = [v for v in obtenidos if v != "no_especificada"]
        revisar(sorted(reales) == sorted(CLASES_FOTO),
                "ia.proto: el enum Clase no cuadra con clase_foto de convenciones.md\n"
                f"      esperado: {sorted(CLASES_FOTO)}\n"
                f"      obtenido: {sorted(reales)}")
    print("   enum Clase cuadra con clase_foto de convenciones.md")


def main() -> int:
    print("Validacion estructural de contratos (ARC-002)\n")
    validar_openapi()
    validar_proto()

    print(f"\n{comprobaciones} comprobaciones ejecutadas.")
    if fallos:
        print(f"\n{len(fallos)} fallo(s):")
        for f in fallos:
            print(f"  - {f}")
        return 1
    print("Los contratos son estructuralmente coherentes.")
    print("\nNOTA: esto NO sustituye a 'redocly lint' ni a 'protoc'. Ver la "
          "cabecera de este archivo.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
