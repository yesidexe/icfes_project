#!/usr/bin/env python3
"""Servidor local Dual-Mode para Criterio (Simulador no oficial Saber Pro).

Sirve los archivos estáticos de `site/` y provee persistencia opcional en SQLite
(`work/simulacro.db` con WAL habilitado, ignorado por Git), analíticas agregadas,
diagnóstico estructural de ensayos y proxy opcional BYOK hacia Gemini o DeepSeek.
"""
from __future__ import annotations

import gzip
import http.server
import json
import mimetypes
import os
import re
import socketserver
import sqlite3
import sys
import threading
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parent
SITE_DIR = ROOT / "site"
SITE_DATA_DIR = SITE_DIR / "data"
DB_PATH = Path(os.environ.get("CRITERIO_DB_PATH", str(ROOT / "work" / "simulacro.db")))
PORT = int(os.environ.get("PORT", "8000"))
DB_LOCK = threading.RLock()


def load_question_count() -> int:
    total = 0
    if SITE_DATA_DIR.exists():
        for p in SITE_DATA_DIR.glob("*.json"):
            try:
                data = json.loads(p.read_text(encoding="utf-8"))
                if isinstance(data, dict) and isinstance(data.get("questions"), list):
                    total += len(data["questions"])
            except Exception:
                pass
    return total


QUESTION_COUNT = load_question_count()


def get_conn() -> sqlite3.Connection:
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(DB_PATH, timeout=10.0)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL")
    conn.execute("PRAGMA synchronous=NORMAL")
    conn.execute("PRAGMA busy_timeout=5000")
    return conn


def init_db() -> None:
    with DB_LOCK, get_conn() as conn:
        conn.execute("""
            CREATE TABLE IF NOT EXISTS question_stats (
                qid TEXT PRIMARY KEY,
                attempts INTEGER NOT NULL DEFAULT 0,
                correct_count INTEGER NOT NULL DEFAULT 0,
                recent_json TEXT NOT NULL DEFAULT '[]',
                first_result TEXT,
                last_seen_ms INTEGER NOT NULL DEFAULT 0,
                mastered INTEGER NOT NULL DEFAULT 0
            )
        """)
        conn.execute("""
            CREATE TABLE IF NOT EXISTS sessions (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                mode TEXT NOT NULL,
                module_ids_json TEXT NOT NULL,
                score REAL NOT NULL,
                correct_count INTEGER NOT NULL,
                total_questions INTEGER NOT NULL,
                elapsed_seconds INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL
            )
        """)
        conn.execute("""
            CREATE TABLE IF NOT EXISTS essays (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                prompt_id TEXT NOT NULL,
                topic TEXT NOT NULL,
                question TEXT NOT NULL DEFAULT '',
                essay_text TEXT NOT NULL,
                word_count INTEGER NOT NULL DEFAULT 0,
                rubric_json TEXT NOT NULL DEFAULT '{}',
                rubric_summary TEXT NOT NULL DEFAULT '',
                analysis_json TEXT NOT NULL DEFAULT '{}',
                seconds_spent INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL
            )
        """)
        conn.execute("CREATE INDEX IF NOT EXISTS idx_qstats_mastered ON question_stats(mastered)")
        conn.execute("CREATE INDEX IF NOT EXISTS idx_sessions_created ON sessions(created_at)")
        conn.commit()


def icfes_level_for(score_300: int) -> tuple[int, str]:
    if score_300 >= 200:
        return 4, "Nivel 4 (200–300)"
    if score_300 >= 160:
        return 3, "Nivel 3 (160–199)"
    if score_300 >= 126:
        return 2, "Nivel 2 (126–159)"
    return 1, "Nivel 1 (0–125)"


