#!/usr/bin/env python3
"""Audita el banco de preguntas contra los PDF originales del ICFES.

Verificaciones:
  1. CLAVES: relee la tabla "Respuesta correcta" de cada cuadernillo y compara
     la clave de cada pregunta con la del JSON.
  2. FIDELIDAD: comprueba que el enunciado, las opciones y el estímulo
     aparezcan literalmente en el texto extraído del PDF.
  3. FIGURAS: que cada figura referenciada exista y tenga contenido real.
  4. COBERTURA: preguntas esperadas vs. extraídas.

Uso:  .venv/bin/python tools/audit_bank.py
"""
from __future__ import annotations

import json
import re
import sys
import unicodedata
from pathlib import Path

import pdfplumber

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "work" / "data"
DOCS = ROOT / "documentos"
EXTRACT = ROOT / "work" / "extract"
FIGURES = ROOT / "site" / "assets" / "figures"

# Archivo JSON -> PDF del cuadernillo + página (1-based) donde está la tabla de respuestas
SOURCES = {
    "lectura_critica": ("01_02_Cuadernillo_de_preguntas_Lectura_Critica-_Saber-Pro.pdf", 18),
    "razonamiento_cuantitativo": ("02_02_Cuadernillo_de_preguntas_razonamiento_cuantitativo_saber_pro_2018.pdf", 15),
    "competencias_ciudadanas": ("03_02_Cuadernillo_de_preguntas_competencias_ciudadanas_Saber_Pro_2018.pdf", 13),
    "ingles": ("27-septiembre-ingles-saber-pro-2024.pdf", 11),
    "pensamiento_cientifico_2026": ("20-mayo-cuadernillo-pensamiento-cientifico-saber-pro-2026.pdf", 29),
    "diseno_software": (
        "14_02_diseno_software_Cuadernillo_de_preguntas_diseno_de_software_saber_pro_2018.pdf", 15),
    "formulacion_proyectos": (
        "20_02_Cuadernillo_de_preguntas-formulacion_de_proyectos_de_ingenieria_Saber_Pro_2018.pdf", 15),
}

# Archivos de ejemplos explicados: (pdf fuente, página donde empieza/está la clave)
EJEMPLOS = {
    "lectura_critica_ejemplos": ("Ejemplos_de_preguntas_explicadas_lectura_critica_saber_pro_2019.pdf", 1),
    "razonamiento_cuantitativo_ejemplos": ("Ejemplos_de_preguntas_explicadas_razonamiento_cuantitativo_saber_pro_2019.pdf", 1),
    "competencias_ciudadanas_ejemplos": ("Ejemplos_de_preguntas_explicadas_competencias_ciudadanas_saber_pro_2019.pdf", 1),
    "diseno_software_ejemplos": ("Preguntas_explicadas_Diseno_de_software_Saber_Pro.pdf", 1),
    "formulacion_proyectos_ejemplos": ("Preguntas_explicadas_Formulacion_de_proyectos_de_ingenieria_Saber_Pro.pdf", 1),
    "pensamiento_cientifico_ejemplos": ("Preguntas_explicadas_Pensamiento_científico_Saber_Pro.pdf", 1),
}

EXPECTED_COUNTS = {
    "lectura_critica": 26,
    "razonamiento_cuantitativo": 25,
    "competencias_ciudadanas": 25,
    "ingles": 25,
    "pensamiento_cientifico_2026": 24,
    "diseno_software": 25,
    "formulacion_proyectos": 22,
}


def resolve_doc(pdf_name: str) -> Path | None:
    """Devuelve la ruta real del PDF.

    Los nombres con tildes están guardados en NFD en el sistema de archivos,
    mientras que el JSON los escribe en NFC: sin normalizar, `documentos/X.pdf`
    no existe y la verificación se saltaría en silencio.
    """
    directo = DOCS / pdf_name
    if directo.exists():
        return directo
    for forma in ("NFC", "NFD"):
        cand = DOCS / unicodedata.normalize(forma, pdf_name)
        if cand.exists():
            return cand
    objetivo = unicodedata.normalize("NFC", pdf_name)
    for f in DOCS.iterdir():
        if unicodedata.normalize("NFC", f.name) == objetivo:
            return f
    return None


