#!/usr/bin/env python3
"""DATA-003 (#14) · Carga los GeoJSON de data/procesados/ a la tabla zonas_riesgo de PostGIS.

Lee acumulacion_*.geojson y deslave_*.geojson (DATA-003) y también inundacion_*.geojson
(DATA-001) si existen. La conexión sale de la variable de entorno DATABASE_URL.

Uso:
    export DATABASE_URL="postgresql://riesgo_app:CLAVE@localhost:5432/riesgo"
    python scripts/cargar_postgis.py                # agrega filas
    python scripts/cargar_postgis.py --reemplazar   # borra antes lo de la misma ciudad, tipo y fuente
    python scripts/cargar_postgis.py --probar       # solo lee y valida, no toca la base
"""
from __future__ import annotations

import argparse
import os
import re
import sys
from collections import Counter
from pathlib import Path

import geopandas as gpd
import pandas as pd
from shapely import make_valid
from shapely.geometry import MultiPolygon, Polygon
from sqlalchemy import create_engine, inspect, text
from sqlalchemy.exc import SQLAlchemyError

# ─────────────────────── Configuración fácil de cambiar ───────────────────────
TABLA = "zonas_riesgo"

# Nombre lógico → nombre real de la columna en la tabla. Si la tabla no tiene una
# columna, el script simplemente no la llena. Los valores por defecto siguen la
# tabla de riesgo-net (services/riesgo-net/db/01_esquema.sql, DB-001).
COLUMNAS = {
    "ciudad": "ciudad",
    "tipo": "tipo_riesgo",   # la tabla simple que se crea si falta usa estos mismos nombres
    "nivel": "nivel",
    "fuente": "fuente",
    "area_m2": "area_m2",
    "nombre": "nombre",
    "geom": "geom",
}

# Si la columna nivel es de texto (como en riesgo-net y en GET /capas), 1-2-3 se guarda así:
NIVEL_TEXTO = {1: "amarillo", 2: "naranja", 3: "rojo"}

# Archivo → tipo de riesgo y nombre legible de cada zona.
PREFIJOS = {
    "acumulacion": ("inundacion", "Acumulación de agua"),
    "deslave": ("deslave", "Ladera empinada"),
    "inundacion": ("inundacion", "Zona inundable"),
}
FUENTE_POR_DEFECTO = {
    "acumulacion": "Copernicus DEM 30m + pysheds",
    "deslave": "Copernicus DEM 30m + pysheds",
    "inundacion": "Sentinel-1 GRD (DATA-001)",
}
CIUDADES = ("guayaquil", "santo-domingo", "esmeraldas", "san-vicente", "babahoyo")
RAIZ = Path(__file__).resolve().parent.parent
# ──────────────────────────────────────────────────────────────────────────────


def a_multipoligono(geom):
    """Arregla la geometría y la devuelve como MultiPolygon (o None si no queda polígono)."""
    if geom is None or geom.is_empty:
        return None
    geom = make_valid(geom)
    if isinstance(geom, Polygon):
        return MultiPolygon([geom])
    if isinstance(geom, MultiPolygon):
        return geom
    partes = []
    for parte in getattr(geom, "geoms", []):          # GeometryCollection tras make_valid
        if isinstance(parte, Polygon):
            partes.append(parte)
        elif isinstance(parte, MultiPolygon):
            partes.extend(parte.geoms)
    return MultiPolygon(partes) if partes else None


def nivel_entero(valor) -> int:
    """Acepta 1-3 o el texto amarillo/naranja/rojo y devuelve 1-3."""
    if isinstance(valor, str) and not valor.strip().isdigit():
        inverso = {v: k for k, v in NIVEL_TEXTO.items()}
        if valor.strip().lower() not in inverso:
            raise ValueError(f"nivel desconocido: {valor!r}")
        return inverso[valor.strip().lower()]
    nivel = int(valor)
    if nivel not in (1, 2, 3):
        raise ValueError(f"nivel fuera de 1-3: {valor!r}")
    return nivel