def analyze_essay_text(text: str, prompt_question: str = "") -> dict[str, Any]:
    """Analizador heurístico determinista alineado con los 4 criterios del ICFES."""
    clean = (text or "").strip()
    words = [w for w in re.findall(r"[A-Za-zÁÉÍÓÚÜÑáéíóúüñ0-9]+", clean)]
    word_count = len(words)
    paragraphs = [p.strip() for p in re.split(r"\n\s*\n+", clean) if p.strip()]
    if len(paragraphs) <= 1 and "\n" in clean:
        paragraphs = [p.strip() for p in clean.splitlines() if p.strip()]
    sentences = [s.strip() for s in re.split(r"[.!?]+", clean) if s.strip()]

    lower = clean.lower()

    stance_patterns = [
        r"\bestoy de acuerdo\b", r"\bno estoy de acuerdo\b", r"\ben contra\b",
        r"\ba favor\b", r"\bconsidero que\b", r"\bsostengo que\b",
        r"\bopino que\b", r"\bmi postura\b", r"\bdesde mi punto de vista\b",
        r"\bse debe\b", r"\bno se debe\b", r"\bresulta necesario\b",
        r"\bconstituye una\b", r"\bes indispensable\b", r"\bes prioritari[oa]\b",
    ]
    has_stance = any(re.search(pat, lower) for pat in stance_patterns)

    arg_connectors = [
        "porque", "puesto que", "ya que", "debido a", "dado que",
        "por lo tanto", "en consecuencia", "sin embargo", "no obstante",
        "por un lado", "por otro lado", "además", "en primer lugar",
        "en conclusión", "finalmente", "por ejemplo", "así mismo", "asimismo",
        "aunque", "si bien", "a pesar de",
    ]
    found_connectors = [c for c in arg_connectors if re.search(r"\b" + re.escape(c) + r"\b", lower)]

    counter_patterns = [
        r"\bsin embargo\b", r"\bno obstante\b", r"\baunque\b",
        r"\bsi bien\b", r"\ba pesar de\b", r"\balgunos sectores sostienen\b",
    ]
    has_counter = any(re.search(pat, lower) for pat in counter_patterns)

    evidence_patterns = [
        r"\bpor ejemplo\b", r"\ben el caso de\b", r"\bcomo ocurre\b",
        r"\bdemuestran que\b", r"\bevidencia\b", r"\bdatos\b",
        r"\bestudios\b", r"\b\d{2,4}\s*%?\b",
    ]
    has_evidence = any(re.search(pat, lower) for pat in evidence_patterns)

    has_conclusion = any(
        re.search(r"\b" + re.escape(c) + r"\b", (paragraphs[-1].lower() if paragraphs else lower))
        for c in ("en conclusión", "para concluir", "en síntesis", "en resumen", "por lo tanto", "finalmente", "en definitiva")
    )

    stop = {"para", "como", "sobre", "entre", "esta", "este", "esos", "estas", "sean", "cual", "está", "acuerdo", "colombia", "porque", "cuando", "donde"}
    topic_words = [
        w.lower() for w in re.findall(r"[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]{5,}", prompt_question or "")
        if w.lower() not in stop
    ]
    matched_topic = [w for w in set(topic_words) if w in lower]

    content_words = [w.lower() for w in words if len(w) >= 4 and w.lower() not in stop]
    lexical_diversity = min(100, round((len(set(content_words)) / len(content_words)) * 100)) if content_words else 0
    para_word_counts = [len(re.findall(r"[A-Za-zÁÉÍÓÚÜÑáéíóúüñ0-9]+", p)) for p in paragraphs]
    oversized_para = any(n > 165 for n in para_word_counts)

    repeated_pairs = re.findall(r"\b([a-záéíóúñ]+)\s+\1\b", lower)
    informal = re.findall(r"\b(xq|pq|q|tmb|osea|ps|xd|jajaja)\b", lower)
    avg_sentence_len = round(word_count / max(1, len(sentences)), 1)

    criteria: list[dict[str, Any]] = []
    next_steps: list[str] = []

    # 1. Planteamiento definido
    stance_ok = has_stance and (not topic_words or len(matched_topic) >= 1) and word_count >= 80
    criteria.append({
        "criterion": "Planteamiento definido",
        "status": "logrado" if stance_ok else ("parcial" if has_stance or matched_topic else "por_mejorar"),
        "score": 100 if stance_ok else (55 if (has_stance or matched_topic) else 20),
        "detail": (
            "Tesis explícita y conectada con el eje temático de la pregunta."
            if stance_ok
            else "Declara tu postura desde el primer párrafo («Sostengo que... / Estoy de acuerdo con...») retomando los términos centrales de la pregunta."
        ),
    })
    if not stance_ok:
        next_steps.append("Abre el primer párrafo con una tesis directa que responda a la pregunta central.")

    # 2. Organización del texto
    org_ok = len(paragraphs) >= 3 and has_conclusion and not oversized_para
    org_partial = len(paragraphs) >= 2
    criteria.append({
        "criterion": "Organización del texto",
        "status": "logrado" if org_ok else ("parcial" if org_partial else "por_mejorar"),
        "score": 100 if org_ok else (58 if org_partial else 20),
        "detail": (
            f"Estructura balanceada en {len(paragraphs)} párrafos con marcador explícito de cierre."
            if org_ok
            else (
                "Hay un párrafo demasiado denso (>165 palabras). Divídelo en introducción, argumentos separados y conclusión."
                if oversized_para
                else f"Se detectan {len(paragraphs)} párrafo(s). Separa introducción, 2 párrafos de desarrollo y un cierre con «En conclusión,...»."
            )
        ),
    })
    if not org_ok:
        next_steps.append("Divide el escrito en al menos 4 bloques visibles y cierra el último con «En conclusión,...».")

    # 3. Argumentación
    arg_ok = len(found_connectors) >= 3 and word_count >= 180 and (has_counter or has_evidence)
    arg_partial = len(found_connectors) >= 1 and word_count >= 90
    criteria.append({
        "criterion": "Argumentación",
        "status": "logrado" if arg_ok else ("parcial" if arg_partial else "por_mejorar"),
        "score": 100 if arg_ok else (60 if arg_partial else 22),
        "detail": (
            f"Buen tejido argumentativo: {len(found_connectors)} conectores"
            + (", incluye matiz/contraargumento" if has_counter else "")
            + (" y respaldo con ejemplos." if has_evidence else ".")
            if arg_ok
            else "Usa al menos 3 conectores lógicos, respalda con un caso concreto («por ejemplo...») e introduce un contraargumento («si bien..., sin embargo...»)."
        ),
    })
    if not arg_ok:
        next_steps.append("Añade un párrafo de contraargumento («Aunque algunos sostienen que..., en realidad...») y un ejemplo concreto.")

    # 4. Forma de expresión
    expr_issues = []
    if word_count < 150:
        expr_issues.append(f"extensión corta ({word_count} palabras; meta 250–450)")
    if len(sentences) <= 1 and word_count > 40:
        expr_issues.append("faltan puntos seguidos para separar oraciones")
    if avg_sentence_len > 38:
        expr_issues.append(f"oraciones muy extensas (promedio {avg_sentence_len} palabras)")
    if 0 < lexical_diversity < 45 and word_count >= 120:
        expr_issues.append(f"vocabulario repetitivo ({lexical_diversity}% diversidad)")
    if repeated_pairs:
        expr_issues.append("palabras duplicadas seguidas (" + ", ".join(sorted(set(repeated_pairs))) + ")")
    if informal:
        expr_issues.append("registro informal (" + ", ".join(sorted(set(informal))) + ")")

    expr_ok = not expr_issues and word_count >= 150
    expr_partial = len(expr_issues) == 1
    criteria.append({
        "criterion": "Forma de expresión",
        "status": "logrado" if expr_ok else ("parcial" if expr_partial else "por_mejorar"),
        "score": 100 if expr_ok else (62 if expr_partial else 25),
        "detail": (
            f"Registro académico claro ({word_count} palabras, {avg_sentence_len} palabras/oración, {lexical_diversity}% diversidad léxica)."
            if expr_ok
            else "Por ajustar: " + "; ".join(expr_issues) + "."
        ),
    })
    if not expr_ok and expr_issues:
        next_steps.append(f"Revisa forma y fluidez: {expr_issues[0]}.")

    score_map = {"logrado": 2, "parcial": 1, "por_mejorar": 0}
    total_pts = sum(score_map[c["status"]] for c in criteria)
    band = "Alto (orientativo)" if total_pts >= 7 else ("Medio (orientativo)" if total_pts >= 4 else "Inicial (orientativo)")

    raw_avg = sum(int(c["score"]) for c in criteria) / len(criteria)
    bonus = (8 if has_counter else 0) + (7 if has_evidence else 0) + (8 if word_count >= 260 else 0)
    score_300 = (
        max(40, round(word_count * 4))
        if word_count < 20
        else min(285, max(75, round(70 + (raw_avg * 1.95) + bonus)))
    )
    lvl_num, lvl_label = icfes_level_for(score_300)

    return {
        "mode": "heuristic_offline",
        "disclaimer": "Diagnóstico estructural orientativo basado en los 4 criterios públicos del ICFES; no sustituye evaluación humana.",
        "word_count": word_count,
        "paragraph_count": len(paragraphs),
        "sentence_count": len(sentences),
        "avg_sentence_words": avg_sentence_len,
        "lexical_diversity": lexical_diversity,
        "has_counterargument": has_counter,
        "has_evidence": has_evidence,
        "connectors_found": found_connectors,
        "score_300": score_300,
        "icfes_level": lvl_num,
        "icfes_level_label": lvl_label,
        "next_steps": next_steps[:3],
        "band": band,
        "criteria": criteria,
    }


