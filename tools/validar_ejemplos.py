#!/usr/bin/env python3
"""Valida los ejemplos JSON de docs/ejemplos/ contra el contrato de ARC-002.

Comprueba, sin dependencias externas (solo biblioteca estandar):

  * que cada archivo sea JSON valido;
  * que los eventos lleven el sobre comun completo (docs/eventos.md);
  * que las enumeraciones cerradas de docs/convenciones.md se respeten;
  * que las fechas sean ISO-8601 UTC con sufijo Z y milisegundos;
  * que los identificadores sean UUID v4 en minusculas;
  * que las coordenadas caigan en la cobertura del proyecto;
  * las reglas cruzadas: marea nula sin costa, confianza 0..1,
    riesgo_alto solo naranja o rojo, etc.

Uso, desde la raiz del repositorio:

    python tools/validar_ejemplos.py

Devuelve 0 si todo esta bien y 1 si hay algun fallo, para poder usarlo en CI.
"""

from __future__ import annotations

import json
import pathlib
import re
import sys

RAIZ = pathlib.Path(__file__).resolve().parent.parent
DIR_EVENTOS = RAIZ / "docs" / "ejemplos" / "eventos"
DIR_REST = RAIZ / "docs" / "ejemplos" / "rest"

# ───────── Enumeraciones cerradas (docs/convenciones.md) ─────────
CIUDADES = {"guayaquil", "santo-domingo", "esmeraldas", "san-vicente", "babahoyo"}
CIUDADES_SIN_COSTA = {"santo-domingo", "babahoyo"}
NIVELES = ["verde", "amarillo", "naranja", "rojo"]
TIPOS_RIESGO = {"inundacion", "socavon", "deslave"}
CLASES_FOTO = {"grieta", "hundimiento", "alcantarilla_tapada", "agua_estancada", "otro"}

# Valor por defecto de IA_CONFIANZA_MINIMA en .env.example.
UMBRAL_IA_POR_DEFECTO = 0.55
TIPOS_PUNTO_SEGURO = {"albergue", "loma", "escuela", "cancha", "otro"}
TIPOS_EVENTO = {"lluvia_extrema", "reporte_confirmado", "riesgo_alto"}
ORIGENES = {"monitoreo-python", "reportes-spring", "riesgo-net"}

