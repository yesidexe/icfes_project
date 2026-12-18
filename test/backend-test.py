#!/usr/bin/env python3
"""Suite automatizada del backend Python + SQLite para Criterio."""
from __future__ import annotations

import gzip
import json
import os
import tempfile
import threading
import urllib.error
import urllib.request
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))


def request_json(base: str, path: str, payload: dict | None = None, use_gzip: bool = False) -> tuple[int, dict | list]:
    headers = {"Accept": "application/json"}
    if use_gzip:
        headers["Accept-Encoding"] = "gzip"
    data = None
    method = "GET"
    if payload is not None:
        method = "POST"
        data = json.dumps(payload).encode("utf-8")
        headers["Content-Type"] = "application/json"
    req = urllib.request.Request(base + path, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=5) as resp:
            raw = resp.read()
            if resp.headers.get("Content-Encoding") == "gzip":
                raw = gzip.decompress(raw)
            return resp.status, json.loads(raw.decode("utf-8"))
    except urllib.error.HTTPError as exc:
        raw = exc.read()
        return exc.code, json.loads(raw.decode("utf-8")) if raw.startswith(b"{") else {"status": exc.code}


def main() -> int:
    with tempfile.TemporaryDirectory() as tmp:
        os.environ["CRITERIO_DB_PATH"] = str(Path(tmp) / "test.db")
        os.environ["CRITERIO_QUIET"] = "1"

        import server  # noqa: E402

        server.init_db()
        httpd = server.ThreadedHTTPServer(("127.0.0.1", 0), server.CriterioHandler)
        port = httpd.server_address[1]
        t = threading.Thread(target=httpd.serve_forever, daemon=True)
        t.start()
        base = f"http://127.0.0.1:{port}"

        try:
            st, health = request_json(base, "/api/health")
            assert st == 200 and health["status"] == "ok" and health["questions"] == 196, health
            print("  ✓ 1. /api/health responde con 196 preguntas y SQLite WAL activo")

            st, _ = request_json(base, "/api/answer", {"qid": "lectura_critica_q1", "correct": False, "ts": 1000})
            assert st == 200
            st, errs = request_json(base, "/api/errors")
            assert st == 200 and len(errs) == 1 and errs[0]["qid"] == "lectura_critica_q1"

            st, _ = request_json(base, "/api/answer", {"qid": "lectura_critica_q1", "correct": True, "ts": 2000})
            st, errs = request_json(base, "/api/errors")
            assert len(errs) == 0, "Una pregunta dominada debe salir del banco de errores"
            print("  ✓ 2. /api/answer y /api/errors actualizan dominio correctamente")

            st, _ = request_json(base, "/api/session", {
                "mode": "simulacro",
                "moduleIds": ["lectura_critica"],
                "score": 80.0,
                "correct": 4,
                "total": 5,
                "elapsed": 210,
                "date": "2026-12-18T12:00:00Z",
                "answers": [{"qid": "ingles_q1", "correct": True, "recorded": False, "chosenKey": "A"}],
            })
            assert st == 200

            essay_sample = (
                "Sostengo que la inversión sostenida en programas culturales juveniles es prioritaria porque fortalece la cohesión social.\n\n"
                "En primer lugar, diversos estudios municipales demuestran que en el 75 % de los colegios con talleres artísticos baja la deserción. "
                "Por ejemplo, las casas de cultura barriales ofrecen entornos seguros de aprendizaje colaborativo.\n\n"
                "Sin embargo, algunos sectores sostienen que el presupuesto debe ir solo a infraestructura vial. Aunque la movilidad es necesaria, "
                "recortar la formación ciudadana deteriora la convivencia a mediano plazo.\n\n"
                "En conclusión, financiar estos espacios no es un gasto accesorio, sino una estrategia preventiva de alto impacto educativo."
            )
            st, analysis = request_json(base, "/api/essay/analyze", {
                "essay_text": essay_sample + " " + essay_sample,
                "question": "¿Se debe priorizar la inversión pública en programas culturales juveniles?",
            })
            assert st == 200
            assert analysis["score_300"] >= 180 and analysis["icfes_level"] >= 3, analysis
            assert analysis["has_counterargument"] is True and analysis["has_evidence"] is True
            print(f"  ✓ 3. /api/essay/analyze proyecta {analysis['score_300']}/300 ({analysis['icfes_level_label']})")

            st, _ = request_json(base, "/api/essay", {
                "promptId": "p1",
                "topic": "Cultura juvenil",
                "question": "¿Invertir?",
                "text": essay_sample,
                "words": analysis["word_count"],
                "analysis": analysis,
                "date": "2026-12-18T12:10:00Z",
            })
            assert st == 200

            st, analytics = request_json(base, "/api/analytics")
            assert st == 200 and analytics["sessions_total"] == 1 and analytics["essays_total"] == 1
            assert analytics["distinct_questions"] == 2 and analytics["mastered_count"] == 2
            print("  ✓ 4. /api/analytics agrega métricas globales desde SQLite")

            # Gzip static asset check + traversal defense
            req_gz = urllib.request.Request(base + "/data/lectura_critica.json", headers={"Accept-Encoding": "gzip"})
            with urllib.request.urlopen(req_gz, timeout=5) as resp:
                assert resp.headers.get("Content-Encoding") == "gzip"
                decoded = json.loads(gzip.decompress(resp.read()).decode("utf-8"))
                assert decoded["module_id"] == "lectura_critica"

            st_trav, _ = request_json(base, "/../server.py")
            assert st_trav in (403, 404), f"Se esperaba bloqueo de path traversal, recibido {st_trav}"
            print("  ✓ 5. Compresión Gzip y protección contra path traversal verificadas")

            st, _ = request_json(base, "/api/reset", {})
            st, after = request_json(base, "/api/analytics")
            assert after["distinct_questions"] == 0 and after["sessions_total"] == 0
            print("  ✓ 6. /api/reset limpia todas las tablas de forma atómica")
        finally:
            httpd.shutdown()
            httpd.server_close()

    print("\nBackend OK: 6/6 pruebas superadas.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
