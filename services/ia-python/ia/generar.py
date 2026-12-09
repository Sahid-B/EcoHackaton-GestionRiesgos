"""Genera los stubs desde el contrato compartido, sin versionar código generado."""
import sys
from pathlib import Path

import grpc_tools
from grpc_tools import protoc


def generar():
    destino = Path(__file__).resolve().parent / "generado"
    proto = next((padre / "proto" for padre in Path(__file__).resolve().parents
                  if (padre / "proto" / "ia.proto").is_file()), None)
    if proto is None:
        raise RuntimeError("No se encontró el contrato compartido proto/ia.proto")
    destino.mkdir(exist_ok=True)
    (destino / "__init__.py").touch(exist_ok=True)
    incluido = Path(grpc_tools.__file__).parent / "_proto"
    codigo = protoc.main(["protoc", f"-I{proto}", f"-I{incluido}",
                          f"--python_out={destino}", f"--grpc_python_out={destino}",
                          str(proto / "ia.proto")])
    if codigo:
        raise RuntimeError("No se pudo generar proto/ia.proto")
    sys.path.insert(0, str(destino))
    return destino


if __name__ == "__main__":
    generar()
