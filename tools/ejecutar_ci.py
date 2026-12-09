#!/usr/bin/env python3
"""Compila y prueba servicios; solo omite las carpetas que siguen sin código."""

from __future__ import annotations

import argparse
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tomllib

IGNORADOS = {".git", ".venv", "venv", "env", "node_modules", "bin", "obj",
             "target", "build", "dist", "dist-ssr", "__pycache__", ".pytest_cache"}


def archivos(carpeta: Path) -> list[Path]:
    resultado = []
    for base, directorios, nombres in os.walk(carpeta):
        directorios[:] = sorted(d for d in directorios if d not in IGNORADOS)
        resultado.extend(Path(base) / nombre for nombre in sorted(nombres))
    return resultado


def ejecutar(carpeta: Path, *comando: str) -> None:
    programa = shutil.which(comando[0])
    if programa is None:
        raise ValueError(f"No se encuentra la herramienta {comando[0]}")
    print(f"[{carpeta}] {' '.join(comando)}", flush=True)
    subprocess.run([programa, *comando[1:]], cwd=carpeta, check=True,
                   env={**os.environ, "CI": "true"})


def comprobar(stack: str, carpeta: Path) -> bool:
    if not carpeta.is_dir():
        raise ValueError(f"No existe la carpeta {carpeta}")
    fuentes = archivos(carpeta)
    if stack == "java":
        if (carpeta / "pom.xml").is_file():
            ejecutar(carpeta, "mvn", "-B", "-ntp", "verify")
        elif any((carpeta / n).is_file() for n in ("build.gradle", "build.gradle.kts")):
            wrapper = carpeta / ("gradlew.bat" if os.name == "nt" else "gradlew")
            if not wrapper.is_file():
                raise ValueError(f"{carpeta}: falta el wrapper de Gradle")
            if os.name != "nt":
                wrapper.chmod(wrapper.stat().st_mode | 0o100)
            ejecutar(carpeta, str(wrapper.resolve()), "--no-daemon", "build")
        elif any(p.suffix == ".java" for p in fuentes):
            raise ValueError(f"{carpeta}: hay Java pero falta pom.xml o build.gradle")
        else:
            return False
    elif stack == "dotnet":
        soluciones = [p for p in fuentes if p.suffix == ".sln"]
        proyectos = soluciones or [p for p in fuentes if p.suffix == ".csproj"]
        if not proyectos:
            if any(p.suffix == ".cs" for p in fuentes):
                raise ValueError(f"{carpeta}: hay C# pero falta una solución o proyecto")
            return False
        for proyecto in proyectos:
            destino = str(proyecto.relative_to(carpeta))
            ejecutar(carpeta, "dotnet", "restore", destino)
            ejecutar(carpeta, "dotnet", "build", destino, "--no-restore")
            ejecutar(carpeta, "dotnet", "test", destino, "--no-build", "--no-restore")
    elif stack == "python":
        requisitos = carpeta / "requirements.txt"
        proyecto = carpeta / "pyproject.toml"
        configuracion = tomllib.loads(proyecto.read_text(encoding="utf-8")) if proyecto.is_file() else {}
        es_paquete = "project" in configuracion or "poetry" in configuracion.get("tool", {})
        scripts = [p for p in fuentes if p.suffix == ".py"]
        if not scripts and not requisitos.is_file() and not es_paquete:
            return False
        if requisitos.is_file():
            ejecutar(carpeta, sys.executable, "-m", "pip", "install", "-r", "requirements.txt")
        elif es_paquete:
            ejecutar(carpeta, sys.executable, "-m", "pip", "install", ".")
        if scripts:
            ejecutar(carpeta, sys.executable, "-m", "compileall", "-q",
                     *(str(p.relative_to(carpeta)) for p in scripts))
        ejecutar(carpeta, sys.executable, "-m", "ruff", "check", ".", "--select", "E9,F63,F7,F82")
        if (carpeta / "tests").is_dir() or any(
                p.name.startswith("test_") or p.name.endswith("_test.py") for p in scripts):
            ejecutar(carpeta, sys.executable, "-m", "pytest")
        else:
            print(f"SIN TESTS: {carpeta} todavía no define pruebas Python", flush=True)
    else:  # Node / PWA usan npm, con build obligatorio para el frontend.
        manifiesto = carpeta / "package.json"
        extensiones = {".js", ".mjs", ".cjs", ".jsx", ".ts", ".tsx"}
        if not manifiesto.is_file():
            if any(p.suffix in extensiones for p in fuentes):
                raise ValueError(f"{carpeta}: hay JavaScript/TypeScript pero falta package.json")
            return False
        if not any((carpeta / n).is_file() for n in ("package-lock.json", "npm-shrinkwrap.json")):
            raise ValueError(f"{carpeta}: versiona package-lock.json para ejecutar npm ci")
        scripts = json.loads(manifiesto.read_text(encoding="utf-8")).get("scripts", {})
        necesita_build = stack == "frontend" or any(
            p.suffix == ".ts" and not p.name.endswith(".d.ts") for p in fuentes)
        if necesita_build and not scripts.get("build"):
            raise ValueError(f"{carpeta}: falta el script build en package.json")
        ejecutar(carpeta, "npm", "ci")
        for fuente in fuentes:
            if fuente.suffix in {".js", ".mjs", ".cjs"}:
                ejecutar(carpeta, "node", "--check", str(fuente.relative_to(carpeta)))
        ejecutar(carpeta, "npm", "test", "--if-present")
        if scripts.get("build"):
            ejecutar(carpeta, "npm", "run", "build")
    return True


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("stack", choices=("java", "dotnet", "python", "node", "frontend"))
    parser.add_argument("carpetas", nargs="+", type=Path)
    args = parser.parse_args(argv)
    try:
        for carpeta in args.carpetas:
            ejecutado = comprobar(args.stack, carpeta)
            print(f"{'OK' if ejecutado else 'OMITIDO (sin código)'}: {carpeta}", flush=True)
    except subprocess.CalledProcessError as error:
        print(f"ERROR: un comando de CI terminó con código {error.returncode}", file=sys.stderr)
        return error.returncode if 0 < error.returncode < 256 else 1
    except (ValueError, OSError) as error:
        print(f"ERROR: {error}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
