#!/usr/bin/env python3
"""Enriquece y sincroniza el banco de preguntas (work/data -> site/data).

Aplica mejoras pedagógicas y visuales sobre el banco base verificado:
1. Subrayado visual fiel (`[[u:texto]]`) en Lectura Crítica q17 (Kelsen) quitando la nota entre corchetes.
2. Figura compartida de Tetra Pak en Lectura Crítica q11.
3. Textos descriptivos claros en opciones visuales de Diseño de Software q12 y q25.
4. Separación limpia de notas editoriales (`editor_note`) en Diseño q15 y Formulación q8.
5. Asociación de recortes originales de tabla (`original_figure`) para alternar tabla HTML / imagen original.
6. Limpieza de prefijos redundantes ("Correcta.", "Incorrecta.") en option_feedback.
7. Fichas conceptuales (`concept_tip`) para preguntas clave de todos los módulos.
8. Fusión de rúbrica oficial + evaluaciones ejemplificadoras en comunicacion_escrita.json.
9. Generación de site/data/resources.json con URLs oficiales codificadas + miniaturas de infografías.
"""
from __future__ import annotations

import json
import re
import shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
WORK_DATA = ROOT / "work" / "data"
SITE_DATA = ROOT / "site" / "data"

PREFIX_RE = re.compile(
    r"^(?:Correcta|Incorrecta|Es la opci[óo]n correcta|Esta opci[óo]n es correcta)\s*[:.]\s*",
    re.I,
)


def clean_feedback_prefix(text: str) -> str:
    cleaned = PREFIX_RE.sub("", text.strip(), count=1).strip()
    if not cleaned:
        return text.strip()
    # Capitalize first alphabetic char if lowercase (skip leading quotes)
    if cleaned[0].isalpha() and cleaned[0].islower():
        cleaned = cleaned[0].upper() + cleaned[1:]
    return cleaned


