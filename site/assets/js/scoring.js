/* ==========================================================================
   scoring.js — estimación de puntaje, escala 0-300, niveles y retroalimentación.
   Se expone como window.SPScoring.
   ========================================================================== */
(function () {
  'use strict';

  var LEVELS = [
    { min: 86, key: 'avanzado',      name: 'Avanzado',      tone: 'ok',   msg: 'Dominas el módulo. En el examen real este rango corresponde a un desempeño sobresaliente.' },
    { min: 70, key: 'satisfactorio', name: 'Satisfactorio', tone: 'ok',   msg: 'Buen nivel. Revisa los temas donde fallaste para consolidar el rango avanzado.' },
    { min: 50, key: 'minimo',        name: 'Mínimo',        tone: 'warn', msg: 'Vas por buen camino, pero hay vacíos claros. Refuerza las competencias con menor porcentaje.' },
    { min: 0,  key: 'insuficiente',  name: 'Insuficiente',  tone: 'bad',  msg: 'Conviene repasar el módulo con calma antes de presentar un simulacro cronometrado.' }
  ];

  function levelFor(pct) {
    for (var i = 0; i < LEVELS.length; i++) if (pct >= LEVELS[i].min) return LEVELS[i];
    return LEVELS[LEVELS.length - 1];
  }

  function pct(correct, total) {
    if (!total) return 0;
    return Math.round((correct / total) * 1000) / 10;
  }

  function projected300(pctVal) {
    return Math.round((pctVal / 100) * 300);
  }

  var SECONDS_PER_QUESTION = 95;

  function suggestedSeconds(questionCount) {
    return Math.max(120, questionCount * SECONDS_PER_QUESTION);
  }

  function formatClock(totalSeconds) {
    if (totalSeconds == null || isNaN(totalSeconds)) return '--:--';
    var s = Math.max(0, Math.floor(totalSeconds));
    var h = Math.floor(s / 3600);
    var m = Math.floor((s % 3600) / 60);
    var sec = s % 60;
    function pad(n) { return n < 10 ? '0' + n : '' + n; }
    return h > 0 ? h + ':' + pad(m) + ':' + pad(sec) : pad(m) + ':' + pad(sec);
  }

  function formatDuration(seconds) {
    var m = Math.round(seconds / 60);
    if (m < 60) return m + ' min';
    var h = Math.floor(m / 60);
    var r = m % 60;
    return r ? h + ' h ' + r + ' min' : h + ' h';
  }

  function cleanLead(text) {
    return String(text || '').replace(/^(?:Correcta|Incorrecta|Es la opci[óo]n correcta)\s*[:.]\s*/i, '').trim();
  }

  function buildFeedback(question, chosenKey) {
    var correctKey = question.correct;
    if (!correctKey) {
      return {
        noKey: true,
        correct: false,
        correctKey: null,
        chosenKey: chosenKey,
        reason: 'Esta pregunta no tiene una clave de respuesta registrada en el banco, así que no se puede calificar.',
        correctText: '',
        chosenText: '',
        general: question.generalFeedback || '',
        conceptTip: question.conceptTip || null,
        editorNote: question.editorNote || '',
        byOption: question.options.map(function (o) {
          return { key: o.key, text: o.text, feedback: cleanLead(o.feedback || '') };
        }),
        hasPerOption: question.options.some(function (o) { return !!o.feedback; })
      };
    }

    var isCorrect = chosenKey === correctKey;
    var byOption = question.options.map(function (o) {
      return { key: o.key, text: o.text, feedback: cleanLead(o.feedback || '') };
    });
    var hasPerOption = byOption.some(function (o) { return !!o.feedback; });

    var correctOpt = null, chosenOpt = null;
    question.options.forEach(function (o) {
      if (o.key === correctKey) correctOpt = o;
      if (o.key === chosenKey) chosenOpt = o;
    });

    var reason = '';
    if (chosenOpt && chosenOpt.feedback) {
      reason = cleanLead(chosenOpt.feedback);
    } else if (!isCorrect && chosenOpt) {
      reason = 'La opción ' + chosenKey + ' no responde lo que pide el enunciado. Verifica qué información sostiene realmente esa afirmación.';
    }

    return {
      correct: isCorrect,
      correctKey: correctKey,
      chosenKey: chosenKey,
      reason: reason,
      correctText: correctOpt ? correctOpt.text : '',
      chosenText: chosenOpt ? chosenOpt.text : '',
      general: question.generalFeedback || '',
      conceptTip: question.conceptTip || null,
      editorNote: question.editorNote || '',
      byOption: byOption,
      hasPerOption: hasPerOption
    };
  }

  function byCompetency(answers) {
    var map = Object.create(null);
    answers.forEach(function (a) {
      var key = a.moduleId + '||' + a.competency;
      var acc = map[key] || (map[key] = {
        moduleId: a.moduleId, moduleName: a.moduleName, competency: a.competency,
        total: 0, correct: 0
      });
      acc.total += 1;
      if (a.correct) acc.correct += 1;
    });
    return Object.keys(map).map(function (k) {
      var a = map[k];
      a.pct = pct(a.correct, a.total);
      a.level = levelFor(a.pct);
      return a;
    }).sort(function (a, b) {
      if (a.moduleName !== b.moduleName) return a.moduleName < b.moduleName ? -1 : 1;
      return a.pct - b.pct;
    });
  }

  function byModule(answers) {
    var map = Object.create(null);
    answers.forEach(function (a) {
      var acc = map[a.moduleId] || (map[a.moduleId] = { moduleId: a.moduleId, moduleName: a.moduleName, total: 0, correct: 0 });
      acc.total += 1;
      if (a.correct) acc.correct += 1;
    });
    return Object.keys(map).map(function (k) {
      var a = map[k];
      a.pct = pct(a.correct, a.total);
      a.level = levelFor(a.pct);
      return a;
    });
  }

  function summarize(answers, meta) {
    var total = answers.length;
    var correct = answers.filter(function (a) { return a.correct; }).length;
    var score = pct(correct, total);
    var level = levelFor(score);
    var answered = answers.filter(function (a) { return a.chosenKey; }).length;
    var times = answers.filter(function (a) { return a.seconds > 0; }).map(function (a) { return a.seconds; });
    var totalTime = times.reduce(function (s, t) { return s + t; }, 0);

    return {
      meta: meta || {},
      date: new Date().toISOString(),
      total: total,
      correct: correct,
      incorrect: total - correct,
      answered: answered,
      blank: total - answered,
      score: score,
      score300: projected300(score),
      level: level,
      byCompetency: byCompetency(answers),
      byModule: byModule(answers),
      totalTime: totalTime,
      avgTime: times.length ? Math.round(totalTime / times.length) : null
    };
  }

  function recommendations(summary, limit) {
    var weak = summary.byCompetency.filter(function (c) { return c.pct < 70; })
      .sort(function (a, b) { return a.pct - b.pct; });
    var out = [];
    weak.slice(0, limit || 4).forEach(function (c) {
      out.push({
        title: c.competency,
        moduleName: c.moduleName,
        moduleId: c.moduleId,
        pct: c.pct,
        text: 'Acertaste ' + c.correct + ' de ' + c.total + ' (' + c.pct + ' %). Filtra este módulo por esta competencia en Práctica y repite el bloque.'
      });
    });
    if (!out.length && summary.total) {
      out.push({
        title: 'Sin debilidades marcadas',
        moduleName: 'General',
        pct: summary.score,
        text: 'Todas las competencias evaluadas quedaron por encima del 70 %. Sube la exigencia con un simulacro completo cronometrado.'
      });
    }
    return out;
  }

  window.SPScoring = {
    LEVELS: LEVELS,
    SECONDS_PER_QUESTION: SECONDS_PER_QUESTION,
    levelFor: levelFor,
    pct: pct,
    projected300: projected300,
    suggestedSeconds: suggestedSeconds,
    formatClock: formatClock,
    formatDuration: formatDuration,
    buildFeedback: buildFeedback,
    byCompetency: byCompetency,
    byModule: byModule,
    summarize: summarize,
    recommendations: recommendations
  };
})();
