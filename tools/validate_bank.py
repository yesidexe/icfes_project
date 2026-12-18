#!/usr/bin/env python3
"""Valida archivos JSON del banco de preguntas contra work/SPEC.md."""
from __future__ import annotations

import json
import sys
from pathlib import Path

MODULES = {
    "lectura_critica": "Lectura crítica",
    "razonamiento_cuantitativo": "Razonamiento cuantitativo",
    "competencias_ciudadanas": "Competencias ciudadanas",
    "comunicacion_escrita": "Comunicación escrita",
    "ingles": "Inglés",
    "pensamiento_cientifico": "Pensamiento científico",
    "diseno_software": "Diseño de software",
    "formulacion_proyectos": "Formulación de proyectos de ingeniería",
}
KINDS = {"cuadernillo", "ejemplos_explicados"}
STIMULUS_TYPES = {
    "texto", "tabla", "grafico", "caso", "aviso", "afiche", "historieta",
    "mapa", "", "conversacion", "anuncio", "carta", "articulo",
}


def check_levels(data: dict) -> list[str]:
    """Valida work/data/niveles.json (escala oficial 0-300 del ICFES)."""
    errs: list[str] = []
    mods = data.get("modules")
    if not isinstance(mods, list) or not mods:
        return ["niveles: 'modules' vacío o no es lista"]
    for m in mods:
        tag = f"niveles/{m.get('module_id')}"
        if m.get("module_id") not in MODULES:
            errs.append(f"{tag}: module_id desconocido")
        levels = m.get("levels")
        if not isinstance(levels, list) or not levels:
            errs.append(f"{tag}: sin niveles")
            continue
        ordered = sorted(levels, key=lambda l: l.get("min", -1))
        for i, l in enumerate(ordered):
            for f in ("level", "min", "max"):
                if not isinstance(l.get(f), int):
                    errs.append(f"{tag}: nivel {l.get('level')} sin '{f}' entero")
            if isinstance(l.get("min"), int) and isinstance(l.get("max"), int) and l["min"] > l["max"]:
                errs.append(f"{tag}: nivel {l.get('level')} con min > max")
            if i and isinstance(l.get("min"), int) and isinstance(ordered[i - 1].get("max"), int):
                if l["min"] != ordered[i - 1]["max"] + 1:
                    errs.append(
                        f"{tag}: hueco o solape entre nivel {ordered[i-1].get('level')} "
                        f"({ordered[i-1].get('max')}) y nivel {l.get('level')} ({l.get('min')})"
                    )
        if ordered and ordered[0].get("min") != 0:
            errs.append(f"{tag}: la escala debe empezar en 0")
        if ordered and ordered[-1].get("max") != 300:
            errs.append(f"{tag}: la escala debe terminar en 300")
    return errs


def check_documentos(data: dict) -> list[str]:
    """Valida site/data/documentos.json (enlaces oficiales a los PDF)."""
    errs: list[str] = []
    docs = data.get("documents") or {}
    if len(docs) < 20:
        errs.append(f"documentos: solo {len(docs)} enlaces, se esperaban 24")
    for nombre, url in docs.items():
        if not isinstance(url, str) or not url.startswith("https://"):
            errs.append(f"documentos/{nombre}: la URL no es https")
        elif not url.startswith("https://www.icfes.gov.co/"):
            errs.append(f"documentos/{nombre}: la URL no es del ICFES")
        elif not url.lower().endswith(".pdf"):
            errs.append(f"documentos/{nombre}: la URL no termina en .pdf")
        if not nombre.lower().endswith(".pdf"):
            errs.append(f"documentos: la clave {nombre!r} no es un nombre de PDF")
    return errs


def check_resources(data: list) -> list[str]:
    """Valida site/data/resources.json."""
    errs: list[str] = []
    if len(data) < 20:
        errs.append(f"resources: solo {len(data)} elementos")
    for item in data:
        rid = item.get("id") or item.get("filename") or "?"
        url = item.get("pdf_url") or ""
        if not url.startswith("https://www.icfes.gov.co/"):
            errs.append(f"resources/{rid}: pdf_url no es del ICFES")
        try:
            url.encode("ascii")
        except UnicodeEncodeError:
            errs.append(f"resources/{rid}: pdf_url contiene caracteres no ASCII sin codificar")
    return errs


def check_essays(data: dict) -> list[str]:
    """Valida work/data/comunicacion_escrita.json (producción textual)."""
    errs: list[str] = []
    prompts = data.get("prompts")
    if not isinstance(prompts, list) or not prompts:
        errs.append("escritura: 'prompts' vacío o no es lista")
    else:
        for p in prompts:
            tag = f"escritura/{p.get('id') or p.get('number')}"
            if not (p.get("question") or "").strip():
                errs.append(f"{tag}: sin pregunta")
            if not (p.get("situation") or "").strip():
                errs.append(f"{tag}: sin situación")
    rubric = data.get("rubric")
    if not isinstance(rubric, list) or not rubric:
        errs.append("escritura: 'rubric' vacía o no es lista")
    else:
        for c in rubric:
            if not (c.get("criterion") or "").strip():
                errs.append("escritura: criterio sin nombre")
            if not isinstance(c.get("levels"), list) or not c["levels"]:
                errs.append(f"escritura: criterio {c.get('criterion')!r} sin niveles")
    return errs


