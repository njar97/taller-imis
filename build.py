#!/usr/bin/env python3
# Taller IMIS - Build Script (Python port of build.ps1)
# Toma los archivos separados de src/ y genera produccion.html
# Uso: python3 build.py

from datetime import datetime
from pathlib import Path
import re
import sys

ROOT = Path(__file__).resolve().parent
SRC = ROOT / "src"
OUT = ROOT / "produccion.html"

JS_ORDER = [
    "core.js",
    "data_cache.js",
    "dashboard.js",
    "corte.js",
    "hojas_corte.js",
    "estadistica.js",
    "estadistica_tallas.js",
    "est_escuela.js",
    "pronostico.js",
    "busqueda_global.js",
    "nav_badges.js",
    "atajos_teclado.js",
    "costos.js",
    "trazo.js",
    "tendido.js",
    "bulto.js",
    "historial.js",
    "corte_ficha.js",
    "editor_trazo.js",
    "produccion.js",
    "plan_produccion.js",
    "operarias.js",
    "asignaciones.js",
    "registro.js",
    "registro_cantidad.js",
    "tallaje.js",
    "importacion.js",
    "bodega.js",
    "materiales.js",
    "empaque.js",
    "reportes.js",
    "alumnos_global.js",
    "grilla_padron.js",
    "historico.js",
    "exportar.js",
    "grupos.js",
    "auditoria.js",
    "config.js",
    "escanear_qr.js",
    "etiquetas_bolsa.js",
    "etiquetas_especiales.js",
    "etiquetas_k.js", "k_asignar.js",
    "documentos.js",
    "atras.js",
]

VIEWS_ORDER = [
    "inicio.html",
    "corte.html",
    "trazo.html",
    "tendido.html",
    "bulto.html",
    "historial.html",
    "produccion.html",
    "estadistica.html",
    "registro.html",
    "bodega.html",
    "empaque.html",
    "etiquetas.html",
    "documentos.html",
    "auditoria.html",
    "config.html",
]


def read(path: Path) -> str:
    if not path.exists():
        sys.exit(f"Falta archivo: {path}")
    return path.read_text(encoding="utf-8")


def main() -> int:
    if not SRC.is_dir():
        sys.exit(f"No se encontro la carpeta src/ en {ROOT}")

    print("====================================================")
    print(" Taller IMIS - Build")
    print("====================================================\n")
    print("Leyendo fuentes...")

    css = read(SRC / "css" / "styles.css")
    head_tpl = read(SRC / "head.html")
    nav = read(SRC / "nav.html")
    modals = read(SRC / "modals.html")
    footer_tpl = read(SRC / "footer.html")

    views_parts = []
    for v in VIEWS_ORDER:
        views_parts.append(read(SRC / "views" / v))
        print(f"  + views/{v}")
    views = "\r\n".join(views_parts)

    js_parts = []
    for jf in JS_ORDER:
        content = read(SRC / "js" / jf)
        js_parts.append(f"// +++++++++++++++++++ {jf} +++++++++++++++++++\r\n{content}")
        print(f"  + js/{jf}")
    js_combined = "\r\n\r\n".join(js_parts)

    print("\nCombinando...")

    head_filled = head_tpl.replace("@@CSS_INLINE@@", css)
    footer_filled = footer_tpl.replace("@@MODALS@@", modals).replace("@@JS_INLINE@@", js_combined)

    ahora = datetime.now()
    build_date = ahora.strftime("%Y-%m-%d %H:%M")
    nueva_ver = "v" + ahora.strftime("%Y%m%d-%H%M%S")
    meses = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"]
    hora12 = ahora.hour % 12 or 12
    version_txt = f"{ahora.day}-{meses[ahora.month - 1]} · {hora12}:{ahora.minute:02d} {'a. m.' if ahora.hour < 12 else 'p. m.'}"

    html = (
        f"<!-- Generado: {build_date} | Build: src/ -> produccion.html -->\r\n"
        f"{head_filled}\r\n"
        f"{nav}\r\n"
        f"{views}\r\n"
        f"{footer_filled}"
    )

    html = re.sub(r"(\r?\n){3,}", "\r\n\r\n", html)
    # Versión a la vista (Inicio) y sello que la app compara con el sw.js
    html = html.replace("@@VERSION@@", version_txt).replace("@@BUILD@@", nueva_ver)

    OUT.write_text(html, encoding="utf-8", newline="")

    # Bumpear CACHE_VERSION del Service Worker para que cada build genere
    # un sw.js distinto. El browser detecta el cambio, instala el SW nuevo,
    # y dispara el banner "🔄 Nueva versión disponible". Sin esto los
    # cambios a produccion.html no eran perceptibles hasta que el usuario
    # forzaba un refresh manual.
    sw_path = ROOT / "sw.js"
    if sw_path.exists():
        sw = sw_path.read_text(encoding="utf-8")
        sw_nuevo = re.sub(
            r"^const CACHE_VERSION = '[^']*';",
            f"const CACHE_VERSION = '{nueva_ver}';",
            sw,
            count=1,
            flags=re.MULTILINE,
        )
        if sw_nuevo != sw:
            sw_path.write_text(sw_nuevo, encoding="utf-8", newline="\n")
            print(f"  + sw.js  CACHE_VERSION={nueva_ver}")
        else:
            print("  ! sw.js — patrón CACHE_VERSION no encontrado (revisar formato)")

    size = OUT.stat().st_size
    lines = html.count("\n") + 1

    print("\n====================================================")
    print(" [OK] Build OK")
    print("====================================================")
    print(f"  Archivo:  {OUT}")
    print(f"  Tamano:   {round(size/1024, 1)} KB ({size} bytes)")
    print(f"  Lineas:   {lines}")
    print(f"  Fecha:    {build_date}\n")
    return 0


if __name__ == "__main__":
    sys.exit(main())
