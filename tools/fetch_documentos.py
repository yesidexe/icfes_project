#!/usr/bin/env python3
"""Descarga los PDF originales del ICFES a la carpeta documentos/.

El sitio NO necesita estos archivos: la sección "Material de estudio" los
enlaza directamente desde icfes.gov.co. Solo hacen falta si vas a volver a
ejecutar el pipeline de extracción o las auditorías contra los PDF fuente,
porque `documentos/` no se versiona (son 63 MB).

Uso:
    .venv/bin/python tools/fetch_documentos.py            # descarga lo que falte
    .venv/bin/python tools/fetch_documentos.py --forzar   # vuelve a descargar todo
"""
from __future__ import annotations

import argparse
import json
import sys
import unicodedata
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MAPA = ROOT / "site" / "data" / "documentos.json"
DESTINO = ROOT / "documentos"


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--forzar", action="store_true", help="vuelve a descargar aunque exista")
    ap.add_argument("--destino", default=str(DESTINO))
    args = ap.parse_args()

    if not MAPA.exists():
        print(f"No se encontró el mapa de documentos en {MAPA}", file=sys.stderr)
        return 1

    docs = json.loads(MAPA.read_text(encoding="utf-8")).get("documents", {})
    destino = Path(args.destino)
    destino.mkdir(parents=True, exist_ok=True)

    bajados = saltados = fallidos = 0
    for nombre, url in sorted(docs.items()):
        # el sistema de archivos guarda los nombres con tilde en NFD
        archivo = destino / unicodedata.normalize("NFD", nombre)
        if archivo.exists() and not args.forzar:
            print(f"  = ya está  {nombre}")
            saltados += 1
            continue
        try:
            print(f"  ↓ bajando  {nombre}")
            with urllib.request.urlopen(url, timeout=60) as res:
                datos = res.read()
            if len(datos) < 1000:
                raise ValueError(f"respuesta demasiado pequeña ({len(datos)} bytes)")
            archivo.write_bytes(datos)
            print(f"             {len(datos) // 1024} KB")
            bajados += 1
        except (urllib.error.URLError, urllib.error.HTTPError, ValueError, TimeoutError) as exc:
            print(f"  ! falló    {nombre}: {exc}", file=sys.stderr)
            fallidos += 1

    print(f"\nDescargados: {bajados} | ya presentes: {saltados} | fallidos: {fallidos}")
    if fallidos:
        print("Los enlaces pueden haber cambiado: revísalos en https://www.icfes.gov.co")
    return 1 if fallidos else 0


if __name__ == "__main__":
    raise SystemExit(main())