def norm(text: str) -> str:
    """Normaliza para comparar: sin tildes, sin espacios raros, minúsculas."""
    t = unicodedata.normalize("NFKD", str(text or ""))
    t = "".join(c for c in t if not unicodedata.combining(c))
    t = t.replace("\u2019", "'").replace("\u2018", "'")
    t = t.replace("\u201c", '"').replace("\u201d", '"')
    t = t.replace("\u2013", "-").replace("\u2014", "-").replace("\u2212", "-")
    t = re.sub(r"\s+", " ", t)
    return t.strip().lower()


def read_key_table(pdf_name: str, start_page: int) -> dict[int, str]:
    """Lee las claves desde las tablas 'Posición / Respuesta correcta'.

    Método independiente del que se usó al extraer el banco: en lugar de
    confiar en `extract_tables`, se leen las palabras con sus coordenadas y se
    empareja cada número de posición con la letra A–H que está a su derecha y
    a la misma altura. Así la verificación no repite el mismo sesgo.
    """
    path = resolve_doc(pdf_name)
    keys: dict[int, str] = {}
    if path is None:
        return keys

    with pdfplumber.open(path) as pdf:
        for pno in range(start_page - 1, len(pdf.pages)):
            page = pdf.pages[pno]
            words = page.extract_words(use_text_flow=False, keep_blank_chars=False)

            numbers = []
            letters = []
            for w in words:
                t = w["text"].strip()
                if re.fullmatch(r"\d{1,3}", t):
                    numbers.append((float(w["top"]), float(w["x0"]), int(t)))
                elif re.fullmatch(r"[A-H]", t):
                    letters.append((float(w["top"]), float(w["x0"]), t))

            if not numbers or not letters:
                continue

            for top_n, x_n, num in numbers:
                # letra a la derecha del número y a la misma altura (±4 pt)
                candidates = [
                    (x_l, tok)
                    for top_l, x_l, tok in letters
                    if abs(top_l - top_n) <= 4.0 and x_l > x_n
                ]
                if not candidates:
                    continue
                candidates.sort(key=lambda c: c[0])
                keys.setdefault(num, candidates[0][1])
    return keys


def read_stated_keys(pdf_name: str) -> dict[int, str]:
    """Lee las claves declaradas en los documentos de "preguntas explicadas".

    Cada familia de documentos las anuncia distinto, así que se usan dos
    lecturas complementarias:

    1. "Opción de respuesta válida: X" — una por pregunta. Es el anclaje
       preferido porque no admite confusión con los distractores.
    2. "Respuesta correcta: X" (a veces "... para la descripción 4: X"),
       con la salvedad de que en minúscula puede ser parte de una frase
       explicativa; por eso se exige que el anuncio termine en dos puntos.

    Las claves se numeran en orden de aparición (1, 2, 3...).
    """
    path = resolve_doc(pdf_name)
    if path is None:
        return {}

    with pdfplumber.open(path) as pdf:
        texto = "\n".join((p.extract_text() or "") for p in pdf.pages)

    # 1) anclaje fuerte
    validas = re.findall(r"[Oo]pci[oó]n\s+de\s+respuesta\s+v[aá]lida\s*:\s*([A-H])\b", texto)
    if validas:
        return {i: k.upper() for i, k in enumerate(validas, start=1)}

    # 2) anclaje por "Respuesta correcta:" al final del anuncio
    correctas = re.findall(
        r"Respuesta\s+correcta(?:\s+para\s+[^:\n]{0,40})?\s*:\s*([A-H])\b",
        texto,
    )
    return {i: k.upper() for i, k in enumerate(correctas, start=1)}


def load_extract_text(json_name: str) -> str:
    """Texto completo del PDF fuente, según el nombre guardado en el JSON."""
    d = json.loads((DATA / json_name).read_text(encoding="utf-8"))
    pdf_name = d.get("source_pdf", "")
    folder = EXTRACT / Path(pdf_name).stem
    raw = folder / "raw.txt"
    if not raw.exists():
        return ""
    return norm(raw.read_text(encoding="utf-8"))


