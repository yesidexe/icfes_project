/* ==========================================================================
   modes/essay.js — Taller de Comunicación Escrita con cronómetro por fases,
   rúbrica oficial, ejemplos calificados, analizador estructural automático
   e integración opcional con IA (API key propia).
   Se expone como window.SPEssay.
   ========================================================================== */
(function () {
  'use strict';

  var el = window.SPUI.el;
  var UI = window.SPUI;
  var RECOMMENDED_WORDS = 300;

  function wordCount(text) {
    var t = String(text || '').trim();
    if (!t) return 0;
    return t.split(/\s+/).filter(function (w) { return /[\wáéíóúñÁÉÍÓÚÑ]/.test(w); }).length;
  }

  function promptsIndex() {
    var bank = window.SPBank.loaded();
    return (bank && bank.essays) ? bank.essays : { prompts: [], rubric: [], exemplars: [] };
  }

  function listView() {
    var data = promptsIndex();
    var wrap = el('div');

    wrap.appendChild(el('div', { class: 'section__head' }, [
      el('h1', { text: 'Taller de Comunicación Escrita' }),
      el('p', { text: 'Redacción argumentativa cronometrada (10 min planeación + 30 min escritura) con diagnóstico estructural y rúbrica.' })
    ]));

    if (!data.prompts.length) {
      wrap.appendChild(UI.emptyState('Sin temas cargados', 'No se encontraron temas de escritura en el banco.'));
      window.SPApp.render(wrap);
      return wrap;
    }

    var grid = el('div', { class: 'grid grid--2 section' });
    data.prompts.forEach(function (p) {
      grid.appendChild(el('div', { class: 'module-card' }, [
        el('div', { class: 'module-card__top' }, [
          el('div', { class: 'module-card__icon' }, [UI.icon('pen')]),
          el('div', null, [
            el('h3', { text: p.topic || ('Tema ' + p.number) }),
            el('div', { class: 'module-card__meta' }, [
              el('span', { text: '10 min planeación + 30 min redacción' })
            ])
          ])
        ]),
        el('p', { class: 'module-card__desc', text: shorten(p.question, 220) }),
        el('div', { class: 'module-card__actions' }, [
          (function () {
            var b = el('button', { class: 'btn btn--accent', type: 'button', text: 'Escribir sobre este tema' });
            b.addEventListener('click', function () { openEditor(p); });
            return b;
          })()
        ])
      ]));
    });
    wrap.appendChild(grid);

    if (data.exemplars && data.exemplars.length) {
      var exCard = el('div', { class: 'card section' }, [
        el('h2', { text: 'Referentes de desempeño (ejemplos calificados ICFES)' }),
        el('p', { class: 'muted small', text: 'Compara los rasgos típicos de cada nivel antes de redactar tu escrito.' })
      ]);
      var exGrid = el('div', { class: 'grid grid--3' });
      data.exemplars.forEach(function (ex) {
        exGrid.appendChild(el('div', { class: 'essay-criterion-card' }, [
          el('strong', { style: 'display:block;margin-bottom:6px', text: ex.level }),
          el('p', { class: 'small', text: ex.summary }),
          el('p', { class: 'small muted mb-0', text: 'Criterio: ' + ex.feedback })
        ]));
      });
      exCard.appendChild(exGrid);
      wrap.appendChild(exCard);
    }

    if (data.rubric && data.rubric.length) {
      var rubricCard = el('div', { class: 'card section' }, [
        el('h2', { text: 'Criterios oficiales de calificación' }),
        el('p', { class: 'muted small', text: 'El ICFES evalúa estos cuatro aspectos mediante pares contrastivos.' })
      ]);
      var list = el('ul', { class: 'rubric' });
      data.rubric.forEach(function (c) {
        var li = el('li', null, [
          el('div', { class: 'rubric__name', text: c.criterion }),
          el('div', { class: 'rubric__desc', text: c.description || '' })
        ]);
        if (c.levels && c.levels.length) {
          var lv = el('div', { class: 'levels' });
          c.levels.forEach(function (l) { lv.appendChild(el('span', { class: 'badge badge--muted', text: l.level })); });
          li.appendChild(lv);
        }
        list.appendChild(li);
      });
      rubricCard.appendChild(list);
      wrap.appendChild(rubricCard);
    }

    var essays = window.SPStore.essays();
    if (essays.length) {
      var saved = el('div', { class: 'card section' }, [
        el('h2', { text: 'Tus escritos guardados' }),
        el('p', { class: 'muted small', text: 'Puedes descargarlos o cargarlos de nuevo en el editor para seguir puliéndolos.' })
      ]);
      essays.slice(0, 8).forEach(function (e) {
        var det = el('details', { class: 'review-item' });
        det.appendChild(el('summary', null, [
          el('span', { text: e.topic || 'Escrito' }),
          el('span', { class: 'badge badge--muted', text: (e.words || 0) + ' palabras' }),
          e.analysis && e.analysis.band ? el('span', { class: 'badge badge--accent', text: e.analysis.band }) : null,
          el('span', { class: 'small muted', text: new Date(e.date).toLocaleString('es-CO') })
        ]));
        det.appendChild(el('div', { class: 'review-item__body' }, [
          el('p', { class: 'small muted', text: 'Autoevaluación: ' + (e.rubricSummary || 'sin registrar') }),
          el('div', { class: 'row' }, [
            (function () {
              var b = el('button', { class: 'btn btn--ghost btn--sm', type: 'button', text: 'Descargar .txt' });
              b.addEventListener('click', function () { downloadText(e); });
              return b;
            })(),
            (function () {
              var b = el('button', { class: 'btn btn--ghost btn--sm', type: 'button', text: 'Cargar en el editor' });
              var prompt = data.prompts.filter(function (p) { return p.id === e.promptId; })[0] || data.prompts[0];
              b.addEventListener('click', function () { openEditor(prompt, e.text); });
              return b;
            })()
          ]),
          el('pre', { class: 'small', style: 'white-space:pre-wrap;margin-top:12px', text: e.text })
        ]));
        saved.appendChild(det);
      });
      wrap.appendChild(saved);
    }

    window.SPApp.render(wrap);
    return wrap;
  }

  function shorten(s, n) {
    var t = String(s || '');
    return t.length > n ? t.slice(0, n - 1).trim() + '…' : t;
  }

  function downloadText(essay) {
    var header = [
      'Criterio — Módulo de Comunicación escrita',
      'Tema: ' + (essay.topic || ''),
      'Pregunta: ' + (essay.question || ''),
      'Fecha: ' + new Date(essay.date).toLocaleString('es-CO'),
      'Palabras: ' + (essay.words || 0),
      'Autoevaluación: ' + (essay.rubricSummary || 'sin registrar'),
      '',
      '--- TEXTO ---',
      ''
    ].join('\n');
    var blob = new Blob([header + essay.text], { type: 'text/plain;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = 'escrito-' + (essay.promptId || 'saber-pro') + '.txt';
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  function openEditor(prompt, initialText) {
    var data = promptsIndex();
    var rubric = data.rubric || [];
    var planSeconds = 10 * 60;
    var writeSeconds = 30 * 60;

    var phase = 'planeacion';
    var remaining = planSeconds;
    var timerId = null;
    var startedAt = Date.now();
    var lastAnalysis = null;

    var view = el('div');
    view.appendChild(el('div', { class: 'section__head' }, [
      el('h1', { text: prompt.topic || 'Tema de escritura' }),
      el('p', { class: 'muted', text: 'Redacta un texto argumentativo con introducción, desarrollo y conclusión.' })
    ]));

    var editor = el('div', { class: 'editor' });
    var left = el('div', { class: 'stack' });

    var statement = el('div', { class: 'card' }, [
      el('h3', { text: 'Situación y pregunta oficial' }),
      el('div', { class: 'stimulus', style: 'margin-bottom:14px' }, [
        el('div', { class: 'stimulus__label', text: 'Consigna' }),
        el('div', { class: 'stimulus__body' }, [
          el('p', { text: prompt.situation || '' }),
          el('p', { html: '<strong>' + UI.esc(prompt.question || '') + '</strong>' })
        ])
      ]),
      prompt.pro_outline ? el('p', { class: 'small muted', text: prompt.pro_outline }) : null,
      prompt.con_outline ? el('p', { class: 'small muted mb-0', text: prompt.con_outline }) : null
    ]);
    left.appendChild(statement);

    var textarea = el('textarea', {
      id: 'essayText',
      placeholder: 'Escribe aquí tu texto argumentativo:\n\nIntroducción — presenta el tema y define tu postura.\n\nDesarrollo — expón dos o tres argumentos con razones o ejemplos.\n\nConclusión — retoma tu tesis y cierra de forma coherente.',
      spellcheck: 'true',
      'aria-label': 'Texto del ensayo'
    });
    if (initialText) textarea.value = initialText;

    var counter = el('span', { class: 'small muted' });
    var timeLeftLabel = el('span', { class: 'small' });

    function updateCounter() {
      var w = wordCount(textarea.value);
      counter.className = w >= RECOMMENDED_WORDS ? 'small' : 'small muted';
      counter.textContent = w + ' palabras' + (w >= RECOMMENDED_WORDS ? ' · meta alcanzada' : ' (sugerido: ' + RECOMMENDED_WORDS + '+)');
    }
    textarea.addEventListener('input', UI.debounce(updateCounter, 150));

    var analysisHost = el('div', { style: 'margin-top:16px' });

    var analyzeBtn = el('button', { class: 'btn btn--ghost', type: 'button' }, [
      UI.icon('spark', 'ui-icon--sm'),
      el('span', { text: 'Diagnosticar estructura' })
    ]);
    analyzeBtn.addEventListener('click', function () {
      var text = textarea.value.trim();
      if (wordCount(text) < 15) { UI.toast('Escribe al menos 15 palabras para ejecutar el diagnóstico.'); return; }
      window.SPEssayAnalyzer.analyze(text, prompt.question).then(function (res) {
        lastAnalysis = res;
        renderAnalysis(analysisHost, res);
      });
    });

    var writeCard = el('div', { class: 'card' }, [
      el('h3', { text: 'Tu texto' }),
      textarea,
      el('div', { class: 'editor__meta' }, [counter, timeLeftLabel]),
      el('div', { class: 'row', style: 'margin-top:14px' }, [analyzeBtn]),
      analysisHost
    ]);
    left.appendChild(writeCard);

    /* Evaluación opcional con IA (API Key propia en sessionStorage) */
    var aiHost = el('div', { style: 'margin-top:12px' });
    var providerSel = el('select', { class: 'form-select', style: 'max-width:240px', 'aria-label': 'Proveedor de IA' }, [
      el('option', { value: 'gemini', text: 'Google Gemini (API Key propia)' }),
      el('option', { value: 'deepseek', text: 'DeepSeek (API Key propia, vía servidor local)' })
    ]);
    var keyInput = el('input', {
      type: 'password',
      class: 'form-input',
      style: 'max-width:300px',
      placeholder: 'Pega tu API key (solo sesión actual)',
      value: (function () { try { return sessionStorage.getItem('sp.byok') || ''; } catch (e) { return ''; } })()
    });
    keyInput.addEventListener('input', function () {
      try { sessionStorage.setItem('sp.byok', keyInput.value); } catch (e) { /* ignorar */ }
    });
    var aiBtn = el('button', { class: 'btn btn--ghost btn--sm', type: 'button', text: 'Evaluar con IA (opcional)' });
    aiBtn.addEventListener('click', function () {
      var text = textarea.value.trim();
      aiBtn.disabled = true;
      aiBtn.textContent = 'Evaluando…';
      window.SPEssayAnalyzer.evaluateWithAI({
        provider: providerSel.value,
        apiKey: keyInput.value,
        text: text,
        topic: prompt.topic,
        question: prompt.question
      }).then(function (res) {
        renderAIAnalysis(aiHost, res);
      }).catch(function (err) {
        aiHost.innerHTML = '';
        aiHost.appendChild(UI.errorPanel('No se pudo evaluar con IA', err.message));
      }).then(function () {
        aiBtn.disabled = false;
        aiBtn.textContent = 'Evaluar con IA (opcional)';
      });
    });

    var aiDetails = el('details', { class: 'card' }, [
      el('summary', { style: 'cursor:pointer;font-weight:700', text: 'Evaluación cualitativa con IA (opcional, con tu propia API Key)' }),
      el('div', { style: 'margin-top:12px' }, [
        el('p', { class: 'small muted', text: 'Tu clave se guarda únicamente en sessionStorage de esta pestaña y nunca se sube al repositorio ni a bases de datos.' }),
        el('div', { class: 'row' }, [providerSel, keyInput, aiBtn]),
        aiHost
      ])
    ]);
    left.appendChild(aiDetails);

    /* Autoevaluación manual con rúbrica */
    var scores = Object.create(null);
    var rubricCard = el('div', { class: 'card' }, [
      el('h2', { text: 'Autoevaluación con rúbrica ICFES' }),
      el('p', { class: 'muted small', text: 'Marca cada criterio y guarda tu escrito en el historial.' })
    ]);
    var rubricList = el('ul', { class: 'rubric' });
    rubric.forEach(function (c) {
      var li = el('li', null, [
        el('div', { class: 'rubric__name', text: c.criterion }),
        el('div', { class: 'rubric__desc', text: c.description || '' })
      ]);
      var levels = el('div', { class: 'levels' });
      (c.levels || []).forEach(function (l) {
        var b = el('button', { class: 'level-btn', type: 'button', text: l.level, title: l.description || '' });
        b.setAttribute('aria-pressed', 'false');
        b.addEventListener('click', function () {
          scores[c.criterion] = l.level;
          UI.$$('.level-btn', levels).forEach(function (x) { x.setAttribute('aria-pressed', 'false'); });
          b.setAttribute('aria-pressed', 'true');
        });
        levels.appendChild(b);
      });
      li.appendChild(levels);
      rubricList.appendChild(li);
    });
    rubricCard.appendChild(rubricList);

    var saveBtn = el('button', { class: 'btn btn--accent', type: 'button', text: 'Guardar escrito y evaluación' });
    saveBtn.addEventListener('click', function () {
      var text = textarea.value.trim();
      if (wordCount(text) < 30) { UI.toast('Escribe al menos 30 palabras antes de guardar.'); return; }
      var summary = Object.keys(scores).map(function (k) { return k + ': ' + scores[k]; }).join(' · ') || 'sin registrar';
      var autoRes = lastAnalysis || window.SPEssayAnalyzer.analyzeOffline(text, prompt.question);
      window.SPStore.addEssay({
        promptId: prompt.id,
        topic: prompt.topic,
        question: prompt.question,
        text: text,
        words: wordCount(text),
        rubric: Object.assign({}, scores),
        rubricSummary: summary,
        analysis: autoRes,
        seconds: Math.round((Date.now() - startedAt) / 1000)
      });
      UI.toast('Escrito guardado correctamente.');
      window.SPApp.navigate('#/escritura');
    });
    rubricCard.appendChild(el('div', { class: 'row', style: 'margin-top:16px' }, [saveBtn]));
    left.appendChild(rubricCard);

    var aside = el('div', { class: 'stack' });
    var clockPanel = el('div', { class: 'panel' });
    aside.appendChild(clockPanel);

    var planArea = el('textarea', {
      id: 'essayPlan',
      placeholder: 'Lluvia de ideas: tu tesis, 2-3 argumentos y un ejemplo por argumento (no se califica).',
      style: 'min-height:130px;font-size:.9rem',
      'aria-label': 'Notas de planeación'
    });
    aside.appendChild(el('div', { class: 'panel' }, [
      el('h3', { text: 'Planeación (borrador libre)' }),
      planArea
    ]));

    aside.appendChild(el('div', { class: 'panel' }, [
      el('h3', { text: 'Estructura sugerida' }),
      el('ol', { class: 'small muted', style: 'padding-left:18px;margin-bottom:0' }, [
        el('li', null, [el('strong', { text: 'Introducción. ' }), el('span', { text: 'Presenta el problema y define tu posición.' })]),
        el('li', null, [el('strong', { text: 'Desarrollo. ' }), el('span', { text: '2 o 3 párrafos, cada uno con un argumento y ejemplo.' })]),
        el('li', null, [el('strong', { text: 'Conclusión. ' }), el('span', { text: 'Retoma tu postura y cierra sin abrir temas nuevos.' })])
      ])
    ]));

    editor.appendChild(left);
    editor.appendChild(aside);
    view.appendChild(editor);

    var phaseBtn = el('button', { class: 'btn btn--block', type: 'button', text: 'Pasar a redacción' });
    var resetBtn = el('button', { class: 'btn btn--ghost btn--block', type: 'button', text: 'Reiniciar cronómetro' });

    function renderClock() {
      clockPanel.innerHTML = '';
      clockPanel.appendChild(el('h3', { text: phase === 'planeacion' ? 'Fase: planeación' : 'Fase: redacción' }));
      clockPanel.appendChild(el('div', { class: 'timer' + (remaining <= 60 ? ' timer--low' : ''), text: window.SPScoring.formatClock(remaining) }));
      clockPanel.appendChild(el('p', { class: 'small muted', text: phase === 'planeacion' ? '10 min sugeridos para organizar ideas.' : '30 min sugeridos para redactar.' }));
      clockPanel.appendChild(el('div', { class: 'stack', style: 'margin-top:12px' }, [phaseBtn, resetBtn]));
      timeLeftLabel.textContent = (phase === 'planeacion' ? 'Planeación' : 'Redacción') + ': ' + window.SPScoring.formatClock(remaining);
    }

    function tick() {
      remaining -= 1;
      if (remaining <= 0) {
        if (phase === 'planeacion') {
          switchPhase('redaccion');
          UI.toast('Fin de la planeación: comienza la redacción.');
        } else {
          clearInterval(timerId);
          timerId = null;
          remaining = 0;
          renderClock();
          timeLeftLabel.textContent = '¡Tiempo agotado!';
          UI.toast('Se agotó el tiempo de redacción.');
          return;
        }
      }
      renderClock();
    }

    function switchPhase(next) {
      phase = next;
      remaining = next === 'planeacion' ? planSeconds : writeSeconds;
      phaseBtn.textContent = next === 'planeacion' ? 'Pasar a redacción' : 'Reiniciar redacción';
      renderClock();
    }

    phaseBtn.addEventListener('click', function () {
      if (phase === 'planeacion') switchPhase('redaccion');
      else { remaining = writeSeconds; renderClock(); }
    });
    resetBtn.addEventListener('click', function () { switchPhase('planeacion'); });

    renderClock();
    updateCounter();
    timerId = setInterval(tick, 1000);

    window.SPApp.render(view, { teardown: function () { if (timerId) clearInterval(timerId); } });
    setTimeout(function () { textarea.focus(); }, 50);
  }

  function renderAnalysis(host, res) {
    host.innerHTML = '';
    var badgeTone = { logrado: 'ok', parcial: 'warn', por_mejorar: 'bad' };
    var badgeLabel = { logrado: 'Logrado', parcial: 'Parcial', por_mejorar: 'Por mejorar' };

    var box = el('div', { class: 'essay-scorecard' }, [
      el('div', { class: 'row row--between' }, [
        el('strong', { class: 'inline-with-icon' }, [
          UI.icon('spark', 'ui-icon--sm'),
          el('span', { text: 'Diagnóstico estructural · ' + res.band })
        ]),
        res.icfes_level_label ? UI.badge(res.icfes_level_label, res.icfes_level >= 3 ? 'ok' : (res.icfes_level === 2 ? 'warn' : 'muted')) : null
      ])
    ]);

    var metrics = el('div', { class: 'essay-scorecard__metrics' }, [
      UI.statBlock(res.score_300 ? (res.score_300 + ' / 300') : res.band, 'Proyección orientativa'),
      UI.statBlock(res.word_count + ' pal.', res.paragraph_count + ' párrafo(s)'),
      UI.statBlock((res.connectors_found || []).length, 'Conectores lógicos'),
      UI.statBlock((res.lexical_diversity != null ? res.lexical_diversity + ' %' : '—'), 'Diversidad léxica')
    ]);
    box.appendChild(metrics);

    var signals = el('div', { class: 'row', style: 'gap:6px;margin-bottom:8px' }, [
      UI.badge(res.has_counterargument ? 'Con contraargumento' : 'Sin contraargumento', res.has_counterargument ? 'ok' : 'muted'),
      UI.badge(res.has_evidence ? 'Con evidencia / ejemplo' : 'Falta ejemplo concreto', res.has_evidence ? 'ok' : 'warn')
    ]);
    box.appendChild(signals);

    var grid = el('div', { class: 'essay-analysis-grid' });
    (res.criteria || []).forEach(function (c) {
      var pct = c.score != null ? c.score : (c.status === 'logrado' ? 100 : (c.status === 'parcial' ? 58 : 22));
      grid.appendChild(el('div', { class: 'essay-criterion-card' }, [
        el('div', { class: 'row row--between', style: 'margin-bottom:6px' }, [
          el('strong', { class: 'small', text: c.criterion }),
          UI.badge(badgeLabel[c.status] || c.status, badgeTone[c.status] || 'muted')
        ]),
        el('div', { style: 'margin-bottom:8px' }, [UI.pctBar(pct, badgeTone[c.status] || 'warn')]),
        el('p', { class: 'small muted mb-0', text: c.detail })
      ]));
    });
    box.appendChild(grid);

    if (Array.isArray(res.next_steps) && res.next_steps.length) {
      var stepsList = el('ul', { class: 'small', style: 'margin:12px 0 4px;padding-left:18px' });
      res.next_steps.forEach(function (st) { stepsList.appendChild(el('li', { text: st })); });
      box.appendChild(el('div', { style: 'margin-top:12px' }, [
        el('strong', { class: 'small', text: 'Prioridad de mejora:' }),
        stepsList
      ]));
    }

    box.appendChild(el('p', { class: 'small muted mb-0', style: 'margin-top:8px', text: res.disclaimer }));
    host.appendChild(box);
  }

  function renderAIAnalysis(host, res) {
    host.innerHTML = '';
    var box = el('div', { class: 'notice notice--ok', style: 'margin-top:12px' }, [
      el('strong', { text: 'Evaluación IA (' + (res.mode || 'IA') + ') — ' + (res.band || '') }),
      el('p', { class: 'small', style: 'margin-top:6px', text: res.summary || '' })
    ]);
    if (Array.isArray(res.strengths) && res.strengths.length) {
      box.appendChild(el('p', { class: 'small', html: '<strong>Fortalezas:</strong> ' + UI.esc(res.strengths.join(' · ')) }));
    }
    if (Array.isArray(res.improvements) && res.improvements.length) {
      box.appendChild(el('p', { class: 'small', html: '<strong>Por mejorar:</strong> ' + UI.esc(res.improvements.join(' · ')) }));
    }
    if (Array.isArray(res.criteria) && res.criteria.length) {
      var grid = el('div', { class: 'essay-analysis-grid' });
      res.criteria.forEach(function (c) {
        grid.appendChild(el('div', { class: 'essay-criterion-card' }, [
          el('strong', { class: 'small', text: (c.criterion || '') + ' (' + (c.level || '') + ')' }),
          el('p', { class: 'small muted mb-0', text: c.feedback || '' })
        ]));
      });
      box.appendChild(grid);
    }
    host.appendChild(box);
  }

  window.SPEssay = { listView: listView, openEditor: openEditor, wordCount: wordCount };
})();
