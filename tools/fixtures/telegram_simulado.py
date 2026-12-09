"""Doble HTTP local para integración; no contacta con Telegram ni usa tokens reales."""

from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import threading

TOKEN = "123456:simulado_sin_acceso_a_Telegram_real"
CONDICION = threading.Condition()
UPDATES: list[dict] = []
MENSAJES: list[dict] = []


class TelegramSimulado(BaseHTTPRequestHandler):
    def log_message(self, *_args):
        pass

    def responder(self, datos, status=200):
        cuerpo = json.dumps(datos).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(cuerpo)))
        self.end_headers()
        self.wfile.write(cuerpo)

    def do_GET(self):
        if self.path == "/salud":
            return self.responder({"estado": "ok", "simulado": True})
        if self.path == "/prueba/mensajes":
            with CONDICION:
                return self.responder(list(MENSAJES))
        self.responder({"error": "ruta inexistente"}, 404)

    def do_POST(self):
        longitud = int(self.headers.get("Content-Length", "0"))
        if longitud > 65536:
            return self.responder({"error": "cuerpo excesivo"}, 413)
        try:
            datos = json.loads(self.rfile.read(longitud))
        except (ValueError, TypeError):
            return self.responder({"error": "JSON invalido"}, 400)
        if self.path == "/prueba/updates":
            with CONDICION:
                update = {**datos, "update_id": len(UPDATES) + 1}
                UPDATES.append(update)
                CONDICION.notify_all()
                return self.responder({"update_id": update["update_id"]})
        prefijo = f"/bot{TOKEN}/"
        if not self.path.startswith(prefijo):
            return self.responder({"ok": False, "error_code": 404}, 404)
        metodo = self.path[len(prefijo) :]
        with CONDICION:
            if metodo == "getMe":
                resultado = {
                    "id": 123456,
                    "is_bot": True,
                    "username": "integracion_bot",
                }
            elif metodo == "getUpdates":
                offset = datos.get("offset", 0)
                if not any(u["update_id"] >= offset for u in UPDATES):
                    CONDICION.wait(timeout=0.5)
                resultado = [u for u in UPDATES if u["update_id"] >= offset]
            elif metodo == "sendMessage":
                MENSAJES.append(datos)
                resultado = {
                    "message_id": len(MENSAJES),
                    "chat": {"id": datos["chat_id"], "type": "private"},
                }
            elif metodo == "answerCallbackQuery":
                resultado = True
            else:
                return self.responder({"ok": False, "error_code": 404}, 404)
        self.responder({"ok": True, "result": resultado})


if __name__ == "__main__":
    ThreadingHTTPServer(("0.0.0.0", 8082), TelegramSimulado).serve_forever()
