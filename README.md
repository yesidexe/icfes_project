# SaberPro Master

Simulador web para preparar las pruebas **ICFES Saber Pro** con 196 preguntas oficiales verificadas, simulacros cronometrados, retroalimentación por opción y taller de Comunicación Escrita.

Está diseñado para funcionar en **modo dual** sin dependencias de frameworks ni paso de build: se despliega como sitio 100 % estático (`site/`) o se ejecuta localmente con un servidor Python + SQLite (`server.py`).

## Qué incluye

- **Banco oficial verificado:** 196 preguntas en 8 módulos (5 competencias genéricas y 3 específicas de ingeniería), 24 ejemplos explicados del ICFES y 2 temas de Comunicación Escrita.
- **Práctica guiada:** filtros por módulo, competencia, dificultad, preguntas no vistas o banco de fallos, respetando bloques de lectura/inglés compartido y mostrando la justificación de cada distractor + concepto clave.
- **Simulacro cronometrado:** presets para sesión genérica, específica o personalizada, reloj regresivo, marcado de preguntas (`M` / `F`), bloqueo de respuestas y recuperación automática si se recarga la pestaña.
- **Taller de Comunicación Escrita:** cronómetro en dos fases (10 min planeación + 30 min redacción), rúbrica oficial, analizador estructural offline y evaluación opcional con IA usando tu propia API key (BYOK, almacenada solo en `sessionStorage`).
- **Progreso y material oficial:** historial de sesiones, detección de competencias débiles, proyección orientativa (0–300), exportación/importación JSON y acceso directo a los 24 documentos oficiales en `icfes.gov.co`.
- **Accesibilidad y UX:** tema claro/oscuro auditado con contraste WCAG AA, tablas HTML semánticas, figuras HD con zoom, navegación por teclado y efectos sonoros opcionales con Web Audio API.

## Arquitectura (Modo Dual)

Al iniciar, el cliente consulta `GET /api/health` para adaptarse automáticamente al entorno:

| Modo | Cómo corre | Persistencia | Uso típico |
| :--- | :--- | :--- | :--- |
| **Estático** | `site/` servido desde Vercel, GitHub Pages o cualquier CDN (`framework: null`) | `localStorage` + exportar/importar JSON | Demo pública y estudio desde cualquier dispositivo |
| **Local Python + SQLite** | `./start.sh` o `python3 server.py` (solo librería estándar de Python) | `localStorage` sincronizado con `work/simulacro.db` | Uso local con persistencia en base de datos y proxy BYOK |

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

`vercel.json` apunta directamente a `"outputDirectory": "site"` con `"framework": null` y encabezados de seguridad y revalidación de caché. No requiere instalación de paquetes ni build.

## Estructura

```text
├── server.py               # Servidor HTTP local + API SQLite + proxy BYOK opcional
├── start.sh                # Script de arranque local
├── vercel.json             # Configuración de despliegue estático
├── site/                   # Raíz pública estática (HTML, CSS, JS vanilla, datos y figuras)
│   ├── index.html
│   ├── version.json        # Hash SHA-256 de archivos vigilados
│   ├── assets/             # Estilos, scripts SPA, figuras HD e infografías
│   └── data/               # Banco de preguntas, niveles y catálogo de recursos
├── test/                   # Pruebas sin navegador (SPA, contraste WCAG AA y layout)
├── tools/                  # Scripts de validación del banco, figuras y sellado de versión
└── work/                   # Especificación de esquema (SPEC.md) y JSON fuente
```

## Pruebas y auditorías

```bash
python3 tools/stamp_version.py --check
python3 tools/validate_bank.py
python3 tools/check_figures.py
node test/contrast-audit.js
node test/layout-audit.js
node test/run-tests.js
```

## Aviso académico

Las preguntas, claves, rúbricas y enlaces provienen de publicaciones públicas del **ICFES** y se usan exclusivamente con fines educativos sin ánimo de lucro. Los puntajes estimados (0–300) y diagnósticos de escritura son orientativos y no reemplazan el modelo psicométrico oficial.
