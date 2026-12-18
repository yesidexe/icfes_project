# Criterio — Simulador no oficial Saber Pro

Simulador web independiente y **no oficial** para preparar las pruebas **Saber Pro** con 196 preguntas públicas del ICFES, simulacros cronometrados, retroalimentación por opción y taller de Comunicación Escrita.

Funciona en **modo dual** sin dependencias de frameworks ni paso de build: se despliega como sitio 100 % estático (`site/`) o se ejecuta localmente con un servidor Python + SQLite WAL (`server.py`).

## Qué incluye

- **Banco verificado:** 196 preguntas en 8 módulos (5 competencias genéricas y 3 específicas de ingeniería), 24 ejemplos explicados y 2 temas de Comunicación Escrita.
- **Práctica guiada:** filtros por módulo, competencia, dificultad, preguntas no vistas o banco de fallos, conservando bloques de lectura/inglés compartido y mostrando la justificación de cada distractor + concepto clave.
- **Simulacro cronometrado:** presets para sesión genérica, específica o personalizada, reloj regresivo, marcado de preguntas (`M` / `F`), mapa móvil desplegable y recuperación automática si se recarga la pestaña.
- **Taller de Comunicación Escrita:** cronómetro en dos fases (10 min planeación + 30 min redacción), diagnóstico estructural offline (4 criterios oficiales, proyección orientativa 0–300, niveles 1–4, detección de contraargumentos, evidencia y diversidad léxica) y evaluación opcional BYOK con Gemini o DeepSeek (`sessionStorage`).
- **Progreso y material de referencia:** métricas agregadas, detección de competencias débiles, exportación/importación JSON y catálogo con enlaces directos a los 24 documentos públicos en `icfes.gov.co`.
- **Diseño y accesibilidad:** sistema editorial claro/oscuro con contraste WCAG AA auditado, iconografía 100 % SVG, tablas HTML semánticas, figuras HD con zoom, partículas ambientales ligeras en Canvas y respeto a `prefers-reduced-motion`.

## Arquitectura (Modo Dual)

Al iniciar, el cliente consulta `GET /api/health` para adaptarse al entorno:

| Modo | Cómo corre | Persistencia | Uso típico |
| :--- | :--- | :--- | :--- |
| **Estático** | `site/` servido desde Vercel, GitHub Pages o cualquier CDN (`framework: null`) | `localStorage` + exportar/importar JSON | Demo pública y estudio desde cualquier dispositivo |
| **Local Python + SQLite** | `./start.sh` o `python3 server.py` (librería estándar de Python, SQLite WAL + Gzip) | `localStorage` sincronizado con `work/simulacro.db` + `/api/analytics` | Estudio local con base de datos y proxy BYOK |

## Inicio rápido

### Servidor local (con SQLite)

```bash
./start.sh
# o en un puerto específico:
PORT=8080 ./start.sh
```

Abre `http://localhost:8000`.

### Solo estático (sin backend)

```bash
python3 -m http.server 8000 --directory site
```

### Despliegue en Vercel

`vercel.json` apunta directamente a `"outputDirectory": "site"` con `"framework": null` y encabezados de seguridad y revalidación de caché.

## Pruebas y auditorías

```bash
python3 tools/stamp_version.py --check
python3 tools/validate_bank.py
python3 tools/check_figures.py
python3 test/backend-test.py
node test/contrast-audit.js
node test/layout-audit.js
node test/run-tests.js
```

## Aviso independiente

**Criterio** es un proyecto académico independiente, abierto y sin ánimo de lucro; **no es un producto oficial ni tiene afiliación con el ICFES**. Los reactivos, claves, rúbricas y enlaces proceden de cuadernillos públicos del ICFES usados exclusivamente con fines educativos. Los puntajes estimados (0–300) y diagnósticos de escritura son orientativos y no sustituyen el modelo psicométrico oficial.