RE_UUID4 = re.compile(r"^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$")
RE_FECHA = re.compile(r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$")

# Cobertura geografica del proyecto (Ecuador continental)
LAT_MIN, LAT_MAX = -5.2, 1.5
LON_MIN, LON_MAX = -81.2, -75.0

fallos: list[str] = []
comprobaciones = 0


def fallo(archivo: str, mensaje: str) -> None:
    fallos.append(f"{archivo}: {mensaje}")


def revisar(archivo: str, condicion: bool, mensaje: str) -> bool:
    """Registra una comprobacion y acumula el fallo si no se cumple."""
    global comprobaciones
    comprobaciones += 1
    if not condicion:
        fallo(archivo, mensaje)
    return condicion


def es_uuid4(valor: object) -> bool:
    return isinstance(valor, str) and bool(RE_UUID4.match(valor))


def es_fecha_utc(valor: object) -> bool:
    return isinstance(valor, str) and bool(RE_FECHA.match(valor))


def revisar_coordenada(archivo: str, ruta: str, lat: object, lon: object) -> None:
    revisar(archivo, isinstance(lat, (int, float)), f"{ruta}.lat debe ser numero")
    revisar(archivo, isinstance(lon, (int, float)), f"{ruta}.lon debe ser numero")
    if isinstance(lat, (int, float)):
        revisar(archivo, LAT_MIN <= lat <= LAT_MAX,
                f"{ruta}.lat {lat} fuera de la cobertura [{LAT_MIN}, {LAT_MAX}]")
    if isinstance(lon, (int, float)):
        revisar(archivo, LON_MIN <= lon <= LON_MAX,
                f"{ruta}.lon {lon} fuera de la cobertura [{LON_MIN}, {LON_MAX}]")


def revisar_factores(archivo: str, factores: object) -> None:
    if not revisar(archivo, isinstance(factores, dict), "factores debe ser objeto"):
        return
    assert isinstance(factores, dict)
    permitidos = {"lluvia_mm_24h", "marea_m", "velocidad_mm_ano", "reportes_confirmados_24h"}
    desconocidos = set(factores) - permitidos
    revisar(archivo, not desconocidos, f"factores tiene claves desconocidas: {sorted(desconocidos)}")
    reportes = factores.get("reportes_confirmados_24h")
    revisar(archivo, isinstance(reportes, int) and reportes >= 0,
            "factores.reportes_confirmados_24h debe ser entero >= 0")


def revisar_punto_seguro(archivo: str, punto: object) -> None:
    if punto is None:
        return
    if not revisar(archivo, isinstance(punto, dict), "punto_seguro debe ser objeto o null"):
        return
    assert isinstance(punto, dict)
    for campo in ("punto_seguro_id", "nombre", "tipo", "lat", "lon", "distancia_m"):
        revisar(archivo, campo in punto, f"punto_seguro.{campo} es obligatorio")
    revisar(archivo, es_uuid4(punto.get("punto_seguro_id")),
            "punto_seguro.punto_seguro_id debe ser UUID v4")
    revisar(archivo, punto.get("tipo") in TIPOS_PUNTO_SEGURO,
            f"punto_seguro.tipo invalido: {punto.get('tipo')!r}")
    revisar_coordenada(archivo, "punto_seguro", punto.get("lat"), punto.get("lon"))
    distancia = punto.get("distancia_m")
    revisar(archivo, isinstance(distancia, int) and distancia >= 0,
            "punto_seguro.distancia_m debe ser entero >= 0 (metros)")


def revisar_clasificacion(archivo: str, clasificacion: object) -> None:
    if clasificacion is None:
        return
    if not revisar(archivo, isinstance(clasificacion, dict),
                   "clasificacion debe ser objeto o null"):
        return
    assert isinstance(clasificacion, dict)
    revisar(archivo, clasificacion.get("clase") in CLASES_FOTO,
            f"clasificacion.clase invalida: {clasificacion.get('clase')!r}")
    # Regla de docs/api.md 3.1: 'otro' NUNCA confirma un reporte, asi que no
    # puede aparecer en una clasificacion que acompane a un peligro confirmado.
    revisar(archivo, clasificacion.get("clase") != "otro",
            "clasificacion.clase 'otro' no puede confirmar un reporte: "
            "si la IA devuelve 'otro', el reporte queda pendiente y no hay evento")
    confianza = clasificacion.get("confianza")
    revisar(archivo, isinstance(confianza, (int, float)) and 0.0 <= confianza <= 1.0,
            f"clasificacion.confianza debe ser fraccion 0..1, no porcentaje: {confianza!r}")
    revisar(archivo, isinstance(clasificacion.get("modelo"), str) and clasificacion["modelo"],
            "clasificacion.modelo es obligatorio")
    revisar(archivo, es_fecha_utc(clasificacion.get("clasificado_en")),
            "clasificacion.clasificado_en debe ser ISO-8601 UTC con Z y milisegundos")


# ───────── Validadores por tipo de evento ─────────

def validar_lluvia_extrema(archivo: str, datos: dict) -> None:
    for campo in ("ciudad", "medido_en", "lluvia_mm_1h", "lluvia_mm_24h",
                  "umbral_superado", "umbrales", "fuente"):
        revisar(archivo, campo in datos, f"datos.{campo} es obligatorio")
    revisar(archivo, "marea_m" in datos, "datos.marea_m es obligatorio (puede ser null)")

    ciudad = datos.get("ciudad")
    revisar(archivo, ciudad in CIUDADES, f"datos.ciudad invalida: {ciudad!r}")
    revisar(archivo, es_fecha_utc(datos.get("medido_en")),
            "datos.medido_en debe ser ISO-8601 UTC con Z y milisegundos")

    for campo in ("lluvia_mm_1h", "lluvia_mm_24h"):
        valor = datos.get(campo)
        revisar(archivo, isinstance(valor, (int, float)) and valor >= 0,
                f"datos.{campo} debe ser numero >= 0 (mm)")

    marea = datos.get("marea_m")
    if ciudad in CIUDADES_SIN_COSTA:
        revisar(archivo, marea is None,
                f"datos.marea_m debe ser null en {ciudad} (ciudad sin costa)")
        revisar(archivo, datos.get("marea_alta_en") is None,
                f"datos.marea_alta_en debe ser null en {ciudad} (ciudad sin costa)")
        revisar(archivo, datos.get("umbral_superado") != "marea",
                f"umbral_superado no puede ser 'marea' en {ciudad}")
    else:
        revisar(archivo, isinstance(marea, (int, float)),
                f"datos.marea_m debe ser numero en {ciudad} (ciudad con costa)")

    revisar(archivo, datos.get("umbral_superado") in {"lluvia_1h", "lluvia_24h", "marea", "combinado"},
            f"datos.umbral_superado invalido: {datos.get('umbral_superado')!r}")
    revisar(archivo, datos.get("fuente") in {"open-meteo", "inocar", "combinado"},
            f"datos.fuente invalida: {datos.get('fuente')!r}")

    umbrales = datos.get("umbrales")
    if revisar(archivo, isinstance(umbrales, dict), "datos.umbrales debe ser objeto"):
        assert isinstance(umbrales, dict)
        for campo in ("lluvia_mm_1h", "lluvia_mm_24h", "marea_m"):
            revisar(archivo, campo in umbrales, f"datos.umbrales.{campo} es obligatorio")

    centroide = datos.get("centroide")
    if isinstance(centroide, dict):
        revisar_coordenada(archivo, "datos.centroide", centroide.get("lat"), centroide.get("lon"))


def validar_reporte_confirmado(archivo: str, datos: dict) -> None:
    for campo in ("reporte_id", "ciudad", "tipo_riesgo", "lat", "lon",
                  "confirmado_por", "creado_en"):
        revisar(archivo, campo in datos, f"datos.{campo} es obligatorio")
    revisar(archivo, "clasificacion" in datos,
            "datos.clasificacion es obligatorio (puede ser null)")

    revisar(archivo, es_uuid4(datos.get("reporte_id")), "datos.reporte_id debe ser UUID v4")
    usuario = datos.get("usuario_id")
    revisar(archivo, usuario is None or es_uuid4(usuario),
            "datos.usuario_id debe ser UUID v4 o null")
    revisar(archivo, datos.get("ciudad") in CIUDADES,
            f"datos.ciudad invalida: {datos.get('ciudad')!r}")
    revisar(archivo, datos.get("tipo_riesgo") in TIPOS_RIESGO,
            f"datos.tipo_riesgo invalido: {datos.get('tipo_riesgo')!r}")
    revisar_coordenada(archivo, "datos", datos.get("lat"), datos.get("lon"))
    revisar(archivo, datos.get("confirmado_por") in {"ia", "autoridad"},
            f"datos.confirmado_por invalido: {datos.get('confirmado_por')!r}")
    revisar(archivo, es_fecha_utc(datos.get("creado_en")),
            "datos.creado_en debe ser ISO-8601 UTC con Z y milisegundos")
    revisar_clasificacion(archivo, datos.get("clasificacion"))

    # Reglas cruzadas de docs/eventos.md 4 y docs/api.md 3.1.
    clasificacion = datos.get("clasificacion")
    if clasificacion is None:
        # Sin clasificacion solo lo puede confirmar una autoridad.
        revisar(archivo, datos.get("confirmado_por") == "autoridad",
                "clasificacion null solo es valido con confirmado_por = 'autoridad'")
    elif datos.get("confirmado_por") == "ia":
        # Confirmacion automatica: la confianza debe superar el umbral por
        # defecto y la clase tiene que ser concreta (revisar_clasificacion ya
        # descarta 'otro').
        confianza = clasificacion.get("confianza") if isinstance(clasificacion, dict) else None
        revisar(archivo,
                isinstance(confianza, (int, float)) and confianza >= UMBRAL_IA_POR_DEFECTO,
                f"confirmado_por 'ia' exige confianza >= {UMBRAL_IA_POR_DEFECTO} "
                f"(IA_CONFIANZA_MINIMA); llego {confianza!r}")

    if datos.get("confirmado_por") == "ia":
        revisar(archivo, isinstance(clasificacion, dict),
                "confirmado_por 'ia' exige un objeto clasificacion, no null: "
                "si la IA no confirma, no se publica el evento")

    descripcion = datos.get("descripcion")
    revisar(archivo, descripcion is None or (isinstance(descripcion, str) and len(descripcion) <= 500),
            "datos.descripcion debe ser null o texto de maximo 500 caracteres")


def validar_riesgo_alto(archivo: str, datos: dict) -> None:
    for campo in ("zona_id", "zona_nombre", "ciudad", "nivel", "nivel_anterior",
                  "tipo_riesgo", "mensaje", "centroide", "factores",
                  "disparado_por", "expira_en"):
        revisar(archivo, campo in datos, f"datos.{campo} es obligatorio")
    revisar(archivo, "punto_seguro" in datos,
            "datos.punto_seguro es obligatorio (puede ser null)")

    revisar(archivo, es_uuid4(datos.get("zona_id")), "datos.zona_id debe ser UUID v4")
    revisar(archivo, datos.get("ciudad") in CIUDADES,
            f"datos.ciudad invalida: {datos.get('ciudad')!r}")
    revisar(archivo, datos.get("tipo_riesgo") in TIPOS_RIESGO,
            f"datos.tipo_riesgo invalido: {datos.get('tipo_riesgo')!r}")

    nivel = datos.get("nivel")
    revisar(archivo, nivel in {"naranja", "rojo"},
            f"datos.nivel en riesgo_alto solo puede ser naranja o rojo: {nivel!r}")
    anterior = datos.get("nivel_anterior")
    revisar(archivo, anterior in NIVELES, f"datos.nivel_anterior invalido: {anterior!r}")

    # Regla de docs/eventos.md: el evento solo se publica cuando el nivel SUBE.
    if nivel in NIVELES and anterior in NIVELES:
        revisar(archivo, NIVELES.index(nivel) > NIVELES.index(anterior),
                f"riesgo_alto exige escalamiento: {anterior} -> {nivel} no sube")

    revisar(archivo, isinstance(datos.get("mensaje"), str) and datos["mensaje"].strip() != "",
            "datos.mensaje no puede estar vacio")

    centroide = datos.get("centroide")
    if revisar(archivo, isinstance(centroide, dict), "datos.centroide debe ser objeto"):
        assert isinstance(centroide, dict)
        revisar_coordenada(archivo, "datos.centroide", centroide.get("lat"), centroide.get("lon"))

    revisar_punto_seguro(archivo, datos.get("punto_seguro"))
    revisar_factores(archivo, datos.get("factores"))

    # Coherencia de la marea tambien dentro de factores.
    factores = datos.get("factores")
    if isinstance(factores, dict) and datos.get("ciudad") in CIUDADES_SIN_COSTA:
        revisar(archivo, factores.get("marea_m") is None,
                f"factores.marea_m debe ser null en {datos.get('ciudad')} (ciudad sin costa)")

    revisar(archivo, datos.get("disparado_por") in
            {"lluvia_extrema", "reporte_confirmado", "recalculo_programado"},
            f"datos.disparado_por invalido: {datos.get('disparado_por')!r}")
    revisar(archivo, es_fecha_utc(datos.get("expira_en")),
            "datos.expira_en debe ser ISO-8601 UTC con Z y milisegundos")


VALIDADORES = {
    "lluvia_extrema": validar_lluvia_extrema,
    "reporte_confirmado": validar_reporte_confirmado,
    "riesgo_alto": validar_riesgo_alto,
}


def validar_evento(ruta: pathlib.Path) -> None:
    archivo = ruta.name
    try:
        evento = json.loads(ruta.read_text(encoding="utf-8"))
    except json.JSONDecodeError as exc:
        fallo(archivo, f"JSON invalido: {exc}")
        return

    if not revisar(archivo, isinstance(evento, dict), "el evento debe ser un objeto JSON"):
        return

    # ── Sobre comun (docs/eventos.md, seccion 2) ──
    for campo in ("evento_id", "tipo", "version", "ocurrido_en", "origen", "datos"):
        revisar(archivo, campo in evento, f"falta el campo obligatorio del sobre: {campo}")

    revisar(archivo, es_uuid4(evento.get("evento_id")), "evento_id debe ser UUID v4 en minusculas")
    tipo = evento.get("tipo")
    revisar(archivo, tipo in TIPOS_EVENTO, f"tipo de evento desconocido: {tipo!r}")
    revisar(archivo, evento.get("version") == 1, f"version debe ser 1 hoy: {evento.get('version')!r}")
    revisar(archivo, es_fecha_utc(evento.get("ocurrido_en")),
            "ocurrido_en debe ser ISO-8601 UTC con Z y milisegundos")
    revisar(archivo, evento.get("origen") in ORIGENES, f"origen invalido: {evento.get('origen')!r}")

    correlacion = evento.get("correlacion_id")
    revisar(archivo, correlacion is None or es_uuid4(correlacion),
            "correlacion_id debe ser UUID v4 o ausente")

    desconocidos = set(evento) - {"evento_id", "tipo", "version", "ocurrido_en",
                                  "origen", "correlacion_id", "datos"}
    revisar(archivo, not desconocidos,
            f"el sobre tiene claves no previstas (deberian ir en datos): {sorted(desconocidos)}")

    datos = evento.get("datos")
    if not revisar(archivo, isinstance(datos, dict), "datos debe ser un objeto, nunca null"):
        return

    # ── El nombre del productor debe cuadrar con el tipo de evento ──
    esperado = {
        "lluvia_extrema": "monitoreo-python",
        "reporte_confirmado": "reportes-spring",
        "riesgo_alto": "riesgo-net",
    }.get(tipo)
    if esperado:
        revisar(archivo, evento.get("origen") == esperado,
                f"{tipo} lo publica {esperado}, no {evento.get('origen')!r}")

    assert isinstance(datos, dict)
    validador = VALIDADORES.get(tipo)
    if validador:
        validador(archivo, datos)

    # ── expira_en posterior a ocurrido_en ──
    if tipo == "riesgo_alto":
        ocurrido, expira = evento.get("ocurrido_en"), datos.get("expira_en")
        if es_fecha_utc(ocurrido) and es_fecha_utc(expira):
            revisar(archivo, expira > ocurrido, "expira_en debe ser posterior a ocurrido_en")


def validar_rest(ruta: pathlib.Path) -> None:
    """Comprobaciones minimas de los ejemplos REST."""
    archivo = ruta.name
    try:
        cuerpo = json.loads(ruta.read_text(encoding="utf-8"))
    except json.JSONDecodeError as exc:
        fallo(archivo, f"JSON invalido: {exc}")
        return

    if archivo == "riesgo_respuesta.json":
        revisar(archivo, cuerpo.get("nivel") in NIVELES, "nivel invalido")
        revisar(archivo, es_fecha_utc(cuerpo.get("actualizado_en")), "actualizado_en invalido")
        punto = cuerpo.get("punto", {})
        revisar_coordenada(archivo, "punto", punto.get("lat"), punto.get("lon"))
        revisar_punto_seguro(archivo, cuerpo.get("punto_seguro"))
        revisar_factores(archivo, cuerpo.get("factores"))
        if cuerpo.get("nivel") == "verde":
            revisar(archivo, cuerpo.get("tipo_riesgo") is None,
                    "con nivel verde, tipo_riesgo debe ser null")

    elif archivo == "reporte_creado.json":
        revisar(archivo, es_uuid4(cuerpo.get("reporte_id")), "reporte_id debe ser UUID v4")
        revisar(archivo, cuerpo.get("ciudad") in CIUDADES, "ciudad invalida")
        revisar(archivo, cuerpo.get("tipo_riesgo") in TIPOS_RIESGO, "tipo_riesgo invalido")
        revisar(archivo, cuerpo.get("estado") in {"pendiente", "confirmado", "descartado"},
                "estado invalido")
        revisar_coordenada(archivo, "", cuerpo.get("lat"), cuerpo.get("lon"))
        revisar_clasificacion(archivo, cuerpo.get("clasificacion"))
        if cuerpo.get("estado") == "pendiente":
            revisar(archivo, cuerpo.get("clasificacion") is None,
                    "un reporte pendiente debe tener clasificacion null")

    elif archivo == "capa_geojson.json":
        revisar(archivo, cuerpo.get("type") == "FeatureCollection", "type debe ser FeatureCollection")
        rasgos = cuerpo.get("features")
        if revisar(archivo, isinstance(rasgos, list) and rasgos, "features debe ser una lista no vacia"):
            for i, rasgo in enumerate(rasgos):
                revisar(archivo, rasgo.get("type") == "Feature", f"features[{i}].type debe ser Feature")
                geometria = rasgo.get("geometry", {})
                props = rasgo.get("properties", {})
                revisar(archivo, props.get("ciudad") in CIUDADES, f"features[{i}].properties.ciudad invalida")
                revisar(archivo, props.get("nivel") in NIVELES, f"features[{i}].properties.nivel invalido")
                revisar(archivo, props.get("tipo_riesgo") in TIPOS_RIESGO,
                        f"features[{i}].properties.tipo_riesgo invalido")
                revisar(archivo, es_uuid4(props.get("zona_id")), f"features[{i}].properties.zona_id invalido")
                revisar(archivo, es_fecha_utc(props.get("actualizado_en")),
                        f"features[{i}].properties.actualizado_en invalido")
                # GeoJSON: orden [lon, lat]. El poligono debe estar cerrado.
                if geometria.get("type") == "Polygon":
                    anillos = geometria.get("coordinates", [])
                    for j, anillo in enumerate(anillos):
                        revisar(archivo, len(anillo) >= 4,
                                f"features[{i}] anillo {j}: un Polygon necesita 4 posiciones o mas")
                        revisar(archivo, anillo[0] == anillo[-1],
                                f"features[{i}] anillo {j}: el Polygon debe cerrarse (primera == ultima)")
                        for lon, lat in anillo:
                            revisar(archivo, LON_MIN <= lon <= LON_MAX,
                                    f"features[{i}]: {lon} no es una longitud valida; "
                                    "en GeoJSON el orden es [lon, lat]")
                            revisar(archivo, LAT_MIN <= lat <= LAT_MAX,
                                    f"features[{i}]: {lat} no es una latitud valida; "
                                    "en GeoJSON el orden es [lon, lat]")

    elif archivo == "error_no_encontrado.json":
        # RFC 9457: nombres estandar type/title/status/detail/instance, mas
        # nuestras extensiones codigo/ocurrido_en/errores (docs/api.md 4).
        for campo in ("title", "status", "detail", "codigo", "ocurrido_en"):
            revisar(archivo, campo in cuerpo, f"{campo} es obligatorio en el cuerpo de error")
        revisar(archivo, cuerpo.get("status") == 404, "status debe ser 404")
        revisar(archivo, es_fecha_utc(cuerpo.get("ocurrido_en")), "ocurrido_en invalido")
        # Los nombres en espanol de la primera version ya no son validos.
        for antiguo in ("mensaje", "detalle", "titulo", "estado"):
            revisar(archivo, antiguo not in cuerpo,
                    f"'{antiguo}' es un nombre de la version antigua; "
                    "usa los miembros estandar del RFC 9457")
        if "type" in cuerpo:
            revisar(archivo, isinstance(cuerpo["type"], str) and (
                        cuerpo["type"] == "about:blank"
                        or cuerpo["type"].startswith("https://")),
                    "type debe ser 'about:blank' o una URI https")
        if "instance" in cuerpo:
            revisar(archivo, isinstance(cuerpo["instance"], str)
                    and cuerpo["instance"].startswith("/api/"),
                    "instance debe ser la ruta publica de la peticion (/api/...)")

    elif archivo == "sesion_respuesta.json":
        revisar(archivo, cuerpo.get("tipo_token") == "Bearer", "tipo_token debe ser Bearer")
        revisar(archivo, es_fecha_utc(cuerpo.get("expira_en")), "expira_en invalido")
        usuario = cuerpo.get("usuario", {})
        revisar(archivo, es_uuid4(usuario.get("usuario_id")), "usuario.usuario_id debe ser UUID v4")
        revisar(archivo, usuario.get("ciudad") in CIUDADES, "usuario.ciudad invalida")
        revisar(archivo, usuario.get("rol") in {"ciudadano", "autoridad"}, "usuario.rol invalido")
        revisar(archivo, "password" not in json.dumps(cuerpo),
                "la respuesta de sesion no debe contener la contrasena")


def main() -> int:
    eventos = sorted(DIR_EVENTOS.glob("*.json"))
    rest = sorted(DIR_REST.glob("*.json"))

    if not eventos:
        print(f"ERROR: no encontre ejemplos de eventos en {DIR_EVENTOS}")
        return 1

    print(f"Validando {len(eventos)} ejemplos de eventos y {len(rest)} ejemplos REST\n")

    for ruta in eventos:
        antes = len(fallos)
        validar_evento(ruta)
        print(f"  {'OK  ' if len(fallos) == antes else 'FALLO'}  eventos/{ruta.name}")

    for ruta in rest:
        antes = len(fallos)
        validar_rest(ruta)
        print(f"  {'OK  ' if len(fallos) == antes else 'FALLO'}  rest/{ruta.name}")

    print(f"\n{comprobaciones} comprobaciones ejecutadas.")
    if fallos:
        print(f"\n{len(fallos)} fallo(s):")
        for f in fallos:
            print(f"  - {f}")
        return 1

    print("Todos los ejemplos cumplen el contrato de ARC-002.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
