#!/usr/bin/env bash
# ==============================================================================
# start.sh — arranca Criterio en http://localhost:8000
#
# Sincroniza work/data -> site/data, actualiza site/version.json y levanta
# server.py (con API REST + SQLite local y soporte estático idéntico a Vercel).
#
# Uso:
#   ./start.sh              -> puerto 8000 (o el siguiente libre)
#   PORT=9000 ./start.sh    -> puerto concreto (falla con aviso si está ocupado)
# ==============================================================================
set -euo pipefail

PUERTO_PEDIDO="${PORT:-8000}"
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SITE="$ROOT/site"

puerto_ocupado() {
  local p="$1"
  if command -v ss >/dev/null 2>&1; then
    ss -ltn 2>/dev/null | awk '{print $4}' | grep -qE "[:.]${p}\$"
  elif command -v lsof >/dev/null 2>&1; then
    lsof -iTCP:"$p" -sTCP:LISTEN >/dev/null 2>&1
  elif command -v netstat >/dev/null 2>&1; then
    netstat -ltn 2>/dev/null | awk '{print $4}' | grep -qE "[:.]${p}\$"
  else
    (exec 3<>"/dev/tcp/127.0.0.1/$p") >/dev/null 2>&1
  fi
}

es_este_proyecto() {
  local p="$1"
  local titulo
  titulo="$(curl -s --max-time 4 "http://localhost:${p}/" 2>/dev/null \
    | grep -o '<title>[^<]*</title>' || true)"
  case "$titulo" in
    *"Criterio"*) return 0 ;;
    *) return 1 ;;
  esac
}

PUERTO="$PUERTO_PEDIDO"

if puerto_ocupado "$PUERTO"; then
  if es_este_proyecto "$PUERTO"; then
    cat <<EOF
El simulador YA está corriendo en el puerto $PUERTO.

  Abre:  http://localhost:$PUERTO

Si quieres reiniciarlo, cierra ese proceso primero (Ctrl+C) o usa otro puerto:
  PORT=9001 ./start.sh
EOF
    exit 0
  fi

  echo "El puerto $PUERTO está ocupado por otro programa (no es este simulador)." >&2

  if [ -n "${PORT:-}" ]; then
    echo "Como lo pediste con PORT=$PORT, no se cambia automáticamente." >&2
    echo "Prueba con otro:  PORT=9001 ./start.sh" >&2
    exit 1
  fi

  for candidato in $(seq $((PUERTO + 1)) $((PUERTO + 20))); do
    if ! puerto_ocupado "$candidato"; then
      PUERTO="$candidato"
      echo "Se usará el puerto libre $PUERTO en su lugar." >&2
      break
    fi
  done

  if [ "$PUERTO" = "$PUERTO_PEDIDO" ]; then
    echo "No hay puerto libre entre $PUERTO_PEDIDO y $((PUERTO_PEDIDO + 20))." >&2
    exit 1
  fi
fi

if [ ! -d "$SITE" ]; then
  echo "No se encontró la carpeta site/ en $ROOT" >&2
  exit 1
fi

if [ -d "$ROOT/work/data" ]; then
  mkdir -p "$SITE/data"
  for f in "$ROOT"/work/data/*.json; do
    [ -e "$f" ] || continue
    cp -f "$f" "$SITE/data/"
  done
fi

if [ ! -f "$SITE/data/documentos.json" ]; then
  echo "Falta site/data/documentos.json" >&2
  exit 1
fi

PY_BIN="python3"
if [ -x "$ROOT/.venv/bin/python" ]; then
  PY_BIN="$ROOT/.venv/bin/python"
fi

if [ -f "$ROOT/tools/stamp_version.py" ]; then
  "$PY_BIN" "$ROOT/tools/stamp_version.py" >/dev/null 2>&1 || true
fi

export PORT="$PUERTO"
cat <<EOF
Criterio — Simulador no oficial Saber Pro (Estático + SQLite API)
---------------------------------------------------
Sirviendo:  $SITE
Dirección:  http://localhost:$PUERTO
Base datos: $ROOT/work/simulacro.db (local, ignorada en Git)

Detén el servidor con Ctrl+C.
EOF

exec "$PY_BIN" "$ROOT/server.py"