CONCEPT_TIPS: dict[tuple[str, int], dict[str, str]] = {
    ("lectura_critica", 10): {
        "title": "Concepto clave: Texto discontinuo y lenguaje publicitario",
        "body": "En un anuncio publicitario (texto discontinuo), la imagen y el eslogan construyen un significado conjunto: la metáfora visual refuerza la promesa central del producto."
    },
    ("lectura_critica", 11): {
        "title": "Concepto clave: Falsa causalidad en textos argumentativos o publicitarios",
        "body": "Yuxtaponer dos hechos verdaderos con conectores causales («por eso») puede inducir al lector a creer que uno es causa del otro aunque sean propiedades independientes."
    },
    ("lectura_critica", 13): {
        "title": "Concepto clave: ¿Qué es la antítesis de una tesis?",
        "body": "La antítesis es la proposición que niega directamente la tesis central defendida por el autor. No es una idea parecida ni un ejemplo secundario: si la tesis afirma A, la antítesis sostiene no-A."
    },
    ("lectura_critica", 17): {
        "title": "Concepto clave: Conectores lógicos de oposición y causalidad",
        "body": "«Pero» introduce una oposición o restricción frente a lo dicho antes; «ya que» (equivalente a «porque» o «puesto que») introduce la razón o causa que justifica la afirmación previa."
    },
    ("lectura_critica", 19): {
        "title": "Concepto clave: ¿Qué es una antítesis?",
        "body": "Una antítesis contradice lógicamente la afirmación del texto. Cuando el texto establece una condición necesaria («si A entonces B»), la antítesis afirma que puede darse A sin B."
    },
    ("lectura_critica", 21): {
        "title": "Concepto clave: Función del conector «sin embargo»",
        "body": "«Sin embargo» es un conector adversativo: señala un contraste o tensión entre dos ideas o posturas dentro del argumento, sin anular necesariamente la premisa inicial."
    },
    ("lectura_critica", 23): {
        "title": "Concepto clave: Negación de la tesis principal (antítesis)",
        "body": "Para identificar la antítesis exacta, localiza primero cuál es la causa o tesis que defiende el autor y busca la opción que afirma exactamente la postura contraria."
    },
    ("lectura_critica_ejemplos", 1): {
        "title": "Concepto clave: Conectores adversativos",
        "body": "Expresiones como «sin embargo», «no obstante» o «pero» introducen una objeción, contraste o restricción frente al enunciado inmediatamente anterior."
    },
    ("lectura_critica_ejemplos", 2): {
        "title": "Concepto clave: Identificar la antítesis",
        "body": "Si la tesis central del autor contiene una negación («no deben prohibirse»), su antítesis se obtiene eliminando esa negación («deben prohibirse»)."
    },
    ("razonamiento_cuantitativo", 2): {
        "title": "Concepto clave: Datos históricos vs. predicción determinista",
        "body": "Un promedio o conteo histórico describe lo ocurrido en un periodo, pero no garantiza un valor exacto futuro en fenómenos aleatorios como los sismos."
    },
    ("razonamiento_cuantitativo", 11): {
        "title": "Concepto clave: Porcentaje de cambio y valor absoluto",
        "body": "El mismo incremento porcentual aplicado a una base mayor produce un aumento absoluto mayor; conviene comparar las diferencias nominales año a año, no solo porcentajes."
    },
    ("razonamiento_cuantitativo", 17): {
        "title": "Concepto clave: Numeración de pistas de aterrizaje (rumbos magnéticos)",
        "body": "Las pistas se numeran dividiendo el rumbo magnético (0° a 360°) entre 10. Como un sentido y su opuesto difieren en 180°, sus números en pista siempre difieren en 18."
    },
    ("razonamiento_cuantitativo", 22): {
        "title": "Concepto clave: Principio multiplicativo de conteo",
        "body": "Cuando una elección combina características independientes (presentación × contenido × aroma), el total de combinaciones distintas es el producto de las opciones de cada categoría."
    },
    ("competencias_ciudadanas", 2): {
        "title": "Concepto clave: Acción de tutela y derechos fundamentales",
        "body": "En Colombia, la acción de tutela (Art. 86 de la Constitución) protege de manera inmediata los derechos fundamentales (vida, salud, educación, debido proceso) cuando son vulnerados o amenazados."
    },
    ("competencias_ciudadanas", 13): {
        "title": "Concepto clave: Supremacía de la Constitución (Art. 4)",
        "body": "Ninguna ley, proyecto o decreto puede contradecir las normas y derechos consagrados en la Constitución Política, que es la «norma de normas»."
    },
    ("competencias_ciudadanas", 15): {
        "title": "Concepto clave: Mecanismos de participación ciudadana",
        "body": "La Constitución contempla mecanismos como el referendo, plebiscito, consulta popular, cabildo abierto, revocatoria del mandato e iniciativa legislativa según el alcance territorial o normativo."
    },
    ("competencias_ciudadanas", 21): {
        "title": "Concepto clave: Separación y equilibrio de poderes",
        "body": "Las ramas Ejecutiva, Legislativa y Judicial son independientes y ejercen control mutuo; ninguna rama puede arrogarse funciones exclusivas de otra sin romper el equilibrio institucional."
    },
    ("competencias_ciudadanas", 24): {
        "title": "Concepto clave: Órganos de control en Colombia",
        "body": "El Contralor General de la República vigila la gestión fiscal y es elegido por el Congreso en pleno (de terna conformada por las altas cortes), no por voto popular ni por el Presidente."
    },
    ("ingles", 11): {
        "title": "Grammar tip: Present simple negative (doesn't vs. don't)",
        "body": "Use «don't» with plural subjects (they, many people, Greeks and Romans) and «doesn't» only with third-person singular subjects (he, she, it)."
    },
    ("ingles", 12): {
        "title": "Grammar tip: Preposition collocation with «different»",
        "body": "In standard English, the adjective «different» collocates with «from» («different from one another»), not «with» or «against»."
    },
    ("ingles", 14): {
        "title": "Grammar tip: «Used to» + base verb (infinitive)",
        "body": "After «used to» expressing a past habit, always use the bare infinitive form of the verb (e.g., «used to worry»), without -s or -ing."
    },
    ("ingles_ejemplos", 14): {
        "title": "Grammar tip: «Used to» + base verb (infinitive)",
        "body": "After «used to» expressing a past habit, always use the bare infinitive form of the verb («used to worry»), never third-person -s or progressive -ing."
    },
    ("diseno_software", 4): {
        "title": "Concepto clave: Ciclo de vida iterativo e incremental vs. cascada",
        "body": "El modelo en cascada exige requisitos cerrados desde el inicio; cuando hay incertidumbre o entregas tempranas al cliente, convienen modelos iterativos o ágiles."
    },
    ("diseno_software", 11): {
        "title": "Concepto clave: Pruebas de integración ascendentes vs. descendentes",
        "body": "La integración ascendente (bottom-up) prueba primero los módulos de menor nivel (más críticos o complejos) mediante drivers y luego integra los niveles superiores."
    },
    ("diseno_software", 12): {
        "title": "Concepto clave: Visualización de datos para comparar magnitudes",
        "body": "Los gráficos de barras permiten comparar visualmente cantidades entre categorías discretas sobre una escala común; los circulares sirven para proporciones de un todo y las tablas para consulta exacta."
    },
    ("diseno_software", 15): {
        "title": "Concepto clave: Caja blanca vs. caja negra",
        "body": "Las pruebas de caja blanca verifican la estructura y lógica interna del código (cálculos, ramas, condiciones); las de caja negra evalúan entradas y salidas según requisitos externos."
    },
    ("diseno_software", 16): {
        "title": "Concepto clave: Patrón de diseño Observador (Observer)",
        "body": "Define una dependencia uno-a-muchos entre un Sujeto y múltiples Observadores: cuando cambia el estado del Sujeto, este notifica automáticamente a todos los suscritos."
    },
    ("diseno_software", 24): {
        "title": "Concepto clave: UML — Generalización vs. Composición",
        "body": "La generalización (triángulo hueco) apunta del hijo al padre («es un tipo de»). La composición (rombo relleno) se ubica del lado del todo que contiene o posee las partes."
    },
    ("diseno_software", 25): {
        "title": "Concepto clave: UML Casos de uso — «include» vs. «extend»",
        "body": "«include» modela pasos obligatorios (flecha del caso base al incluido). «extend» modela extensiones opcionales (flecha de la extensión hacia el caso base). La generalización (triángulo hueco) modela variantes."
    },
    ("formulacion_proyectos", 7): {
        "title": "Concepto clave: Ruta crítica en diagramas PERT/CPM",
        "body": "La ruta crítica es el camino más largo entre el inicio y el fin del proyecto; su duración determina la duración mínima total porque ningún retraso en ella puede absorberse."
    },
    ("formulacion_proyectos", 8): {
        "title": "Concepto clave: Cálculo de la ruta crítica",
        "body": "Suma la duración de cada trayectoria completa desde las actividades sin precedente hasta la actividad final: la ruta de mayor duración acumulada es la crítica."
    },
    ("formulacion_proyectos", 13): {
        "title": "Concepto clave: VPN, TIR y TMAR en evaluación financiera",
        "body": "Un proyecto es financieramente viable cuando su TIR supera la TMAR (y su VPN > 0). Entre alternativas mutuamente excluyentes que quepan en el presupuesto, se prioriza la de mayor rentabilidad (mayor VPN/TIR)."
    },
    ("formulacion_proyectos", 15): {
        "title": "Concepto clave: Ruta crítica y holgura cero",
        "body": "Las actividades de la ruta crítica tienen holgura cero: cualquier retraso en alguna de ellas atrasa la fecha final de todo el proyecto."
    },
    ("pensamiento_cientifico_2026", 5): {
        "title": "Concepto clave: Precisión vs. dispersión en distribuciones",
        "body": "Una medición más precisa muestra menor dispersión (pico más estrecho y concentrado alrededor de una única edad), sin picos secundarios distantes."
    },
    ("pensamiento_cientifico_2026", 10): {
        "title": "Concepto clave: Datación bioestratigráfica por coexistencia de fósiles",
        "body": "La edad posible de una capa se acota al rango en que todos los fósiles hallados coexisten y están ausentes los fósiles guía exclusivos de rangos anteriores o posteriores."
    },
    ("pensamiento_cientifico_2026", 12): {
        "title": "Concepto clave: Exactitud vs. precisión en instrumentos",
        "body": "Exactitud es qué tan cerca está la medición del valor real (referencia calibrada X); precisión es qué tan repetibles son los valores entre sí."
    },
    ("pensamiento_cientifico_2026", 16): {
        "title": "Concepto clave: Reducir incertidumbre experimental",
        "body": "Para disminuir la incertidumbre estadística (error estándar o dispersión muestral), la medida metodológica directa es aumentar el tamaño de la muestra bajo las mismas condiciones."
    },
}