def main() -> int:
    problems: list[str] = []
    warnings: list[str] = []
    summary: list[tuple[str, int, int, int]] = []

    for json_name, (pdf_name, key_page) in list(SOURCES.items()) + list(EJEMPLOS.items()):
        path = DATA / f"{json_name}.json"
        if not path.exists():
            problems.append(f"{json_name}: falta el archivo JSON")
            continue
        data = json.loads(path.read_text(encoding="utf-8"))
        questions = data.get("questions", [])
        if resolve_doc(pdf_name) is None:
            problems.append(f"{json_name}: no se encontró el PDF fuente {pdf_name!r}")
            continue

        source_text = load_extract_text(f"{json_name}.json")
        es_ejemplos = json_name in EJEMPLOS
        pdf_keys = read_stated_keys(pdf_name) if es_ejemplos else read_key_table(pdf_name, key_page)

        n_key_ok = n_key_bad = n_key_missing = 0
        n_text_ok = n_text_missing = 0

        for q in questions:
            num = q.get("number")
            correct = q.get("correct")

            # --- 1. clave contra el PDF ---
            if num in pdf_keys:
                if pdf_keys[num] == correct:
                    n_key_ok += 1
                else:
                    n_key_bad += 1
                    problems.append(
                        f"{json_name} q{num}: clave JSON={correct} pero el PDF dice {pdf_keys[num]}"
                    )
            else:
                n_key_missing += 1
                warnings.append(f"{json_name} q{num}: no se pudo leer la clave del PDF")

            # --- 2. fidelidad del texto ---
            if source_text:
                chunks = [q.get("stem", "")]
                chunks += [o.get("text", "") for o in q.get("options", [])]
                for chunk in chunks:
                    c = norm(chunk)
                    if len(c) < 12:
                        continue
                    # se compara por una ventana interna para tolerar cortes de línea
                    probe = c[:70] if len(c) > 70 else c
                    if probe in source_text:
                        n_text_ok += 1
                    else:
                        n_text_missing += 1
                        if n_text_missing <= 5:
                            warnings.append(
                                f"{json_name} q{num}: fragmento no hallado literalmente: {probe[:60]!r}"
                            )

            # --- 3. figuras ---
            fig = q.get("figure")
            if fig:
                fp = ROOT / "site" / "assets" / fig
                if not fp.exists():
                    problems.append(f"{json_name} q{num}: figura inexistente {fig}")
                elif fp.stat().st_size < 800:
                    warnings.append(f"{json_name} q{num}: figura sospechosamente pequeña ({fp.stat().st_size} B)")

        expected = EXPECTED_COUNTS.get(json_name)
        if expected is not None and len(questions) != expected:
            problems.append(
                f"{json_name}: se esperaban {expected} preguntas y hay {len(questions)}"
            )

        summary.append((json_name, len(questions), n_key_ok, n_key_bad))

    # --- 4. figuras huérfanas ---
    used = set()
    for json_name in list(SOURCES) + list(EJEMPLOS):
        p = DATA / f"{json_name}.json"
        if not p.exists():
            continue
        for q in json.loads(p.read_text(encoding="utf-8")).get("questions", []):
            if q.get("figure"):
                used.add(Path(q["figure"]).name)
    if FIGURES.exists():
        for f in sorted(FIGURES.glob("*.png")):
            if f.name not in used:
                warnings.append(f"figura no usada por ninguna pregunta: {f.name}")

    # --- informe ---
    print("\nAUDITORÍA DEL BANCO DE PREGUNTAS")
    print("=" * 74)
    print(f"{'módulo':<32}{'pregs':>7}{'claves OK':>11}{'claves MAL':>12}")
    print("-" * 74)
    total_q = total_ok = total_bad = 0
    for name, nq, ok, bad in summary:
        print(f"{name:<32}{nq:>7}{ok:>11}{bad:>12}")
        total_q += nq
        total_ok += ok
        total_bad += bad
    print("-" * 74)
    print(f"{'TOTAL':<32}{total_q:>7}{total_ok:>11}{total_bad:>12}")

    print(f"\nClaves verificadas contra el PDF: {total_ok}/{total_q}")
    print(f"Discrepancias de clave: {total_bad}")

    if warnings:
        print(f"\nAdvertencias ({len(warnings)}):")
        for w in warnings[:25]:
            print("  ~ " + w)
        if len(warnings) > 25:
            print(f"  ... y {len(warnings) - 25} más")

    if problems:
        print(f"\nPROBLEMAS ({len(problems)}):")
        for p in problems:
            print("  ! " + p)
        return 1

    print("\nSin problemas: claves, textos y figuras consistentes.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
