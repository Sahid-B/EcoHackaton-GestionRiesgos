"""Adaptador YOLO: solo acepta pesos locales con las cinco clases del proyecto."""
import math
from pathlib import Path
from threading import Lock

CLASES = {"grieta", "hundimiento", "alcantarilla_tapada", "agua_estancada", "otro"}


class Modelo:
    def __init__(self, ruta):
        self.ruta = Path(ruta)
        self.red = None
        self.error = None
        self.candado = Lock()
        if self.ruta.is_file():
            try:
                from ultralytics import YOLO
                self.red = YOLO(str(self.ruta), task="classify")
                if self.red.task != "classify" or set(self.red.names.values()) != CLASES:
                    raise ValueError("Los pesos deben ser de clasificación y tener las cinco clases del proyecto")
            except Exception:
                self.red = None
                self.error = "No se pudieron cargar los pesos especializados"
        self.nombre = self.ruta.stem if self.red is not None else "sin-modelo-especializado"

    def predecir(self, imagen):
        if self.error:
            raise RuntimeError(self.error)
        if self.red is None:
            # Un modelo ImageNet no reconoce estos peligros. No se inventa su confianza.
            return "otro", 0.0
        with self.candado:
            resultado = self.red.predict(imagen, verbose=False, device="cpu")[0]
        if resultado.probs is None:
            raise RuntimeError("El modelo no devolvió probabilidades de clasificación")
        clase = resultado.names[resultado.probs.top1]
        confianza = float(resultado.probs.top1conf)
        if clase not in CLASES or not math.isfinite(confianza) or not 0 <= confianza <= 1:
            raise RuntimeError("Predicción inválida")
        return clase, confianza