def evaluate_essay_with_ai(payload: dict[str, Any]) -> tuple[int, dict[str, Any]]:
    """Proxy opcional BYOK hacia Gemini o DeepSeek usando la API key del usuario."""
    provider = (payload.get("provider") or "gemini").strip().lower()
    api_key = (payload.get("api_key") or "").strip()
    essay_text = (payload.get("essay_text") or "").strip()
    prompt_topic = (payload.get("topic") or "").strip()
    prompt_question = (payload.get("question") or "").strip()

    if not api_key:
        return 400, {"error": "Debes ingresar tu propia API key para usar la evaluación con IA."}
    if len(essay_text.split()) < 20:
        return 400, {"error": "Escribe al menos 20 palabras antes de solicitar la evaluación con IA."}

    system_prompt = (
        "Eres un evaluador académico experto en el módulo de Comunicación Escrita de las pruebas ICFES Saber Pro (Colombia). "
        "Evalúa el escrito estrictamente según los criterios oficiales del ICFES: "
        "1) Planteamiento definido (postura clara y directa frente a la pregunta), "
        "2) Organización del texto (introducción, desarrollo y conclusión), "
        "3) Argumentación (premisas y razones sólidas, sin solo opinar), "
        "4) Forma de expresión (ortografía, puntuación, gramática y claridad). "
        "Responde en JSON válido con claves: "
        "band (string), summary (string breve), strengths (lista de 2-3 strings), improvements (lista de 2-4 strings concretos), "
        "criteria (lista de 4 objetos {criterion, level, feedback})."
    )
    user_prompt = (
        f"Tema: {prompt_topic}\n"
        f"Pregunta oficial: {prompt_question}\n\n"
        f"Escrito del estudiante:\n\"\"\"\n{essay_text}\n\"\"\""
    )

    try:
        if provider == "gemini":
            model = (payload.get("model") or "gemini-2.5-flash").strip()
            url = f"https://generativelanguage.googleapis.com/v1beta/models/{urllib.parse.quote(model)}:generateContent?key={urllib.parse.quote(api_key)}"
            body = json.dumps({
                "systemInstruction": {"parts": [{"text": system_prompt}]},
                "contents": [{"role": "user", "parts": [{"text": user_prompt}]}],
                "generationConfig": {"responseMimeType": "application/json", "temperature": 0.3},
            }).encode("utf-8")
            req = urllib.request.Request(url, data=body, headers={"Content-Type": "application/json"}, method="POST")
            with urllib.request.urlopen(req, timeout=45) as resp:
                raw = json.loads(resp.read().decode("utf-8"))
            text_out = raw["candidates"][0]["content"]["parts"][0]["text"]
            parsed = json.loads(text_out)
            parsed["mode"] = f"ai_gemini ({model})"
            return 200, parsed

        if provider == "deepseek":
            model = (payload.get("model") or "deepseek-chat").strip()
            url = "https://api.deepseek.com/chat/completions"
            body = json.dumps({
                "model": model,
                "messages": [
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": user_prompt},
                ],
                "response_format": {"type": "json_object"},
                "temperature": 0.3,
            }).encode("utf-8")
            req = urllib.request.Request(
                url,
                data=body,
                headers={"Content-Type": "application/json", "Authorization": f"Bearer {api_key}"},
                method="POST",
            )
            with urllib.request.urlopen(req, timeout=45) as resp:
                raw = json.loads(resp.read().decode("utf-8"))
            text_out = raw["choices"][0]["message"]["content"]
            parsed = json.loads(text_out)
            parsed["mode"] = f"ai_deepseek ({model})"
            return 200, parsed

        return 400, {"error": f"Proveedor no soportado: {provider}"}
    except urllib.error.HTTPError as exc:
        detail = exc.read().decode("utf-8", errors="ignore")[:300]
        return 502, {"error": f"Error de la API externa ({exc.code}): {detail}"}
    except Exception as exc:
        return 502, {"error": f"No se pudo completar la evaluación con IA: {exc}"}