def leer_archivo(ruta: Path) -> gpd.GeoDataFrame:
    """Un GeoJSON → filas normalizadas (ciudad, tipo, nivel, fuente, area_m2, nombre, geometry)."""
    prefijo, _, ciudad_archivo = ruta.stem.partition("_")
    ciudad_archivo = re.sub(r"_\d{8}$", "", ciudad_archivo)   # admite ..._YYYYMMDD
    tipo_defecto, nombre_tipo = PREFIJOS[prefijo]

    gdf = gpd.read_file(ruta)
    if gdf.empty:
        return gdf
    if gdf.crs is None:
        gdf = gdf.set_crs("EPSG:4326")
    elif gdf.crs.to_epsg() != 4326:
        gdf = gdf.to_crs("EPSG:4326")

    def columna(nombre, defecto):
        return gdf[nombre] if nombre in gdf else pd.Series(defecto, index=gdf.index)

    gdf["ciudad"] = columna("ciudad", ciudad_archivo).fillna(ciudad_archivo).astype(str) \
        .str.lower().str.replace("_", "-")
    gdf["tipo"] = columna("tipo", tipo_defecto).fillna(tipo_defecto).astype(str)
    gdf["nivel"] = columna("nivel", None).map(nivel_entero)
    gdf["fuente"] = columna("fuente", FUENTE_POR_DEFECTO[prefijo]).fillna(FUENTE_POR_DEFECTO[prefijo])
    gdf["geometry"] = gdf.geometry.map(a_multipoligono)
    gdf = gdf[gdf.geometry.notna()].copy()
    if gdf.empty:
        return gdf
    # Área real en m² (en UTM). Si el archivo ya la trae, se respeta.
    area = gdf.to_crs(gdf.estimate_utm_crs()).area.round(1)
    gdf["area_m2"] = columna("area_m2", None).astype("float64").fillna(area) if "area_m2" in gdf else area
    gdf = gdf.sort_values(["nivel", "area_m2"], ascending=[False, False]).reset_index(drop=True)
    gdf["nombre"] = [f"{nombre_tipo} · nivel {n} · {i + 1:04d}" for i, n in enumerate(gdf["nivel"])]

    desconocidas = set(gdf["ciudad"]) - set(CIUDADES)
    if desconocidas:
        raise ValueError(f"{ruta.name}: ciudad desconocida {sorted(desconocidas)} (ver docs/convenciones.md)")
    return gdf[["ciudad", "tipo", "nivel", "fuente", "area_m2", "nombre", "geometry"]]


def leer_todo(carpeta: Path) -> gpd.GeoDataFrame:
    archivos = sorted(p for prefijo in PREFIJOS for p in carpeta.glob(f"{prefijo}_*.geojson"))
    if not archivos:
        sys.exit(f"No hay GeoJSON acumulacion_*/deslave_*/inundacion_* en {carpeta}")
    partes = []
    for ruta in archivos:
        gdf = leer_archivo(ruta)
        print(f"  leído {ruta.name}: {len(gdf)} polígonos")
        if not gdf.empty:
            partes.append(gdf)
    if not partes:
        sys.exit("Los archivos no tienen polígonos válidos.")
    return gpd.GeoDataFrame(pd.concat(partes, ignore_index=True), geometry="geometry", crs="EPSG:4326")


def crear_tabla_si_falta(conexion, tabla: str) -> None:
    """Tabla simple del issue #14, solo si no existe ninguna (en Docker ya la crea DB-001)."""
    if inspect(conexion).has_table(tabla):
        return
    c = COLUMNAS
    print(f"  la tabla {tabla} no existe: se crea la versión simple del issue #14")
    conexion.execute(text("CREATE EXTENSION IF NOT EXISTS postgis"))
    conexion.execute(text(f"""
        CREATE TABLE {tabla} (
            id SERIAL PRIMARY KEY,
            {c['ciudad']} TEXT,
            {c['tipo']} TEXT,
            {c['nivel']} INT,
            {c['fuente']} TEXT,
            {c['area_m2']} DOUBLE PRECISION,
            {c['geom']} geometry(MultiPolygon, 4326),
            creado_en TIMESTAMP DEFAULT now()
        )"""))
    conexion.execute(text(f"CREATE INDEX IF NOT EXISTS ix_{tabla}_{c['geom']}_gist "
                          f"ON {tabla} USING gist ({c['geom']})"))