def check(path: Path) -> list[str]:
    errs: list[str] = []
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except Exception as exc:
        return [f"JSON inválido: {exc}"]

    if isinstance(data, list) and path.name == "resources.json":
        return check_resources(data)

    if not isinstance(data, dict):
        return ["el archivo debe contener un objeto JSON"]

    if isinstance(data.get("modules"), list):
        return check_levels(data)
    if isinstance(data.get("documents"), dict):
        return check_documentos(data)
    if data.get("kind") == "produccion_textual" or "prompts" in data:
        return check_essays(data)

    mid = data.get("module_id")
    if mid not in MODULES:
        errs.append(f"module_id inválido: {mid!r}")
    if data.get("module_name") != MODULES.get(mid):
        errs.append(f"module_name no corresponde a {mid!r}: {data.get('module_name')!r}")
    if not data.get("source_pdf"):
        errs.append("falta source_pdf")
    if data.get("kind") not in KINDS:
        errs.append(f"kind inválido: {data.get('kind')!r}")

    qs = data.get("questions")
    if not isinstance(qs, list) or not qs:
        return errs + ["questions vacío o no es lista"]

    seen: set[int] = set()
    for q in qs:
        n = q.get("number")
        tag = f"q{n}"
        if not isinstance(n, int):
            errs.append(f"{tag}: number no es entero")
            continue
        if n in seen:
            errs.append(f"{tag}: número duplicado")
        seen.add(n)

        stem = (q.get("stem") or "").strip()
        if len(stem) < 8:
            errs.append(f"{tag}: stem vacío o demasiado corto")

        opts = q.get("options")
        if not isinstance(opts, list) or len(opts) < 2:
            errs.append(f"{tag}: options debe tener >= 2 elementos")
            continue
        keys = [o.get("key") for o in opts]
        if len(set(keys)) != len(keys):
            errs.append(f"{tag}: claves de opción duplicadas {keys}")
        for o in opts:
            if not (o.get("text") or "").strip():
                errs.append(f"{tag}: opción {o.get('key')} sin texto")

        correct = q.get("correct")
        if correct is not None and correct not in keys:
            errs.append(f"{tag}: correct={correct!r} no está entre las opciones {keys}")

        fb = q.get("option_feedback")
        if fb is not None:
            if not isinstance(fb, dict):
                errs.append(f"{tag}: option_feedback debe ser objeto")
            else:
                for k in fb:
                    if k not in keys:
                        errs.append(f"{tag}: option_feedback tiene clave {k!r} inexistente")

        if q.get("stimulus_type") not in STIMULUS_TYPES:
            errs.append(f"{tag}: stimulus_type inesperado {q.get('stimulus_type')!r}")

        for fig_field in ("figure", "original_figure"):
            fig = q.get(fig_field)
            if fig:
                if not isinstance(fig, str) or not fig.startswith("figures/"):
                    errs.append(f"{tag}: {fig_field} debe ser 'figures/...' -> {fig!r}")
                if not fig.endswith(".png"):
                    errs.append(f"{tag}: {fig_field} debe ser .png -> {fig!r}")

        tip = q.get("concept_tip")
        if tip is not None:
            if not isinstance(tip, dict) or not (tip.get("title") or "").strip() or not (tip.get("body") or "").strip():
                errs.append(f"{tag}: concept_tip debe incluir title y body")
    return errs


def main() -> int:
    root = Path(__file__).resolve().parent.parent
    paths = [Path(p) for p in sys.argv[1:]]
    if not paths:
        paths = sorted((root / "work" / "data").glob("*.json"))
        for extra in (root / "site" / "data" / "documentos.json", root / "site" / "data" / "resources.json"):
            if extra.exists():
                paths.append(extra)
    total_q = 0
    total_err = 0
    for p in paths:
        errs = check(p)
        data = {}
        try:
            data = json.loads(p.read_text(encoding="utf-8"))
        except Exception:
            pass
        nq = len(data.get("questions", []) or []) if isinstance(data, dict) else 0
        total_q += nq
        total_err += len(errs)
        status = "OK  " if not errs else "FAIL"
        print(f"[{status}] {p.name}  ({nq} preguntas)")
        for e in errs:
            print(f"        - {e}")
    print(f"\nTotal: {total_q} preguntas, {total_err} errores")
    return 0 if total_err == 0 else 1


if __name__ == "__main__":
    raise SystemExit(main())
