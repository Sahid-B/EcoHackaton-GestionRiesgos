"""Entrena con fotos etiquetadas; no descarga ni inventa un dataset."""
import argparse
from pathlib import Path

from ia.modelo import CLASES


def validar_dataset(raiz):
    for particion in ("train", "val"):
        carpeta = raiz / particion
        nombres = {p.name for p in carpeta.iterdir() if p.is_dir()} if carpeta.is_dir() else set()
        if nombres != CLASES:
            raise ValueError(f"{carpeta} debe contener exactamente: {', '.join(sorted(CLASES))}")
        for clase in CLASES:
            if not any(p.suffix.lower() in {".png", ".jpg", ".jpeg", ".webp"}
                       for p in (carpeta / clase).rglob("*") if p.is_file()):
                raise ValueError(f"Faltan imágenes en {particion}/{clase}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--datos", type=Path, required=True)
    parser.add_argument("--base", type=Path, required=True, help="Pesos locales de clasificación YOLO")
    parser.add_argument("--epocas", type=int, default=30)
    parser.add_argument("--salida", type=Path, default=Path("entrenamientos"))
    args = parser.parse_args()
    validar_dataset(args.datos)
    if not args.base.is_file() or args.epocas <= 0:
        parser.error("Se requieren pesos locales de base y un número positivo de épocas")
    from ultralytics import YOLO
    modelo = YOLO(str(args.base), task="classify")
    if modelo.task != "classify":
        parser.error("Los pesos de base deben ser de clasificación")
    modelo.train(data=str(args.datos.resolve()), epochs=args.epocas,
                 project=str(args.salida), name="alertabarrio", imgsz=224, device="cpu")
    print("Evalúa las métricas sobre fotos independientes antes de desplegar best.pt.")


if __name__ == "__main__":
    main()
