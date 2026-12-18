#!/usr/bin/env python3
"""Detecta opciones con textos presumiblemente mal alineados respecto al PDF.

Por qué hace falta: cuando las opciones son notación matemática o fragmentos muy
cortos, la extracción de texto puede devolver los pedazos en un orden distinto
al visual. El resultado es que los textos de A, B, C y D quedan corridos aunque
la clave (leída de la tabla oficial) siga siendo la misma letra.

Método (dos señales, se revisan a mano las que disparen):
  1. ORDEN GLOBAL: se concatenan los textos de las opciones de una pregunta en
     orden A,B,C,... y se busca esa cadena en el texto normalizado del PDF. Si no
     aparece, el orden del PDF podría ser otro.
  2. OPCIONES SOSPECHOSAS: textos muy cortos, fragmentos que empiezan o terminan
     en símbolos sueltos, o que consisten solo en notación (números, letras
     griegas, paréntesis, operadores). Son justo las que se desalinean.

Uso:  .venv/bin/python tools/check_option_order.py
"""
from __future__ import annotations

import json
import re
import sys
import unicodedata
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "work" / "data"
EXTRACT = ROOT / "work" / "extract"

TARGETS = [
    "lectura_critica",
    "razonamiento_cuantitativo",
    "competencias_ciudadanas",
    "ingles",
    "pensamiento_cientifico_2026",
    "diseno_software",
    "formulacion_proyectos",
]

# texto que es casi todo notación matemática
NOTATION = re.compile(r"^[\w\s\d.,;:()\[\]{}+\-*/=<>^πΔ≈×÷|'\"°%]{0,24}$")


def norm(text: str) -> str:
    t = unicodedata.normalize("NFKD", str(text or ""))
    t = "".join(c for c in t if not unicodedata.combining(c))
    t = t.replace("\u2019", "'").replace("\u201c", '"').replace("\u201d", '"')
    t = re.sub(r"[\s\u00a0]+", " ", t)
    return t.strip().lower()


def es_sospechosa(texto: str) -> bool:
    t = texto.strip()
    if len(t) < 12:
        return True
    letras = sum(1 for c in t if c.isalpha())
    if letras / max(1, len(t)) < 0.45:
        return True
    if NOTATION.match(t) and letras < 14:
        return True
    return False


def main() -> int:
    total_orden = 0
    total_sosp = 0

    for module in TARGETS:
        path = DATA / f"{module}.json"
        if not path.exists():
            continue
        data = json.loads(path.read_text(encoding="utf-8"))
        raw = EXTRACT / Path(data.get("source_pdf", "")).stem / "raw.txt"
        pdf_text = norm(raw.read_text(encoding="utf-8")) if raw.exists() else ""

        desorden = []
        sospechosas = []
        for q in data.get("questions", []):
            opts = q.get("options") or []
            if pdf_text:
                concat = norm(" ".join(o["text"] for o in opts))
                if len(concat) > 40 and concat not in pdf_text:
                    desorden.append(q["number"])
            malas = [o["key"] for o in opts if es_sospechosa(o["text"])]
            if malas:
                sospechosas.append((q["number"], malas))

        print(f"\n=== {module}")
        print(f"    concatenación de opciones no hallada en el PDF: "
              f"{len(desorden)}" + (f" -> q{desorden[:14]}" if desorden else ""))
        print(f"    preguntas con opciones cortas/notación: {len(sospechosas)}"
              + (f" -> {sospechosas[:10]}" if sospechosas else ""))
        total_orden += len(desorden)
        total_sosp += len(sospechosas)

    print("\n" + "=" * 70)
    print(f"Preguntas con concatenación no hallada: {total_orden}")
    print(f"Preguntas con opciones sospechosas: {total_sosp}")
    print("\nLas de 'concatenación no hallada' son las candidatas reales a tener las")
    print("opciones barajadas: revísalas contra la página renderizada del PDF con")
    print("tools/render_pages.py y la herramienta de lectura de imágenes.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