class CriterioHandler(http.server.BaseHTTPRequestHandler):
    server_version = "Criterio/2.1"

    def log_message(self, format: str, *args: Any) -> None:
        if os.environ.get("CRITERIO_QUIET") == "1":
            return
        sys.stderr.write(f"[http] {self.address_string()} - {format % args}\n")

    def _send_security_headers(self) -> None:
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("X-Frame-Options", "SAMEORIGIN")
        self.send_header("Referrer-Policy", "strict-origin-when-cross-origin")

    def _maybe_gzip(self, raw: bytes, compressible: bool) -> tuple[bytes, bool]:
        accept = self.headers.get("Accept-Encoding", "")
        if compressible and len(raw) > 1024 and "gzip" in accept.lower():
            return gzip.compress(raw, compresslevel=5), True
        return raw, False

    def send_json(self, data: Any, status: int = 200) -> None:
        raw = json.dumps(data, ensure_ascii=False).encode("utf-8")
        body, gz = self._maybe_gzip(raw, True)
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        if gz:
            self.send_header("Content-Encoding", "gzip")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self._send_security_headers()
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    def read_json_body(self) -> dict[str, Any]:
        length = int(self.headers.get("Content-Length", "0") or "0")
        if length <= 0 or length > 2_000_000:
            return {}
        raw = self.rfile.read(length).decode("utf-8", errors="replace")
        try:
            data = json.loads(raw)
            return data if isinstance(data, dict) else {}
        except Exception:
            return {}

    def do_HEAD(self) -> None:
        self.do_GET()

    def do_GET(self) -> None:
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path

        if path == "/api/health":
            self.send_json({"status": "ok", "app": "criterio", "mode": "sqlite", "questions": QUESTION_COUNT})
            return

        if path == "/api/state":
            self.send_json(self.fetch_state())
            return

        if path == "/api/errors":
            self.send_json(self.fetch_errors())
            return

        if path == "/api/analytics":
            self.send_json(self.fetch_analytics())
            return

        rel = "index.html" if path in ("", "/") else urllib.parse.unquote(path.lstrip("/"))
        site_root = SITE_DIR.resolve()
        candidate = (SITE_DIR / rel).resolve()
        if candidate != site_root and site_root not in candidate.parents:
            self.send_error(403, "Forbidden")
            return
        if candidate.is_dir():
            candidate = candidate / "index.html"
        if not candidate.exists() or not candidate.is_file():
            self.send_error(404, "Not Found")
            return

        ctype, _ = mimetypes.guess_type(str(candidate))
        compressible = candidate.suffix in (".html", ".css", ".js", ".json", ".svg")
        if candidate.suffix == ".svg":
            ctype = "image/svg+xml"
        elif candidate.suffix == ".json":
            ctype = "application/json; charset=utf-8"
        elif candidate.suffix in (".html", ".css", ".js"):
            ctype = f"{ctype}; charset=utf-8"

        raw = candidate.read_bytes()
        body, gz = self._maybe_gzip(raw, compressible)
        self.send_response(200)
        self.send_header("Content-Type", ctype or "application/octet-stream")
        if gz:
            self.send_header("Content-Encoding", "gzip")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "public, max-age=0, must-revalidate")
        self._send_security_headers()
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    def do_POST(self) -> None:
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path
        payload = self.read_json_body()

        if path == "/api/answer":
            qid = str(payload.get("qid") or "").strip()[:120]
            is_correct = bool(payload.get("correct"))
            if not qid:
                self.send_json({"error": "qid requerido"}, 400)
                return
            self.record_answer(qid, is_correct, int(payload.get("ts") or 0))
            self.send_json({"ok": True})
            return

        if path == "/api/session":
            self.record_session(payload)
            self.send_json({"ok": True})
            return

        if path == "/api/essay":
            self.record_essay(payload)
            self.send_json({"ok": True})
            return

        if path == "/api/essay/analyze":
            result = analyze_essay_text(
                str(payload.get("essay_text") or ""),
                str(payload.get("question") or ""),
            )
            self.send_json(result)
            return

        if path == "/api/essay/evaluate_ai":
            status, res = evaluate_essay_with_ai(payload)
            self.send_json(res, status)
            return

        if path == "/api/import":
            self.import_snapshot(payload)
            self.send_json({"ok": True})
            return

        if path == "/api/reset":
            with DB_LOCK, get_conn() as conn:
                conn.execute("DELETE FROM question_stats")
                conn.execute("DELETE FROM sessions")
                conn.execute("DELETE FROM essays")
                conn.commit()
            self.send_json({"ok": True})
            return

        self.send_json({"error": "Endpoint no encontrado"}, 404)

    def record_answer(self, qid: str, is_correct: bool, ts_ms: int) -> None:
        with DB_LOCK, get_conn() as conn:
            row = conn.execute("SELECT * FROM question_stats WHERE qid = ?", (qid,)).fetchone()
            if row:
                recent = json.loads(row["recent_json"])
                recent.append(bool(is_correct))
                recent = recent[-10:]
                conn.execute(
                    """
                    UPDATE question_stats
                    SET attempts = attempts + 1,
                        correct_count = correct_count + ?,
                        recent_json = ?,
                        last_seen_ms = ?,
                        mastered = ?
                    WHERE qid = ?
                    """,
                    (1 if is_correct else 0, json.dumps(recent), ts_ms, 1 if is_correct else 0, qid),
                )
            else:
                conn.execute(
                    """
                    INSERT INTO question_stats (qid, attempts, correct_count, recent_json, first_result, last_seen_ms, mastered)
                    VALUES (?, 1, ?, ?, ?, ?, ?)
                    """,
                    (qid, 1 if is_correct else 0, json.dumps([bool(is_correct)]), "ok" if is_correct else "bad", ts_ms, 1 if is_correct else 0),
                )
            conn.commit()

    def record_session(self, payload: dict[str, Any]) -> None:
        with DB_LOCK, get_conn() as conn:
            conn.execute(
                """
                INSERT INTO sessions (mode, module_ids_json, score, correct_count, total_questions, elapsed_seconds, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    str(payload.get("mode") or "practica"),
                    json.dumps(payload.get("moduleIds") or []),
                    float(payload.get("score") or 0),
                    int(payload.get("correct") or 0),
                    int(payload.get("total") or 0),
                    int(payload.get("elapsed") or 0),
                    str(payload.get("date") or ""),
                ),
            )
            conn.commit()
        for ans in payload.get("answers") or []:
            if isinstance(ans, dict) and ans.get("qid") and not ans.get("recorded"):
                if ans.get("chosenKey") is None and str(payload.get("mode") or "practica") == "practica":
                    continue
                self.record_answer(str(ans["qid"]), bool(ans.get("correct")), int(ans.get("ts") or 0))

    def record_essay(self, payload: dict[str, Any]) -> None:
        with DB_LOCK, get_conn() as conn:
            conn.execute(
                """
                INSERT INTO essays (prompt_id, topic, question, essay_text, word_count, rubric_json, rubric_summary, analysis_json, seconds_spent, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    str(payload.get("promptId") or ""),
                    str(payload.get("topic") or ""),
                    str(payload.get("question") or ""),
                    str(payload.get("text") or ""),
                    int(payload.get("words") or 0),
                    json.dumps(payload.get("rubric") or {}, ensure_ascii=False),
                    str(payload.get("rubricSummary") or ""),
                    json.dumps(payload.get("analysis") or {}, ensure_ascii=False),
                    int(payload.get("seconds") or 0),
                    str(payload.get("date") or ""),
                ),
            )
            conn.commit()

    def import_snapshot(self, payload: dict[str, Any]) -> None:
        stats = payload.get("stats") or {}
        sessions = payload.get("sessions") or []
        essays = payload.get("essays") or []
        with DB_LOCK, get_conn() as conn:
            conn.execute("DELETE FROM question_stats")
            conn.execute("DELETE FROM sessions")
            conn.execute("DELETE FROM essays")
            for qid, s in stats.items():
                recent = s.get("r") or []
                mastered = 1 if (recent and recent[-1] is True) else 0
                conn.execute(
                    "INSERT INTO question_stats (qid, attempts, correct_count, recent_json, first_result, last_seen_ms, mastered) VALUES (?, ?, ?, ?, ?, ?, ?)",
                    (qid, int(s.get("s") or 0), int(s.get("c") or 0), json.dumps(recent[-10:]), s.get("first"), int(s.get("t") or 0), mastered),
                )
            for ses in reversed(sessions[:60]):
                conn.execute(
                    "INSERT INTO sessions (mode, module_ids_json, score, correct_count, total_questions, elapsed_seconds, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
                    (str(ses.get("mode") or "practica"), json.dumps(ses.get("moduleIds") or []), float(ses.get("score") or 0), int(ses.get("correct") or 0), int(ses.get("total") or 0), int(ses.get("elapsed") or 0), str(ses.get("date") or "")),
                )
            for es in reversed(essays[:40]):
                conn.execute(
                    "INSERT INTO essays (prompt_id, topic, question, essay_text, word_count, rubric_json, rubric_summary, analysis_json, seconds_spent, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                    (str(es.get("promptId") or ""), str(es.get("topic") or ""), str(es.get("question") or ""), str(es.get("text") or ""), int(es.get("words") or 0), json.dumps(es.get("rubric") or {}), str(es.get("rubricSummary") or ""), json.dumps(es.get("analysis") or {}), int(es.get("seconds") or 0), str(es.get("date") or "")),
                )
            conn.commit()

    def fetch_state(self) -> dict[str, Any]:
        with DB_LOCK, get_conn() as conn:
            stats = {}
            for r in conn.execute("SELECT * FROM question_stats"):
                stats[r["qid"]] = {
                    "s": r["attempts"],
                    "c": r["correct_count"],
                    "r": json.loads(r["recent_json"]),
                    "first": r["first_result"],
                    "t": r["last_seen_ms"],
                }
            sessions = []
            for r in conn.execute("SELECT * FROM sessions ORDER BY id DESC LIMIT 60"):
                sessions.append({
                    "mode": r["mode"],
                    "moduleIds": json.loads(r["module_ids_json"]),
                    "score": r["score"],
                    "correct": r["correct_count"],
                    "total": r["total_questions"],
                    "elapsed": r["elapsed_seconds"],
                    "date": r["created_at"],
                })
            essays = []
            for r in conn.execute("SELECT * FROM essays ORDER BY id DESC LIMIT 40"):
                essays.append({
                    "promptId": r["prompt_id"],
                    "topic": r["topic"],
                    "question": r["question"],
                    "text": r["essay_text"],
                    "words": r["word_count"],
                    "rubric": json.loads(r["rubric_json"]),
                    "rubricSummary": r["rubric_summary"],
                    "analysis": json.loads(r["analysis_json"]),
                    "seconds": r["seconds_spent"],
                    "date": r["created_at"],
                })
        return {"stats": stats, "sessions": sessions, "essays": essays}

    def fetch_errors(self) -> list[dict[str, Any]]:
        with DB_LOCK, get_conn() as conn:
            rows = conn.execute(
                "SELECT qid, attempts, correct_count, last_seen_ms FROM question_stats WHERE mastered = 0 AND attempts > 0"
            ).fetchall()
        return [dict(r) for r in rows]

    def fetch_analytics(self) -> dict[str, Any]:
        with DB_LOCK, get_conn() as conn:
            q_agg = conn.execute(
                """
                SELECT COUNT(*) AS distinct_q,
                       COALESCE(SUM(attempts), 0) AS total_attempts,
                       COALESCE(SUM(correct_count), 0) AS total_correct,
                       COALESCE(SUM(CASE WHEN mastered = 1 THEN 1 ELSE 0 END), 0) AS mastered_q,
                       COALESCE(SUM(CASE WHEN mastered = 0 AND attempts > 0 THEN 1 ELSE 0 END), 0) AS pending_errors
                FROM question_stats
                """
            ).fetchone()
            s_rows = conn.execute(
                "SELECT mode, score FROM sessions ORDER BY id DESC LIMIT 60"
            ).fetchall()
            e_agg = conn.execute(
                "SELECT COUNT(*) AS count, COALESCE(ROUND(AVG(word_count), 0), 0) AS avg_words FROM essays"
            ).fetchone()

        attempts = int(q_agg["total_attempts"] or 0)
        correct = int(q_agg["total_correct"] or 0)
        scores = [float(r["score"]) for r in s_rows]
        recent_5 = round(sum(scores[:5]) / len(scores[:5]), 1) if scores[:5] else None
        overall_avg = round(sum(scores) / len(scores), 1) if scores else None

        return {
            "bank_total": QUESTION_COUNT,
            "distinct_questions": int(q_agg["distinct_q"] or 0),
            "total_attempts": attempts,
            "global_accuracy": round((correct / attempts) * 100, 1) if attempts else None,
            "mastered_count": int(q_agg["mastered_q"] or 0),
            "pending_errors": int(q_agg["pending_errors"] or 0),
            "sessions_total": len(s_rows),
            "recent_5_avg_score": recent_5,
            "overall_avg_score": overall_avg,
            "essays_total": int(e_agg["count"] or 0),
            "avg_essay_words": int(e_agg["avg_words"] or 0),
        }


class ThreadedHTTPServer(socketserver.ThreadingMixIn, http.server.HTTPServer):
    daemon_threads = True
    allow_reuse_address = True


def main() -> int:
    init_db()
    explicit_port = "PORT" in os.environ
    port = PORT
    server = None
    attempts = [port] if explicit_port else list(range(port, port + 20))
    for p in attempts:
        try:
            server = ThreadedHTTPServer(("127.0.0.1", p), CriterioHandler)
            port = p
            break
        except OSError:
            continue

    if server is None:
        print(f"Error: no se pudo abrir el puerto {PORT}.", file=sys.stderr)
        return 1

    print(f"Criterio activo en http://localhost:{port} (SQLite: {DB_PATH})")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nServidor detenido.")
        server.server_close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
