# Especificación del banco de preguntas (SaberPro Master)

Este documento es la fuente de verdad para el formato de los datos. Todo archivo
`.json` que se produzca debe cumplir este esquema.

## Reglas generales

1. **Fidelidad**: transcribe el texto tal como aparece en el PDF. No resumas, no
   parafrasees, no traduzcas. Sí puedes unir líneas partidas por el salto de
   página/columna y normalizar espacios múltiples.
2. **Ortografía y formato**: conserva tildes y signos de apertura (`¿`, `¡`).
   - El resaltado de ejemplos ya resueltos usa `==texto==` (se renderiza como `<mark>`).
   - El subrayado fiel de palabras evaluadas en fragmentos usa `[[u:texto]]` (se renderiza como `<u>`).
3. **Sin inventar**: si un dato no está en el PDF, usa `null` o `[]`. Nunca
   inventes la respuesta correcta ni opciones que no existan.
4. **Numeración**: `number` es el número de pregunta tal como aparece en el
   cuadernillo (entero, empezando en 1).

## Esquema de módulos de selección múltiple

```jsonc
{
  "module_id": "lectura_critica",
  "module_name": "Lectura crítica",
  "source_pdf": "01_02_...pdf",
  "year": 2018,
  "kind": "cuadernillo",               // cuadernillo | ejemplos_explicados
  "questions": [ /* ver abajo */ ]
}
```

### Objeto `question`

```jsonc
{
  "number": 1,
  "competency": "Identifica y entiende los contenidos locales que conforman un texto.",
  "difficulty": null,                  // "baja" | "media" | "alta" | null
  "stimulus": "Texto, tabla o caso que acompaña la pregunta",
  "stimulus_type": "texto",            // texto | tabla | grafico | caso | aviso | afiche | historieta | mapa | conversacion | ""
  "stem": "Enunciado de la pregunta",
  "options": [
    { "key": "A", "text": "Texto de la opción" }
  ],
  "correct": "A",
  "option_feedback": {
    "A": "Por qué esta opción es correcta o incorrecta"
  },
  "general_feedback": "Explicación general / justificación de la respuesta correcta",
  "concept_tip": {                     // opcional: explicación pedagógica del concepto evaluado
    "title": "Concepto clave: ...",
    "body": "..."
  },
  "editor_note": null,                 // opcional: nota aclaratoria sobre errata del cuadernillo oficial
  "figure": "figures/lectura_critica_q01.png",   // null si no requiere imagen
  "original_figure": "figures/rc_01_tabla.png",  // opcional: recorte original de tabla para alternar
  "figure_page": null,
  "figure_bbox": null,
  "tags": []
}
```

## Verificación

```bash
python3 tools/validate_bank.py
python3 tools/check_figures.py
```
