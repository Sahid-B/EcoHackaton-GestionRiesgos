"""Regresiones: detección de proyectos y fallos que nunca deben quedar verdes."""

import contextlib
import io
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import ejecutar_ci as ci  # noqa: E402


class EjecutorTest(unittest.TestCase):
    def setUp(self):
        self.temporal = tempfile.TemporaryDirectory(prefix="ci pruebas ")
        self.addCleanup(self.temporal.cleanup)
        self.raiz = Path(self.temporal.name)

    def archivo(self, nombre, contenido=""):
        ruta = self.raiz / nombre
        ruta.parent.mkdir(parents=True, exist_ok=True)
        ruta.write_text(contenido, encoding="utf-8")
        return ruta

    def paquete(self, carpeta="app", scripts=None, lock=True):
        self.archivo(f"{carpeta}/package.json", json.dumps({"scripts": scripts or {}}))
        if lock:
            self.archivo(f"{carpeta}/package-lock.json", "{}")
        return self.raiz / carpeta

    def main(self, *argumentos):
        with contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(io.StringIO()):
            return ci.main(list(argumentos))

    def test_solo_documentacion_se_omite_en_los_cinco_stacks(self):
        self.archivo("app/README.md", "Pendiente de implementación")
        with patch.object(ci, "ejecutar") as ejecutar:
            for stack in ("java", "dotnet", "python", "node", "frontend"):
                with self.subTest(stack=stack):
                    self.assertEqual(self.main(stack, str(self.raiz / "app")), 0)
            ejecutar.assert_not_called()

    def test_carpeta_ausente_es_error(self):
        self.assertNotEqual(self.main("java", str(self.raiz / "ausente")), 0)

    def test_codigo_sin_manifiesto_no_se_omite(self):
        for stack, nombre in (("java", "App.java"), ("dotnet", "App.cs"),
                              ("node", "app.js"), ("frontend", "App.tsx")):
            with self.subTest(stack=stack):
                self.archivo(f"{stack}/{nombre}")
                self.assertNotEqual(self.main(stack, str(self.raiz / stack)), 0)

    def test_dotnet_encuentra_proyecto_anidado_con_espacios_e_ignora_obj(self):
        self.archivo("app/src/Proyecto API/Api.csproj")
        self.archivo("app/obj/Fantasma.csproj")
        self.archivo("app/bin/Fantasma.csproj")
        with patch.object(ci, "ejecutar") as ejecutar:
            self.assertEqual(self.main("dotnet", str(self.raiz / "app")), 0)
        self.assertEqual(ejecutar.call_count, 3)
        for llamada in ejecutar.call_args_list:
            self.assertEqual(llamada.args[3], str(Path("src/Proyecto API/Api.csproj")))

    def test_dotnet_usa_solucion_si_existe(self):
        self.archivo("app/Servicios.sln")
        self.archivo("app/src/Api.csproj")
        self.archivo("app/tests/Api.Tests.csproj")
        with patch.object(ci, "ejecutar") as ejecutar:
            self.assertEqual(self.main("dotnet", str(self.raiz / "app")), 0)
        self.assertEqual(ejecutar.call_count, 3)
        self.assertTrue(all(c.args[3] == "Servicios.sln" for c in ejecutar.call_args_list))

    def test_dotnet_sin_solucion_incluye_proyectos_de_pruebas(self):
        self.archivo("app/src/Api.csproj")
        self.archivo("app/tests/Api.Tests.csproj")
        with patch.object(ci, "ejecutar") as ejecutar:
            self.assertEqual(self.main("dotnet", str(self.raiz / "app")), 0)
        tests = [c.args[3] for c in ejecutar.call_args_list if c.args[2] == "test"]
        self.assertEqual(set(tests), {str(Path("src/Api.csproj")), str(Path("tests/Api.Tests.csproj"))})

    def test_fallo_en_cualquier_stack_impide_ejecutar_el_siguiente_servicio(self):
        for stack in ("java", "dotnet", "python", "node", "frontend"):
            with self.subTest(stack=stack):
                base = f"{stack}/primero"
                if stack == "java":
                    self.archivo(f"{base}/pom.xml")
                elif stack == "dotnet":
                    self.archivo(f"{base}/Api.csproj")
                elif stack == "python":
                    self.archivo(f"{base}/app.py", "valor = 1")
                else:
                    self.paquete(base, {"build": "compilar"})
                primero = str(self.raiz / base)
                with patch.object(ci, "ejecutar", side_effect=subprocess.CalledProcessError(7, "compilar")) as ejecutar:
                    self.assertEqual(self.main(stack, primero, str(self.raiz / "segundo")), 7)
                self.assertEqual(ejecutar.call_count, 1)

    def test_fallo_dotnet_build_o_test_se_propaga(self):
        self.archivo("app/Api.csproj")
        for fase in ("build", "test"):
            with self.subTest(fase=fase):
                def ejecutar(carpeta, programa, operacion, *args):
                    if operacion == fase:
                        raise subprocess.CalledProcessError(3, programa)
                with patch.object(ci, "ejecutar", side_effect=ejecutar):
                    self.assertEqual(self.main("dotnet", str(self.raiz / "app")), 3)

    def test_npm_ci_fallido_no_hace_npm_install_ni_continua(self):
        carpeta = self.paquete(scripts={"build": "compilar"})
        with patch.object(ci, "ejecutar", side_effect=subprocess.CalledProcessError(1, "npm ci")) as ejecutar:
            self.assertEqual(self.main("frontend", str(carpeta)), 1)
        ejecutar.assert_called_once_with(carpeta, "npm", "ci")

    def test_npm_necesita_lock_versionado(self):
        carpeta = self.paquete(lock=False)
        with patch.object(ci, "ejecutar") as ejecutar:
            self.assertNotEqual(self.main("node", str(carpeta)), 0)
            ejecutar.assert_not_called()

    def test_fallo_de_test_o_build_de_frontend_deja_ci_en_rojo(self):
        carpeta = self.paquete(scripts={"build": "compilar", "test": "probar"})
        for fase in ("test", "run"):
            with self.subTest(fase=fase):
                def ejecutar(carpeta, programa, operacion, *args):
                    if operacion == fase:
                        raise subprocess.CalledProcessError(4, programa)
                with patch.object(ci, "ejecutar", side_effect=ejecutar):
                    self.assertEqual(self.main("frontend", str(carpeta)), 4)

    def test_frontend_necesita_build(self):
        carpeta = self.paquete()
        self.assertNotEqual(self.main("frontend", str(carpeta)), 0)

    def test_node_javascript_sin_build_comprueba_sintaxis(self):
        carpeta = self.paquete()
        self.archivo("app/src/app.js", "const valor = 1;")
        with patch.object(ci, "ejecutar") as ejecutar:
            self.assertEqual(self.main("node", str(carpeta)), 0)
        ejecutar.assert_any_call(carpeta, "node", "--check", str(Path("src/app.js")))

    def test_typescript_de_node_necesita_build(self):
        carpeta = self.paquete()
        self.archivo("app/src/app.ts")
        self.assertNotEqual(self.main("node", str(carpeta)), 0)

    def test_python_sin_requirements_tambien_se_compila_y_descubre_tests_en_raiz(self):
        self.archivo("app/app.py", "valor = 1")
        self.archivo("app/test_app.py", "def test_valor(): pass")
        carpeta = self.raiz / "app"
        with patch.object(ci, "ejecutar") as ejecutar:
            self.assertEqual(self.main("python", str(carpeta)), 0)
        comandos = [c.args[1:] for c in ejecutar.call_args_list]
        self.assertTrue(any("compileall" in c for c in comandos))
        self.assertTrue(any("pytest" in c for c in comandos))
        self.assertFalse(any("pip" in c for c in comandos))

    def test_error_real_de_sintaxis_python_devuelve_error_del_proceso(self):
        self.archivo("app/rota.py", "def rota(:\n")
        resultado = subprocess.run([sys.executable, str(Path(ci.__file__).resolve()),
                                   "python", str(self.raiz / "app")], capture_output=True, text=True)
        self.assertNotEqual(resultado.returncode, 0)
        self.assertIn("SyntaxError", resultado.stdout)

    def test_pyproject_solo_de_herramientas_no_intenta_instalar_un_paquete(self):
        self.archivo("app/pyproject.toml", '[tool.ruff]\nline-length = 100\n')
        self.archivo("app/app.py", "valor = 1")
        with patch.object(ci, "ejecutar") as ejecutar:
            self.assertEqual(self.main("python", str(self.raiz / "app")), 0)
        self.assertFalse(any("pip" in c.args for c in ejecutar.call_args_list))

    def test_falta_de_herramienta_no_se_oculta(self):
        self.archivo("app/pom.xml")
        with patch.object(ci.shutil, "which", return_value=None):
            self.assertNotEqual(self.main("java", str(self.raiz / "app")), 0)


if __name__ == "__main__":
    unittest.main()