ORIGINAL_TABLE_FIGURES: dict[tuple[str, int], str] = {
    ("razonamiento_cuantitativo", 1): "figures/rc_01_tabla.png",
    ("razonamiento_cuantitativo", 2): "figures/rc_01_tabla.png",
    ("razonamiento_cuantitativo", 3): "figures/rc_01_tabla.png",
    ("razonamiento_cuantitativo", 4): "figures/rc_01_tabla.png",
    ("razonamiento_cuantitativo", 5): "figures/rc_01_tabla.png",
    ("razonamiento_cuantitativo", 14): "figures/rc_14_tabla.png",
    ("razonamiento_cuantitativo", 15): "figures/rc_14_tabla.png",
    ("razonamiento_cuantitativo", 16): "figures/rc_14_tabla.png",
    ("razonamiento_cuantitativo", 20): "figures/rc_23_tabla.png",
    ("razonamiento_cuantitativo", 21): "figures/rc_23_tabla.png",
    ("razonamiento_cuantitativo", 22): "figures/rc_23_tabla.png",
    ("razonamiento_cuantitativo", 23): "figures/rc_23_tabla.png",
    ("formulacion_proyectos", 12): "figures/fp_12_tabla.png",
    ("formulacion_proyectos_ejemplos", 3): "figures/fp_12_tabla.png",
    ("formulacion_proyectos", 13): "figures/fp_13_tabla.png",
    ("pensamiento_cientifico_2026", 12): "figures/pc_12_tabla.png",
    ("pensamiento_cientifico_2026", 15): "figures/pc_15_tabla.png",
    ("pensamiento_cientifico_2026", 16): "figures/pc_16_tabla.png",
}


