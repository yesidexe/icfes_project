#!/usr/bin/env python3
"""Detecta preguntas que probablemente necesitan una imagen y no la tienen."""
from __future__ import annotations

import json
import re
import unicodedata
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "work" / "data"
EXTRACT = ROOT / "work" / "extract"
FIGURES = ROOT / "site" / "assets" / "figures"

SENALES = [
    r"\bgr[áa]fic[ao]s?\b", r"\bfigura\b", r"\bdiagrama\b", r"\bimagen\b",
    r"\bilustraci[óo]n\b", r"\bafiche\b", r"\bhistorieta\b", r"\bcaricatura\b",
    r"\besquema\b", r"\bmapa\b", r"\bplano\b", r"\bcuadro\b", r"\bdibujo\b",
    r"\bmodelo de casos de uso\b", r"\bdiagrama de\b", r"\btabla\b",
    r"\b[áa]rbol\s+(?:binario|geneal[óo]gico|de decisi[óo]n|sint[áa]ctico|de derivaci[óo]n)\b",
    r"\bcircuito\b", r"\bespectro\b", r"\bdispersi[óo]n\b",
]
RE_SENALES = re.compile("|".join(SENALES), re.I)
RE_VER_IMAGEN = re.compile(r"ver (?:la )?(?:el )?(?:gr[áa]fic|figura|diagrama|imagen|modelo)", re.I)


def es_tabla_texto(texto: str) -> bool:
    lineas = [l for l in texto.split("\n") if l.strip()]
    if len(lineas) < 3:
        return False
    multi = sum(1 for l in lineas if re.search(r"\S\s{2,}\S", l))
    return multi / len(lineas) >= 0.5


def norm(t: str) -> str:
    t = unicodedata.normalize("NFKD", str(t or ""))
    t = "".join(c for c in t if not unicodedata.combining(c))
    return re.sub(r"\s+", " ", t).lower().strip()


def main() -> int:
    sospechosas: list[tuple[str, int, str]] = []
    con_figura = 0
    total = 0

    for path in sorted(DATA.glob("*.json")):
        data = json.loads(path.read_text(encoding="utf-8"))
        qs = data.get("questions")
        if not qs:
            continue
        raw = EXTRACT / Path(data.get("source_pdf", "")).stem / "raw.txt"
        pdf_text = norm(raw.read_text(encoding="utf-8")) if raw.exists() else ""

        for q in qs:
            total += 1
            for field in ("figure", "original_figure"):
                fig = q.get(field)
                if fig and not (FIGURES / Path(fig).name).exists():
                    sospechosas.append((path.name, q["number"], f"{field} declarada pero el archivo no existe: {fig}"))

            texto = " ".join([
                q.get("stem") or "",
                q.get("stimulus") or "",
                " ".join(o.get("text") or "" for o in q.get("options") or []),
            ])
            tiene_figura = bool(q.get("figure"))
            if tiene_figura:
                con_figura += 1
                continue

            if not RE_SENALES.search(texto):
                continue
            if RE_VER_IMAGEN.search(texto):
                sospechosas.append((path.name, q["number"], "las opciones remiten a una imagen adjunta y no hay figura"))
                continue
            if es_tabla_texto(q.get("stimulus") or ""):
                continue
            cuerpo = norm((q.get("stimulus") or "") + " " + (q.get("stem") or ""))
            if pdf_text and len(cuerpo) > 40 and cuerpo[:80] in pdf_text:
                continue
            if not pdf_text and (len(q.get("stimulus") or "") > 40 or q.get("stimulus_type") == "tabla"):
                continue
            sospechosas.append((path.name, q["number"], "menciona material visual pero no tiene figura"))

    print(f"Preguntas revisadas: {total} | con figura: {con_figura} | sin figura: {total - con_figura}")
    print(f"Posibles problemas: {len(sospechosas)}\n")
    if sospechosas:
        for archivo, num, motivo in sospechosas:
            print(f"  ! {archivo} q{num}: {motivo}")
    else:
        print("Ninguna pregunta menciona material visual sin tener su imagen.")
    return 1 if sospechosas else 0


if __name__ == "__main__":
    raise SystemExit(main())