def preparar_filas(gdf: gpd.GeoDataFrame, columnas_tabla: dict[str, str]) -> gpd.GeoDataFrame:
    """Renombra a las columnas reales y deja solo las que existen en la tabla."""
    geom = COLUMNAS["geom"]
    if geom not in columnas_tabla:
        sys.exit(f"La tabla no tiene la columna de geometría '{geom}': revisa COLUMNAS")
    filas = gdf.copy()
    if "char" in columnas_tabla.get(COLUMNAS["nivel"], "") or "text" in columnas_tabla.get(COLUMNAS["nivel"], ""):
        filas["nivel"] = filas["nivel"].map(NIVEL_TEXTO)
    filas = filas.rename(columns={k: v for k, v in COLUMNAS.items() if k != "geom"})
    filas = filas.rename_geometry(geom)
    usar = [v for k, v in COLUMNAS.items() if k != "geom" and v in columnas_tabla]
    return filas[usar + [geom]]


def main() -> int:
    parser = argparse.ArgumentParser(description="Carga GeoJSON de data/procesados/ a PostGIS (DATA-003).")
    parser.add_argument("--carpeta", type=Path, default=RAIZ / "data" / "procesados")
    parser.add_argument("--tabla", default=TABLA)
    parser.add_argument("--reemplazar", action="store_true",
                        help="borra antes las filas de la misma ciudad, tipo y fuente (recarga sin duplicar)")
    parser.add_argument("--probar", action="store_true", help="solo lee y valida los archivos, sin base de datos")
    args = parser.parse_args()

    print(f"Leyendo {args.carpeta}")
    datos = leer_todo(args.carpeta)
    if args.probar:
        print(datos.groupby(["ciudad", "tipo", "nivel"]).size().rename("poligonos").to_string())
        print(f"OK: {len(datos)} polígonos válidos (no se tocó la base).")
        return 0

    url = os.environ.get("DATABASE_URL")
    if not url:
        sys.exit("Falta DATABASE_URL, por ejemplo:\n"
                 "  postgresql://riesgo_app:<POSTGIS_PASSWORD del .env>@localhost:5432/riesgo")

    # Driver psycopg 3 explícito: SQLAlchemy 2.0 y 2.1 usan distinto driver por defecto.
    url = re.sub(r"^postgres(ql)?://", "postgresql+psycopg://", url)
    motor = create_engine(url)
    try:
        with motor.begin() as conexion:            # todo o nada: si algo falla, no queda a medias
            crear_tabla_si_falta(conexion, args.tabla)
            columnas_tabla = {c["name"]: str(c["type"]).lower()
                              for c in inspect(conexion).get_columns(args.tabla)}
            filas = preparar_filas(datos, columnas_tabla)

            borradas = Counter()
            if args.reemplazar:
                c_ciudad, c_tipo, c_fuente = COLUMNAS["ciudad"], COLUMNAS["tipo"], COLUMNAS["fuente"]
                con_fuente = c_fuente in columnas_tabla
                grupos = datos[["ciudad", "tipo", "fuente"]].drop_duplicates().itertuples(index=False)
                for ciudad, tipo, fuente in grupos:
                    sql = f"DELETE FROM {args.tabla} WHERE {c_ciudad} = :ciudad AND {c_tipo} = :tipo"
                    if con_fuente:
                        sql += f" AND {c_fuente} = :fuente"
                    r = conexion.execute(text(sql), {"ciudad": ciudad, "tipo": tipo, "fuente": fuente})
                    borradas[(ciudad, tipo)] += r.rowcount

            filas.to_postgis(args.tabla, conexion, if_exists="append", index=False)
    except SQLAlchemyError as error:
        mensaje = str(getattr(error, "orig", error)).strip().splitlines()[0]
        print(f"✖ No se cargó nada (se deshizo la transacción): {mensaje}", file=sys.stderr)
        if "ciudades" in mensaje or "foreign key" in mensaje.lower():
            print("  Falta la semilla de ciudades: ejecuta services/riesgo-net/db/02_semilla_ciudades.sql",
                  file=sys.stderr)
        return 1

    resumen = datos.groupby(["ciudad", "tipo"]).size().rename("insertadas").to_frame()
    if args.reemplazar:
        resumen["borradas"] = [borradas[i] for i in resumen.index]
    print(f"\nResumen ({args.tabla}):")
    print(resumen.to_string())
    print(f"Total insertadas: {len(datos)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