def enrich_questions() -> None:
    for p in sorted(WORK_DATA.glob("*.json")):
        data = json.loads(p.read_text(encoding="utf-8"))
        if "questions" not in data:
            continue
        stem_slug = p.stem

        for q in data["questions"]:
            num = q["number"]

            # 1. Clean redundant "Correcta." / "Incorrecta." prefixes in option_feedback
            ofb = q.get("option_feedback")
            if isinstance(ofb, dict):
                for k, v in list(ofb.items()):
                    if isinstance(v, str):
                        ofb[k] = clean_feedback_prefix(v)

            # 2. Kelsen visual underlines in lectura_critica q17
            if stem_slug == "lectura_critica" and num == 17:
                stem = q.get("stem", "")
                stem = stem.replace(
                    "cualidad posible, pero no necesaria,",
                    "cualidad posible, [[u:pero]] no necesaria,"
                ).replace(
                    "una virtud humana, ya que un hombre",
                    "una virtud humana, [[u:ya que]] un hombre"
                ).replace(
                    " [Nota: en el texto original, las palabras subrayadas son “pero” y “ya que”.]",
                    ""
                )
                q["stem"] = stem

            # 3. Shared Tetra Pak figure on lectura_critica q11
            if stem_slug == "lectura_critica" and num == 11:
                q["figure"] = "figures/lectura_critica_q10.png"

            # 4. Descriptive options for diseno_software q12 and q25 (matching clean diagrams)
            if stem_slug == "diseno_software" and num == 12:
                q["options"] = [
                    {"key": "A", "text": "Diseño A: Tabla con cifras numéricas por producto (primer semestre 2015)."},
                    {"key": "B", "text": "Diseño B: Lista desplegable para consultar un producto a la vez."},
                    {"key": "C", "text": "Diseño C: Gráfico de barras que compara visualmente las ventas de cada grupo."},
                    {"key": "D", "text": "Diseño D: Gráfico circular de proporciones relativas por producto."},
                ]
            if stem_slug == "diseno_software" and num == 25:
                q["options"] = [
                    {"key": "A", "text": "Modelo A: «extend» en consulta y pago; generalización en donación al fondo."},
                    {"key": "B", "text": "Modelo B: «include» en consulta y pago; «extend» en PSE/tarjeta y generalización en donación."},
                    {"key": "C", "text": "Modelo C: «include» en consulta y pago; generalización en PSE/tarjeta; «extend» en donación."},
                    {"key": "D", "text": "Modelo D: asociación hacia consulta, generalización hacia pago y «include» hacia donación."},
                ]

            # 5. Extract editor_note cleanly in diseno_software q15 and formulacion_proyectos q8
            if stem_slug == "diseno_software" and num == 15:
                gfb = q.get("general_feedback", "")
                if "Nota:" in gfb:
                    main_fb, note_part = gfb.split("Nota:", 1)
                    q["general_feedback"] = main_fb.strip()
                    q["editor_note"] = "Nota editorial: " + note_part.strip()

            if stem_slug == "formulacion_proyectos" and num == 8:
                stim = q.get("stimulus", "")
                if "\n\nNota:" in stim:
                    main_stim, note_part = stim.split("\n\nNota:", 1)
                    q["stimulus"] = main_stim.strip()
                    q["editor_note"] = "Nota sobre el cuadernillo original: " + note_part.strip()

            # 6. Original table figure crop for toggle
            orig = ORIGINAL_TABLE_FIGURES.get((stem_slug, num))
            if orig:
                q["original_figure"] = orig

            # 7. Concept tips
            tip = CONCEPT_TIPS.get((stem_slug, num))
            if tip:
                q["concept_tip"] = tip

        p.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
        print("Updated", p.name)


