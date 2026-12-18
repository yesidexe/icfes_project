/* ==========================================================================
   essay_analyzer.js — analizador estructural offline de ensayos (rúbrica ICFES)
   + soporte opcional de evaluación con IA usando la API key propia del usuario.
   Se expone como window.SPEssayAnalyzer.
   ========================================================================== */
(function () {
  'use strict';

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
      /\bse debe\b/, /\bno se debe\b/, /\bresulta necesario\b/
    ];
    var hasStance = stancePatterns.some(function (re) { return re.test(lower); });

    var connectors = [
      'porque', 'puesto que', 'ya que', 'debido a', 'dado que',
      'por lo tanto', 'en consecuencia', 'sin embargo', 'no obstante',
      'por un lado', 'por otro lado', 'además', 'en primer lugar',
      'en conclusión', 'finalmente', 'por ejemplo', 'asimismo'
    ];
    var foundConnectors = connectors.filter(function (c) {
      return new RegExp('\\b' + c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b').test(lower);
    });

    var lastPara = (paragraphs[paragraphs.length - 1] || lower).toLowerCase();
    var hasConclusion = ['en conclusión', 'para concluir', 'en síntesis', 'en resumen', 'por lo tanto', 'finalmente', 'en definitiva']
      .some(function (c) { return lastPara.indexOf(c) !== -1; });

    var stop = { para: 1, como: 1, sobre: 1, entre: 1, esta: 1, este: 1, esos: 1, estas: 1, sean: 1, cual: 1, 'está': 1, acuerdo: 1, colombia: 1 };
    var qWords = (String(promptQuestion || '').match(/[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]{5,}/g) || [])
      .map(function (w) { return w.toLowerCase(); })
      .filter(function (w) { return !stop[w]; });
    var matchedTopic = qWords.filter(function (w) { return lower.indexOf(w) !== -1; });

    var repMatch = lower.match(/\b([a-záéíóúñ]+)\s+\1\b/g) || [];
    var infMatch = lower.match(/\b(xq|pq|q|tmb|osea|ps|xd|jajaja)\b/g) || [];
    var avgLen = Math.round((wordCount / Math.max(1, sentences.length)) * 10) / 10;

    var criteria = [];
    var stanceOk = hasStance && (!qWords.length || matchedTopic.length >= 1);
    criteria.push({
      criterion: 'Planteamiento definido',
      status: stanceOk ? 'logrado' : (hasStance || matchedTopic.length ? 'parcial' : 'por_mejorar'),
      detail: stanceOk
        ? 'Se identifica una postura explícita vinculada al tema de la pregunta.'
        : 'Haz explícita tu tesis desde el inicio («Estoy de acuerdo / No estoy de acuerdo con...») y menciona directamente el tema preguntado.'
    });

    var orgOk = paragraphs.length >= 3 && hasConclusion;
    var orgPartial = paragraphs.length >= 2;
    criteria.push({
      criterion: 'Organización del texto',
      status: orgOk ? 'logrado' : (orgPartial ? 'parcial' : 'por_mejorar'),
      detail: orgOk
        ? 'Estructura clara en ' + paragraphs.length + ' párrafos con marcador de cierre.'
        : 'Se detectan ' + paragraphs.length + ' párrafo(s). Separa introducción, desarrollo (2+ párrafos) y conclusión explícita.'
    });

    var argOk = foundConnectors.length >= 3 && wordCount >= 180;
    var argPartial = foundConnectors.length >= 1 && wordCount >= 90;
    criteria.push({
      criterion: 'Argumentación',
      status: argOk ? 'logrado' : (argPartial ? 'parcial' : 'por_mejorar'),
      detail: argOk
        ? 'Se identificaron ' + foundConnectors.length + ' conectores argumentativos (' + foundConnectors.slice(0, 5).join(', ') + ').'
        : 'Refuerza tus razones con conectores lógicos («porque», «puesto que», «sin embargo», «por ejemplo», «por lo tanto»).'
    });

    var issues = [];
    if (wordCount < 150) issues.push('extensión corta (' + wordCount + ' palabras; sugerido 250–450)');
    if (sentences.length <= 1 && wordCount > 40) issues.push('faltan puntos seguidos para dividir oraciones');
    if (avgLen > 38) issues.push('oraciones muy extensas (promedio ' + avgLen + ' palabras)');
    if (repMatch.length) issues.push('palabras repetidas seguidas');
    if (infMatch.length) issues.push('registro informal o abreviaturas (' + infMatch.join(', ') + ')');

    criteria.push({
      criterion: 'Forma de expresión',
      status: !issues.length ? 'logrado' : (issues.length === 1 ? 'parcial' : 'por_mejorar'),
      detail: !issues.length
        ? 'Redacción clara (' + wordCount + ' palabras, promedio ' + avgLen + ' palabras/oración).'
        : 'Revisa: ' + issues.join('; ') + '.'
    });

    var ptsMap = { logrado: 2, parcial: 1, por_mejorar: 0 };
    var totalPts = criteria.reduce(function (s, c) { return s + ptsMap[c.status]; }, 0);
    var band = totalPts >= 7 ? 'Alto (orientativo)' : (totalPts >= 4 ? 'Medio (orientativo)' : 'Inicial (orientativo)');

    return {
      mode: 'heuristic_offline',
      disclaimer: 'Diagnóstico estructural automático (orientativo; no reemplaza la calificación oficial del ICFES).',
      word_count: wordCount,
      paragraph_count: paragraphs.length,
      sentence_count: sentences.length,
      avg_sentence_words: avgLen,
      connectors_found: foundConnectors,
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
