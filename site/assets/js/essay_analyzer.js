/* ==========================================================================
   essay_analyzer.js — analizador estructural offline de ensayos (rúbrica ICFES)
   con proyección orientativa 0-300, detección de contraargumentos, evidencia,
   riqueza léxica y soporte opcional BYOK (API key propia en sessionStorage).
   Se expone como window.SPEssayAnalyzer.
   ========================================================================== */
(function () {
  'use strict';

  function icfesLevelFor(score300) {
    if (score300 >= 200) return { level: 4, label: 'Nivel 4 (200–300)' };
    if (score300 >= 160) return { level: 3, label: 'Nivel 3 (160–199)' };
    if (score300 >= 126) return { level: 2, label: 'Nivel 2 (126–159)' };
    return { level: 1, label: 'Nivel 1 (0–125)' };
  }

  function analyzeOffline(text, promptQuestion) {
    var clean = String(text || '').trim();
    var words = clean.match(/[A-Za-zÁÉÍÓÚÜÑáéíóúüñ0-9]+/g) || [];
    var wordCount = words.length;

    var paragraphs = clean.split(/\n\s*\n+/).map(function (p) { return p.trim(); }).filter(Boolean);
    if (paragraphs.length <= 1 && clean.indexOf('\n') !== -1) {
      paragraphs = clean.split('\n').map(function (p) { return p.trim(); }).filter(Boolean);
    }
    var sentences = clean.split(/[.!?]+/).map(function (s) { return s.trim(); }).filter(Boolean);
    var lower = clean.toLowerCase();

    var stancePatterns = [
      /\bestoy de acuerdo\b/, /\bno estoy de acuerdo\b/, /\ben contra\b/,
      /\ba favor\b/, /\bconsidero que\b/, /\bsostengo que\b/,
      /\bopino que\b/, /\bmi postura\b/, /\bdesde mi punto de vista\b/,
      /\bse debe\b/, /\bno se debe\b/, /\bresulta necesario\b/,
      /\bconstituye una\b/, /\bes indispensable\b/, /\bes prioritari[oa]\b/
    ];
    var hasStance = stancePatterns.some(function (re) { return re.test(lower); });

    var connectors = [
      'porque', 'puesto que', 'ya que', 'debido a', 'dado que',
      'por lo tanto', 'en consecuencia', 'sin embargo', 'no obstante',
      'por un lado', 'por otro lado', 'además', 'en primer lugar',
      'en conclusión', 'finalmente', 'por ejemplo', 'asimismo',
      'aunque', 'si bien', 'a pesar de'
    ];
    var foundConnectors = connectors.filter(function (c) {
      return new RegExp('\\b' + c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b').test(lower);
    });

    var counterPatterns = [/\bsin embargo\b/, /\bno obstante\b/, /\baunque\b/, /\bsi bien\b/, /\ba pesar de\b/, /\balgunos sectores sostienen\b/];
    var hasCounter = counterPatterns.some(function (re) { return re.test(lower); });

    var evidencePatterns = [/\bpor ejemplo\b/, /\ben el caso de\b/, /\bcomo ocurre\b/, /\bdemuestran que\b/, /\bevidencia\b/, /\bdatos\b/, /\bestudios\b/, /\b\d{2,4}\s*%?\b/];
    var hasEvidence = evidencePatterns.some(function (re) { return re.test(lower); });

    var lastPara = (paragraphs[paragraphs.length - 1] || lower).toLowerCase();
    var hasConclusion = ['en conclusión', 'para concluir', 'en síntesis', 'en resumen', 'por lo tanto', 'finalmente', 'en definitiva']
      .some(function (c) { return lastPara.indexOf(c) !== -1; });

    var stop = { para: 1, como: 1, sobre: 1, entre: 1, esta: 1, este: 1, esos: 1, estas: 1, sean: 1, cual: 1, 'está': 1, acuerdo: 1, colombia: 1, porque: 1, cuando: 1, donde: 1 };
    var qWords = (String(promptQuestion || '').match(/[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]{5,}/g) || [])
      .map(function (w) { return w.toLowerCase(); })
      .filter(function (w) { return !stop[w]; });
    var matchedTopic = qWords.filter(function (w) { return lower.indexOf(w) !== -1; });

    var contentWords = words.map(function (w) { return w.toLowerCase(); }).filter(function (w) { return w.length >= 4 && !stop[w]; });
    var uniqueContent = Object.create(null);
    contentWords.forEach(function (w) { uniqueContent[w] = 1; });
    var lexicalDiversity = contentWords.length
      ? Math.min(100, Math.round((Object.keys(uniqueContent).length / contentWords.length) * 100))
      : 0;

    var paraWordCounts = paragraphs.map(function (p) { return (p.match(/[A-Za-zÁÉÍÓÚÜÑáéíóúüñ0-9]+/g) || []).length; });
    var oversizedPara = paraWordCounts.some(function (n) { return n > 165; });

    var repMatch = lower.match(/\b([a-záéíóúñ]+)\s+\1\b/g) || [];
    var infMatch = lower.match(/\b(xq|pq|q|tmb|osea|ps|xd|jajaja)\b/g) || [];
    var avgLen = Math.round((wordCount / Math.max(1, sentences.length)) * 10) / 10;

    var criteria = [];
    var nextSteps = [];

    /* 1. Planteamiento definido */
    var stanceOk = hasStance && (!qWords.length || matchedTopic.length >= 1) && wordCount >= 80;
    criteria.push({
      criterion: 'Planteamiento definido',
      status: stanceOk ? 'logrado' : (hasStance || matchedTopic.length ? 'parcial' : 'por_mejorar'),
      score: stanceOk ? 100 : (hasStance || matchedTopic.length ? 55 : 20),
      detail: stanceOk
        ? 'Tesis explícita y conectada con el eje temático de la pregunta.'
        : 'Declara tu postura desde el primer párrafo («Sostengo que... / Estoy de acuerdo con...») retomando los términos centrales de la pregunta.'
    });
    if (!stanceOk) nextSteps.push('Abre el primer párrafo con una tesis directa que responda sí/no o defina bajo qué condiciones apoyas la propuesta.');

    /* 2. Organización del texto */
    var orgOk = paragraphs.length >= 3 && hasConclusion && !oversizedPara;
    var orgPartial = paragraphs.length >= 2;
    criteria.push({
      criterion: 'Organización del texto',
      status: orgOk ? 'logrado' : (orgPartial ? 'parcial' : 'por_mejorar'),
      score: orgOk ? 100 : (orgPartial ? 58 : 20),
      detail: orgOk
        ? 'Estructura balanceada en ' + paragraphs.length + ' párrafos con marcador explícito de cierre.'
        : oversizedPara
          ? 'Hay un párrafo demasiado denso (>165 palabras). Divídelo en introducción, argumentos separados y conclusión.'
          : 'Se detectan ' + paragraphs.length + ' párrafo(s). Separa introducción, 2 párrafos de desarrollo y un cierre con «En conclusión,...».'
    });
    if (!orgOk) nextSteps.push('Divide el escrito en al menos 4 bloques visibles (introducción, argumento 1, argumento 2/contraargumento y cierre con «En conclusión»).');

    /* 3. Argumentación */
    var argOk = foundConnectors.length >= 3 && wordCount >= 180 && (hasCounter || hasEvidence);
    var argPartial = foundConnectors.length >= 1 && wordCount >= 90;
    criteria.push({
      criterion: 'Argumentación',
      status: argOk ? 'logrado' : (argPartial ? 'parcial' : 'por_mejorar'),
      score: argOk ? 100 : (argPartial ? 60 : 22),
      detail: argOk
        ? 'Buen tejido argumentativo: ' + foundConnectors.length + ' conectores' +
          (hasCounter ? ', incluye matiz/contraargumento' : '') +
          (hasEvidence ? ' y respaldo con ejemplos.' : '.')
        : 'Usa al menos 3 conectores lógicos, respalda con un caso concreto («por ejemplo...») e introduce un contraargumento («si bien..., sin embargo...»).'
    });
    if (!argOk) nextSteps.push('Añade un párrafo de contraargumento («Aunque algunos sostienen que..., en realidad...») y un ejemplo verificable.');

    /* 4. Forma de expresión */
    var issues = [];
    if (wordCount < 150) issues.push('extensión corta (' + wordCount + ' palabras; meta 250–450)');
    if (sentences.length <= 1 && wordCount > 40) issues.push('faltan puntos seguidos para separar oraciones');
    if (avgLen > 38) issues.push('oraciones muy extensas (promedio ' + avgLen + ' palabras)');
    if (lexicalDiversity > 0 && lexicalDiversity < 45 && wordCount >= 120) issues.push('vocabulario repetitivo (' + lexicalDiversity + '% diversidad)');
    if (repMatch.length) issues.push('palabras duplicadas seguidas');
    if (infMatch.length) issues.push('registro informal (' + infMatch.join(', ') + ')');

    var exprOk = !issues.length && wordCount >= 150;
    var exprPartial = issues.length === 1;
    criteria.push({
      criterion: 'Forma de expresión',
      status: exprOk ? 'logrado' : (exprPartial ? 'parcial' : 'por_mejorar'),
      score: exprOk ? 100 : (exprPartial ? 62 : 25),
      detail: exprOk
        ? 'Registro académico claro (' + wordCount + ' palabras, ' + avgLen + ' palabras/oración, ' + lexicalDiversity + '% diversidad léxica).'
        : 'Por ajustar: ' + issues.join('; ') + '.'
    });
    if (!exprOk && issues.length) nextSteps.push('Revisa forma y fluidez: ' + issues[0] + '.');

    var ptsMap = { logrado: 2, parcial: 1, por_mejorar: 0 };
    var totalPts = criteria.reduce(function (s, c) { return s + ptsMap[c.status]; }, 0);
    var band = totalPts >= 7 ? 'Alto (orientativo)' : (totalPts >= 4 ? 'Medio (orientativo)' : 'Inicial (orientativo)');

    var rawAvg = criteria.reduce(function (s, c) { return s + c.score; }, 0) / criteria.length;
    var bonus = (hasCounter ? 8 : 0) + (hasEvidence ? 7 : 0) + (wordCount >= 260 ? 8 : 0);
    var score300 = wordCount < 20
      ? Math.max(40, Math.round(wordCount * 4))
      : Math.min(285, Math.max(75, Math.round(70 + (rawAvg * 1.95) + bonus)));
    var lvl = icfesLevelFor(score300);

    return {
      mode: 'heuristic_offline',
      disclaimer: 'Diagnóstico estructural orientativo basado en los 4 criterios públicos del ICFES; no sustituye evaluación humana.',
      word_count: wordCount,
      paragraph_count: paragraphs.length,
      sentence_count: sentences.length,
      avg_sentence_words: avgLen,
      lexical_diversity: lexicalDiversity,
      has_counterargument: hasCounter,
      has_evidence: hasEvidence,
      connectors_found: foundConnectors,
      score_300: score300,
      icfes_level: lvl.level,
      icfes_level_label: lvl.label,
      next_steps: nextSteps.slice(0, 3),
      band: band,
      criteria: criteria
    };
  }

  function analyze(text, promptQuestion) {
    if (window.SPStore && window.SPStore.isBackendActive && window.SPStore.isBackendActive()) {
      return fetch('/api/essay/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ essay_text: text, question: promptQuestion })
      }).then(function (r) {
        return r.ok ? r.json() : analyzeOffline(text, promptQuestion);
      }).catch(function () {
        return analyzeOffline(text, promptQuestion);
      });
    }
    return Promise.resolve(analyzeOffline(text, promptQuestion));
  }

  function evaluateWithAI(opts) {
    var provider = (opts && opts.provider) || 'gemini';
    var apiKey = String((opts && opts.apiKey) || '').trim();
    var text = String((opts && opts.text) || '').trim();
    var topic = String((opts && opts.topic) || '').trim();
    var question = String((opts && opts.question) || '').trim();
    var model = String((opts && opts.model) || '').trim();

    if (!apiKey) return Promise.reject(new Error('Ingresa tu API key para usar la evaluación con IA.'));
    if (text.split(/\s+/).filter(Boolean).length < 20) {
      return Promise.reject(new Error('Escribe al menos 20 palabras antes de evaluar con IA.'));
    }

    if (window.SPStore && window.SPStore.isBackendActive && window.SPStore.isBackendActive()) {
      return fetch('/api/essay/evaluate_ai', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          provider: provider,
          api_key: apiKey,
          model: model,
          essay_text: text,
          topic: topic,
          question: question
        })
      }).then(function (r) {
        return r.json().then(function (data) {
          if (!r.ok) throw new Error(data.error || 'No se pudo completar la evaluación con IA.');
          return data;
        });
      });
    }

    if (provider !== 'gemini') {
      return Promise.reject(new Error('En modo estático sin servidor local, solo Gemini permite llamadas directas desde el navegador (CORS). Usa ./start.sh para proxy con DeepSeek.'));
    }

    var useModel = model || 'gemini-2.5-flash';
    var sys = 'Eres un evaluador experto de Comunicación Escrita (ICFES Saber Pro). Responde en JSON con claves: band, summary, strengths (array), improvements (array), criteria (array de {criterion, level, feedback}).';
    var usr = 'Tema: ' + topic + '\nPregunta: ' + question + '\n\nEscrito:\n' + text;
    var url = 'https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(useModel) + ':generateContent?key=' + encodeURIComponent(apiKey);

    return fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: sys }] },
        contents: [{ role: 'user', parts: [{ text: usr }] }],
        generationConfig: { responseMimeType: 'application/json', temperature: 0.3 }
      })
    }).then(function (r) {
      return r.json().then(function (raw) {
        if (!r.ok) throw new Error((raw.error && raw.error.message) || 'Error en la API de Gemini.');
        var content = raw.candidates[0].content.parts[0].text;
        var parsed = JSON.parse(content);
        parsed.mode = 'ai_gemini (' + useModel + ')';
        return parsed;
      });
    });
  }

  window.SPEssayAnalyzer = {
    analyzeOffline: analyzeOffline,
    analyze: analyze,
    evaluateWithAI: evaluateWithAI
  };
})();