def enrich_comunicacion_escrita() -> None:
    ce_path = WORK_DATA / "comunicacion_escrita.json"
    ce = json.loads(ce_path.read_text(encoding="utf-8"))

    ce["exemplar_evaluations"] = [
        {
            "level": "Nivel Superior (Desempeño Alto)",
            "summary": "Presenta una tesis clara y directa desde el primer párrafo, desarrolla argumentos sólidos y variados (éticos, sociales, legales o económicos), contempla contraargumentos y cierra con una conclusión coherente en registro formal.",
            "feedback": "Excelente articulación mediante conectores lógicos, párrafo temático definido y ortografía cuidada."
        },
        {
            "level": "Nivel Intermedio (Desempeño Medio)",
            "summary": "Adopta una postura comprensible frente a la pregunta, pero sus argumentos pueden ser repetitivos o poco desarrollados. La organización es reconocible aunque con saltos o errores menores de puntuación.",
            "feedback": "Conviene profundizar en el 'por qué' de cada razón, añadir ejemplos concretos y separar claramente introducción, desarrollo y cierre."
        },
        {
            "level": "Nivel Inicial (Desempeño Bajo)",
            "summary": "No responde directamente la pregunta o evade fijar una posición; expone ideas sueltas sin justificación argumentativa o presenta fallas gramaticales que generan ambigüedad.",
            "feedback": "Asegúrate de responder explícitamente si estás de acuerdo o no, respaldar tu postura con al menos dos razones claras y revisar tildes y puntuación."
        }
    ]

    outlines = {
        "ce_2018_1": {
            "pro_outline": "Postura a favor: Autonomía progresiva y libre desarrollo de la personalidad bajo consentimiento informado y acompañamiento médico/familiar.",
            "con_outline": "Postura en contra: Principio del interés superior del menor, madurez psicoemocional aún en formación y riesgos médicos irreversibles en etapa de desarrollo."
        },
        "ce_2018_2": {
            "pro_outline": "Postura a favor: Urgencia de transición energética, reducción de emisiones urbanas y estímulo económico para acelerar la adopción de tecnologías limpias.",
            "con_outline": "Postura en contra: Impacto regresivo en el recaudo fiscal para infraestructura vial y posible beneficio desproporcionado a sectores de mayores ingresos."
        }
    }
    for p in ce.get("prompts", []):
        if p["id"] in outlines:
            p.update(outlines[p["id"]])

    ce_path.write_text(json.dumps(ce, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print("Enriched comunicacion_escrita.json")


def build_resources() -> None:
    docs_map = json.loads((SITE_DATA / "documentos.json").read_text(encoding="utf-8")).get("documents", {})
    specs = [
        ("01_02_Cuadernillo_de_preguntas_Lectura_Critica-_Saber-Pro.pdf", "Cuadernillo de Preguntas: Lectura Crítica", "Lectura Crítica", "lectura_critica", "Cuadernillo Oficial", "#2563eb", "Cuadernillo oficial liberado por el ICFES con 26 preguntas y tabla de respuestas.", ""),
        ("Ejemplos_de_preguntas_explicadas_lectura_critica_saber_pro_2019.pdf", "Ejemplos Explicados: Lectura Crítica", "Lectura Crítica", "lectura_critica", "Preguntas Explicadas", "#2563eb", "Guía pedagógica oficial con justificación de la opción válida y distractores.", ""),
        ("02_02_Cuadernillo_de_preguntas_razonamiento_cuantitativo_saber_pro_2018.pdf", "Cuadernillo de Preguntas: Razonamiento Cuantitativo", "Razonamiento Cuantitativo", "razonamiento_cuantitativo", "Cuadernillo Oficial", "#10b981", "Cuadernillo oficial liberado por el ICFES con 25 preguntas y claves.", ""),
        ("Ejemplos_de_preguntas_explicadas_razonamiento_cuantitativo_saber_pro_2019.pdf", "Ejemplos Explicados: Razonamiento Cuantitativo", "Razonamiento Cuantitativo", "razonamiento_cuantitativo", "Preguntas Explicadas", "#10b981", "Ejemplos comentados con explicación matemática de cada alternativa.", ""),
        ("03_02_Cuadernillo_de_preguntas_competencias_ciudadanas_Saber_Pro_2018.pdf", "Cuadernillo de Preguntas: Competencias Ciudadanas", "Competencias Ciudadanas", "competencias_ciudadanas", "Cuadernillo Oficial", "#f59e0b", "Cuadernillo oficial con 25 preguntas de ciudadanía, Constitución y argumentación.", ""),
        ("Ejemplos_de_preguntas_explicadas_competencias_ciudadanas_saber_pro_2019.pdf", "Ejemplos Explicados: Competencias Ciudadanas", "Competencias Ciudadanas", "competencias_ciudadanas", "Preguntas Explicadas", "#f59e0b", "Guía pedagógica oficial con análisis de opciones válidas y distractores.", ""),
        ("04_02_Cuadernillo_de_preguntas_comunicacion_escrita_Saber_Pro_2018.pdf", "Cuadernillo de Preguntas: Comunicación Escrita", "Comunicación Escrita", "comunicacion_escrita", "Cuadernillo Oficial", "#8b5cf6", "Temas oficiales de ensayo argumentativo con instrucciones y tiempos.", ""),
        ("978-958-11-0988-3_Preguntas_Explicadas_Comunicacion_Escrita_Saber_Pro_2019.pdf", "Preguntas Explicadas: Comunicación Escrita", "Comunicación Escrita", "comunicacion_escrita", "Preguntas Explicadas", "#8b5cf6", "Criterios oficiales de calificación escrita con ejemplos evaluados.", ""),
        ("27-septiembre-ingles-saber-pro-2024.pdf", "Cuadernillo de Preguntas: Inglés (2024)", "Inglés", "ingles", "Cuadernillo Oficial", "#6366f1", "Cuadernillo oficial de Inglés con partes de vocabulario, conversación, Cloze y lectura.", ""),
        ("Ejemplos_de_preguntas_explicadas_Ingles_Saber_Pro_2021.pdf", "Ejemplos Explicados: Inglés", "Inglés", "ingles", "Preguntas Explicadas", "#6366f1", "Ejemplos comentados de las partes de relacionar, conversación y completar textos.", ""),
        ("20-mayo-cuadernillo-pensamiento-cientifico-saber-pro-2026.pdf", "Cuadernillo de Preguntas: Pensamiento Científico (2026)", "Pensamiento Científico", "pensamiento_cientifico", "Cuadernillo Oficial", "#0ea5e9", "Cuadernillo más reciente con 24 preguntas y tabla oficial de respuestas.", ""),
        ("Preguntas_explicadas_Pensamiento_científico_Saber_Pro.pdf", "Preguntas Explicadas: Pensamiento Científico", "Pensamiento Científico", "pensamiento_cientifico", "Preguntas Explicadas", "#0ea5e9", "Ejemplos comentados sobre diseño experimental, modelamiento e interpretación.", ""),
        ("MR_pensamiento_cientifico_Saber_Pro.pdf", "Marco de Referencia: Pensamiento Científico", "Pensamiento Científico", "pensamiento_cientifico", "Marco de Referencia", "#0ea5e9", "Fundamentación conceptual y estructura de competencias evaluadas.", ""),
        ("03_pensamiento_cientifico_Niveles-de-desempeno-pensamiento-cientifico-saber-pro-2018.pdf", "Niveles de Desempeño: Pensamiento Científico", "Pensamiento Científico", "pensamiento_cientifico", "Niveles de Desempeño", "#0ea5e9", "Descriptores oficiales del nivel 1 al 4 en escala de 0 a 300 puntos.", "assets/infografias/niveles_desempeno_pensamiento-1.png"),
        ("Infografia_Pensamiento_Cientifico-_Saber_Pro.pdf", "Infografía: Pensamiento Científico", "Pensamiento Científico", "pensamiento_cientifico", "Infografía Oficial", "#0ea5e9", "Resumen visual de las habilidades y estructura del módulo.", "assets/infografias/infografia_pensamiento_cientifico-1.png"),
        ("14_02_diseno_software_Cuadernillo_de_preguntas_diseno_de_software_saber_pro_2018.pdf", "Cuadernillo de Preguntas: Diseño de Software", "Diseño de Software", "diseno_software", "Cuadernillo Oficial", "#ec4899", "Cuadernillo oficial con 25 preguntas de ingeniería de software y UML.", ""),
        ("Preguntas_explicadas_Diseno_de_software_Saber_Pro.pdf", "Preguntas Explicadas: Diseño de Software", "Diseño de Software", "diseno_software", "Preguntas Explicadas", "#ec4899", "Ejemplos explicados sobre casos de uso, diagramas de dominio y diseño.", ""),
        ("02_diseno_software_MR-Diseno-de-ingenieria-Saber-Pro.pdf", "Marco de Referencia: Diseño de Software", "Diseño de Software", "diseno_software", "Marco de Referencia", "#ec4899", "Competencias, afirmaciones y evidencias del módulo de Diseño de Ingeniería.", ""),
        ("Infografia_Diseno_de_Software_Saber_Pro.pdf", "Infografía: Diseño de Software", "Diseño de Software", "diseno_software", "Infografía Oficial", "#ec4899", "Resumen visual de competencias y estructura del examen.", "assets/infografias/infografia_diseno_software-1.png"),
        ("20_02_Cuadernillo_de_preguntas-formulacion_de_proyectos_de_ingenieria_Saber_Pro_2018.pdf", "Cuadernillo de Preguntas: Formulación de Proyectos", "Formulación de Proyectos", "formulacion_proyectos", "Cuadernillo Oficial", "#d97706", "Cuadernillo oficial con 22 preguntas de evaluación y gestión de proyectos.", ""),
        ("Preguntas_explicadas_Formulacion_de_proyectos_de_ingenieria_Saber_Pro.pdf", "Preguntas Explicadas: Formulación de Proyectos", "Formulación de Proyectos", "formulacion_proyectos", "Preguntas Explicadas", "#d97706", "Ejemplos comentados sobre ética profesional, viabilidad y rentabilidad.", ""),
        ("MR_Formulacion_de_proyectos_de-ingenieria_Saber_Pro.pdf", "Marco de Referencia: Formulación de Proyectos", "Formulación de Proyectos", "formulacion_proyectos", "Marco de Referencia", "#d97706", "Fundamentación teórica y matriz de evaluación del módulo.", ""),
        ("03_formulacion_proyectos_ingenieria_Niveles-de-desempeno-formulacion-de-proyectos-de-ingenieria-saber-pro-2018.pdf", "Niveles de Desempeño: Formulación de Proyectos", "Formulación de Proyectos", "formulacion_proyectos", "Niveles de Desempeño", "#d97706", "Descriptores oficiales de desempeño del nivel 1 al 4 (0–300 puntos).", "assets/infografias/niveles_desempeno_formulacion-1.png"),
        ("Infografia_Formulacion_de_Proyectos_de_Ingenieria_Saber_Pro.pdf", "Infografía: Formulación de Proyectos", "Formulación de Proyectos", "formulacion_proyectos", "Infografía Oficial", "#d97706", "Resumen visual de competencias y porcentajes de evaluación.", "assets/infografias/infografia_formulacion_proyectos-1.png"),
    ]

    resources = []
    for fname, title, mod_name, mod_id, rtype, color, desc, img in specs:
        url = docs_map.get(fname)
        if not url:
            raise KeyError(f"No se encontró URL para {fname} en documentos.json")
        resources.append({
            "id": Path(fname).stem,
            "filename": fname,
            "title": title,
            "module": mod_name,
            "module_id": mod_id,
            "type": rtype,
            "color": color,
            "description": desc,
            "image": img,
            "pdf_url": url,
        })

    (SITE_DATA / "resources.json").write_text(
        json.dumps(resources, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
    )
    print(f"Generated resources.json ({len(resources)} items)")


def sync_to_site() -> None:
    SITE_DATA.mkdir(parents=True, exist_ok=True)
    for p in sorted(WORK_DATA.glob("*.json")):
        shutil.copy2(p, SITE_DATA / p.name)
    print("Synced work/data/*.json -> site/data/")


def main() -> int:
    enrich_questions()
    enrich_comunicacion_escrita()
    build_resources()
    sync_to_site()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
