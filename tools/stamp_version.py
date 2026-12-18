#!/usr/bin/env python3
"""Genera site/version.json: la marca de la compilación publicada."""
from __future__ import annotations

import argparse
import hashlib
import json
import sys
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SITE = ROOT / "site"
SALIDA = SITE / "version.json"

VIGILADOS = [
    "index.html",
    "assets/css/styles.css",
    "assets/js/audio.js",
    "assets/js/store.js",
    "assets/js/bank.js",
    "assets/js/scoring.js",
    "assets/js/ui.js",
    "assets/js/essay_analyzer.js",
    "assets/js/runner.js",
    "assets/js/modes/practice.js",
    "assets/js/modes/exam.js",
    "assets/js/modes/essay.js",
    "assets/js/app.js",
]


def hash_archivo(ruta: Path) -> str:
    return hashlib.sha256(ruta.read_bytes()).hexdigest()[:12]


def leer_contador() -> int:
    if not SALIDA.exists():
        return 0
    try:
        return int(json.loads(SALIDA.read_text(encoding="utf-8")).get("build", 0))
    except (ValueError, TypeError, json.JSONDecodeError):
        return 0


def calcular() -> dict:
    archivos = {}
    for rel in VIGILADOS:
        p = SITE / rel
        archivos[rel] = hash_archivo(p) if p.exists() else "ausente"

    return {
        "build": leer_contador() + 1,
        "generado": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "archivos": archivos,
    }


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--check", action="store_true",
                    help="no escribe; falla si version.json no refleja el contenido actual")
    args = ap.parse_args()

    previo = json.loads(SALIDA.read_text(encoding="utf-8")) if SALIDA.exists() else None
    actual = calcular()

    if previo and previo.get("archivos") == actual["archivos"] and not args.check:
        print(f"site/version.json sin cambios (build {previo.get('build')})")
        return 0

    if args.check:
        if not SALIDA.exists():
            print("Falta site/version.json. Ejecuta: python3 tools/stamp_version.py",
                  file=sys.stderr)
            return 1
        previo = json.loads(SALIDA.read_text(encoding="utf-8"))
        if previo.get("archivos") != actual["archivos"]:
            cambiados = [k for k in actual["archivos"]
                         if previo.get("archivos", {}).get(k) != actual["archivos"][k]]
            print("version.json está desactualizado. Archivos cambiados:", file=sys.stderr)
            for c in cambiados:
                print("  -", c, file=sys.stderr)
            print("Ejecuta: python3 tools/stamp_version.py", file=sys.stderr)
            return 1
        print(f"version.json al día (build {previo.get('build')}, generado {previo.get('generado')})")
        return 0

    SALIDA.write_text(json.dumps(actual, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"site/version.json -> build {actual['build']} · generado {actual['generado']}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
