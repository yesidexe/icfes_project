/* ==========================================================================
   app.js — enrutador SPA, vistas principales (Inicio, Explicadas, Progreso,
   Material, Resultados) y gestión de tema/sonido/sesiones.
   Se expone como window.SPApp.
   ========================================================================== */
(function () {
  'use strict';

  var el = window.SPUI.el;
  var UI = window.SPUI;
  var app = {
    viewEl: null,
    teardown: null,
    ultimaSesion: null
  };

  /* ------------------------------------------------------------ navegación */

  function navigate(hash) {
    if (location.hash === hash) route();
    else location.hash = hash;
  }

  function currentRoute() {
    var h = location.hash || '#/';
    return h.replace(/^#/, '') || '/';
  }

  function route() {
    if (app.teardown) { try { app.teardown(); } catch (e) { /* ignorar */ } app.teardown = null; }

    var path = currentRoute();
    var parts = path.split('/').filter(Boolean);
    var root = parts[0] || 'home';

    UI.$$('[data-route]').forEach(function (a) {
      var r = a.getAttribute('data-route');
      if (r === root) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    });

    if (root === 'home') return homeView();
    if (root === 'practica') return window.SPPractice.setupView();
    if (root === 'simulacro') return window.SPExam.setupView();
    if (root === 'explicadas') return explicadasView();
    if (root === 'escritura') return window.SPEssay.listView();
    if (root === 'progreso') return progressView();
    if (root === 'material') return materialView();
    if (root === 'resultados') return progressView();

    homeView();
  }

  function render(node, opts) {
    if (app.teardown) { try { app.teardown(); } catch (e) { /* ignorar */ } }
    app.teardown = (opts && opts.teardown) || null;
    app.viewEl.innerHTML = '';
    app.viewEl.classList.remove('view--enter');
    void app.viewEl.offsetWidth;
    app.viewEl.appendChild(node);
    app.viewEl.classList.add('view--enter');
    window.scrollTo({ top: 0, behavior: 'auto' });
    app.viewEl.focus({ preventScroll: true });
  }

  function btn(label, cls, onClick) {
    var b = el('button', { class: cls || 'btn', type: 'button', text: label });
    b.addEventListener('click', onClick);
    return b;
  }

  /* ------------------------------------------------------------------ inicio */

  function homeView() {
    var bank = window.SPBank.loaded();
    var totals = window.SPBank.totals();
    var wrap = el('div');

    var recent = window.SPStore.last10Accuracy();
    var sessions = window.SPStore.sessions();
    var failedIds = window.SPStore.failedQuestionIds();

    var heroCanvas = el('canvas', { class: 'hero__canvas', 'aria-hidden': 'true' });
    wrap.appendChild(el('section', { class: 'hero' }, [
      heroCanvas,
      el('div', { class: 'hero__content' }, [
        el('span', { class: 'hero__tag', text: 'Simulador no oficial · Saber Pro' }),
        el('h1', { text: 'Practica con reactivos reales y criterio de examen' }),
        el('p', {
          html: '<strong>' + totals.questions + ' preguntas</strong> de cuadernillos públicos en <strong>' + totals.modules + ' módulos</strong>, simulacro cronometrado y taller de escritura.'
        }),
        el('div', { class: 'hero__actions' }, [
          btn('Empezar práctica', 'btn btn--accent btn--lg', function () { navigate('#/practica'); }),
          btn('Simulacro', 'btn btn--ghost btn--lg', function () { navigate('#/simulacro'); }),
          el('a', { class: 'hero__link', href: '#/explicadas', text: '24 explicadas →' })
        ])
      ])
    ]));

    /* Sesión a medias: prioridad visual */
    var pendiente = resumeCard();
    if (pendiente) wrap.appendChild(pendiente);

    /* Cinta compacta de métricas (cero ruido visual) */
    var answeredDistinct = 0;
    (bank ? bank.questions : []).forEach(function (q) { if (window.SPStore.statFor(q.id)) answeredDistinct++; });
    var totalQ = totals.questions || 1;
    var covPct = Math.round((answeredDistinct / totalQ) * 100);

    var stats = el('div', { class: 'kpi-strip section' }, [
      el('div', { class: 'kpi-strip__cell' }, [
        UI.statBlock(sessions.length, 'Sesiones')
      ]),
      el('div', { class: 'kpi-strip__cell' }, [
        UI.statBlock(recent == null ? '—' : Math.round(recent * 100) + ' %', 'Acierto últ. 10')
      ]),
      el('div', { class: 'kpi-strip__cell' }, [
        UI.statBlock(answeredDistinct + ' / ' + totals.questions, 'Cobertura'),
        el('div', { style: 'margin-top:6px' }, [UI.pctBar(covPct, 'ok')])
      ]),
      el('div', {
        class: 'kpi-strip__cell kpi-strip__cell--action',
        title: 'Repasar preguntas falladas',
        onclick: function () {
          if (!failedIds.length) {
            UI.toast('No tienes fallos pendientes por repasar.');
            return;
          }
          window.SPPractice.state.moduleIds = [];
          window.SPPractice.state.competencies = [];
          window.SPPractice.state.difficulty = 'all';
          window.SPPractice.state.onlyFailed = true;
          window.SPPractice.state.onlyUnseen = false;
          window.SPPractice.state.count = Math.min(20, Math.max(5, failedIds.length));
          window.SPPractice.start();
        }
      }, [
        UI.statBlock(failedIds.length, failedIds.length ? 'Fallos · Repasar →' : 'Fallos activos')
      ])
    ]);
    wrap.appendChild(stats);

    /* Última sesión (compacta, sin duplicar el banco de errores) */
    if (sessions.length) {
      var last = sessions[0];
      var lastMods = (last.moduleIds || []).map(function (id) {
        var m = window.SPBank.moduleById(id);
        return m ? m.name : id;
      }).join(', ');
      wrap.appendChild(el('div', { class: 'card card--accent section' }, [
        el('div', { class: 'row row--between' }, [
          el('div', null, [
            el('h3', { class: 'mb-0', text: 'Continúa tu última sesión' }),
            el('p', { class: 'small muted mb-0', style: 'margin-top:4px', text: (lastMods || 'General') + ' · ' + last.correct + ' de ' + last.total + ' correctas (' + last.score + ' %) · ' + new Date(last.date).toLocaleDateString('es-CO') })
          ]),
          btn('Repetir módulos', 'btn btn--ghost btn--sm', function () {
            var ids = (last.moduleIds || []).filter(function (id) { return window.SPBank.questionsOf(id).length; });
            if (!ids.length) { UI.toast('Los módulos de esa sesión ya no están disponibles.'); return; }
            window.SPPractice.state.moduleIds = ids;
            window.SPPractice.state.competencies = [];
            window.SPPractice.state.onlyFailed = false;
            window.SPPractice.state.onlyUnseen = false;
            navigate('#/practica');
          })
        ])
      ]));
    }

    /* Módulos disponibles con filtro limpio */
    var modFilter = 'all';
    var modGrid = el('div', { class: 'grid grid--modules' });
    var tabBar = el('div', { class: 'pill-tabs', role: 'group', 'aria-label': 'Filtrar módulos por tipo' });
    var tabDefs = [
      { id: 'all', label: 'Todos (' + bank.modules.length + ')' },
      { id: 'generica', label: 'Genéricas' },
      { id: 'especifica', label: 'Específicas' }
    ];

    function paintModules() {
      modGrid.innerHTML = '';
      var visibleIdx = 0;
      bank.modules.forEach(function (m) {
        if (modFilter !== 'all' && m.group !== modFilter) return;
        var staggerIdx = Math.min(visibleIdx++, 8);
        if (m.special === 'escritura') {
          modGrid.appendChild(essayCard(m, staggerIdx));
          return;
        }
        var qs = window.SPBank.questionsOf(m.id);
        var card = el('article', {
          class: 'module-card',
          style: '--module-color:' + (m.color || '#184e3d') + ';--i:' + staggerIdx
        });
        card.appendChild(el('div', { class: 'module-card__top' }, [
          el('div', { class: 'module-card__icon' }, [UI.icon(m.icon)]),
          el('div', null, [
            el('h3', { text: m.name }),
            el('div', { class: 'module-card__meta' }, [
              UI.groupBadge(m.group),
              el('span', { text: qs.length + ' ítems' })
            ])
          ])
        ]));
        card.appendChild(el('p', { class: 'module-card__desc', text: m.desc }));

        if (qs.length) {
          var ms = window.SPStore.moduleStats(qs.map(function (q) { return q.id; }));
          if (ms.distinct > 0) {
            var acc = ms.accuracy == null ? 0 : Math.round(ms.accuracy * 100);
            card.appendChild(el('div', { class: 'module-card__progress' }, [
              el('div', { class: 'row row--between' }, [
                el('span', { text: ms.distinct + '/' + ms.total + ' vistas' }),
                el('span', { text: acc + ' % acierto' })
              ]),
              UI.pctBar(acc)
            ]));
          } else {
            card.appendChild(el('div', { class: 'module-card__idle', text: 'Sin iniciar' }));
          }
        }

        var actions = el('div', { class: 'module-card__actions' });
        if (qs.length) {
          actions.appendChild(btn('Practicar', 'btn btn--sm', function () {
            window.SPPractice.state.moduleIds = [m.id];
            window.SPPractice.state.competencies = [];
            window.SPPractice.state.difficulty = 'all';
            window.SPPractice.state.onlyFailed = false;
            window.SPPractice.state.onlyUnseen = false;
            window.SPPractice.state.count = Math.min(20, qs.length);
            navigate('#/practica');
          }));
          actions.appendChild(btn('Simulacro', 'btn btn--ghost btn--sm', function () {
            window.SPExam.state.preset = 'custom';
            window.SPExam.state.moduleIds = [m.id];
            window.SPExam.state.count = Math.min(25, qs.length);
            navigate('#/simulacro');
          }));
        }
        card.appendChild(actions);
        modGrid.appendChild(card);
      });
    }

    UI.bindSpotlight(modGrid);

    tabDefs.forEach(function (t, idx) {
      var tb = el('button', {
        class: 'pill-tab',
        type: 'button',
        text: t.label,
        'aria-pressed': idx === 0 ? 'true' : 'false'
      });
      tb.addEventListener('click', function () {
        modFilter = t.id;
        UI.$$('.pill-tab', tabBar).forEach(function (x) { x.setAttribute('aria-pressed', 'false'); });
        tb.setAttribute('aria-pressed', 'true');
        paintModules();
      });
      tabBar.appendChild(tb);
    });
    paintModules();

    wrap.appendChild(el('section', { class: 'section' }, [
      el('div', { class: 'section__head section__head--row' }, [
        el('div', null, [
          el('h2', { class: 'mb-0', text: 'Módulos' })
        ]),
        tabBar
      ]),
      modGrid
    ]));

    /* Lanzador rápido de práctica desde el inicio */
    wrap.appendChild(quickPracticeCard());

    var warnings = (bank.errors || []);
    if (warnings.length) {
      wrap.appendChild(UI.errorPanel(
        'Algunos módulos no se pudieron cargar',
        'Si abriste el archivo index.html con doble clic, el navegador bloquea la lectura de JSON locales. Ejecuta ./start.sh y entra a http://localhost:8000.'
      ));
    }

    render(wrap);
    var stopParticles = UI.mountHeroParticles(heroCanvas);
    app.teardown = stopParticles;
  }

  function quickPracticeCard() {
    var bank = window.SPBank.loaded();
    var modSelect = el('select', { class: 'form-select', id: 'quickModSelect', 'aria-label': 'Módulo para práctica rápida' }, [
      el('option', { value: 'all', text: 'Todos los módulos (aleatorio)' })
    ]);
    bank.modules.filter(function (m) { return m.special !== 'escritura'; }).forEach(function (m) {
      modSelect.appendChild(el('option', { value: m.id, text: m.name }));
    });

    var countSelect = el('select', { class: 'form-select', id: 'quickCountSelect', 'aria-label': 'Cantidad de preguntas' }, [
      el('option', { value: '5', text: '5 preguntas (Express)' }),
      el('option', { value: '10', text: '10 preguntas (Recomendada)', selected: true }),
      el('option', { value: '15', text: '15 preguntas' }),
      el('option', { value: '20', text: '20 preguntas' }),
      el('option', { value: '30', text: '30 preguntas' })
    ]);

    var orderSelect = el('select', { class: 'form-select', id: 'quickOrderSelect', 'aria-label': 'Orden de preguntas' }, [
      el('option', { value: 'shuffle', text: 'Aleatorio (bloques intactos)', selected: true }),
      el('option', { value: 'sequential', text: 'Secuencial del cuadernillo' })
    ]);
    modSelect.value = 'all';
    countSelect.value = '10';
    orderSelect.value = 'shuffle';

    var startQuick = btn('Iniciar práctica', 'btn btn--accent btn--block', function () {
      var modVal = modSelect.value;
      window.SPPractice.state.moduleIds = modVal === 'all' ? [] : [modVal];
      window.SPPractice.state.competencies = [];
      window.SPPractice.state.difficulty = 'all';
      window.SPPractice.state.onlyFailed = false;
      window.SPPractice.state.onlyUnseen = false;
      window.SPPractice.state.count = parseInt(countSelect.value, 10) || 10;
      window.SPPractice.state.shuffleQuestions = orderSelect.value === 'shuffle';
      window.SPPractice.start();
    });

    return el('section', { class: 'quick-launch section' }, [
      el('div', { class: 'row row--between', style: 'margin-bottom:14px' }, [
        el('div', null, [
          el('h2', { class: 'mb-0', text: 'Inicio rápido' }),
          el('p', { class: 'small muted mb-0', style: 'margin-top:3px', text: 'Lanza una sesión en segundos manteniendo agrupados los textos compartidos.' })
        ]),
        btn('Filtros avanzados', 'btn btn--quiet btn--sm', function () {
          var modVal = modSelect.value;
          window.SPPractice.state.moduleIds = modVal === 'all' ? [] : [modVal];
          navigate('#/practica');
        })
      ]),
      el('div', { class: 'quick-launch__grid' }, [
        el('div', null, [el('label', { for: 'quickModSelect', class: 'small', style: 'display:block;font-weight:600;margin-bottom:4px', text: 'Módulo' }), modSelect]),
        el('div', null, [el('label', { for: 'quickCountSelect', class: 'small', style: 'display:block;font-weight:600;margin-bottom:4px', text: 'Cantidad' }), countSelect]),
        el('div', null, [el('label', { for: 'quickOrderSelect', class: 'small', style: 'display:block;font-weight:600;margin-bottom:4px', text: 'Orden' }), orderSelect]),
        el('div', null, [startQuick])
      ])
    ]);
  }

  function essayCard(m, staggerIdx) {
    var data = window.SPBank.loaded().essays || { prompts: [] };
    return el('article', {
      class: 'module-card',
      style: '--module-color:' + (m.color || '#7c4a2d') + ';--i:' + (staggerIdx || 0)
    }, [
      el('div', { class: 'module-card__top' }, [
        el('div', { class: 'module-card__icon' }, [UI.icon(m.icon)]),
        el('div', null, [
          el('h3', { text: m.name }),
          el('div', { class: 'module-card__meta' }, [
            UI.groupBadge(m.group),
            el('span', { text: (data.prompts || []).length + ' temas' })
          ])
        ])
      ]),
      el('p', { class: 'module-card__desc', text: m.desc }),
      el('div', { class: 'module-card__idle', text: '10 min planeación · 30 min redacción' }),
      el('div', { class: 'module-card__actions' }, [
        btn('Abrir taller', 'btn btn--sm', function () { navigate('#/escritura'); })
      ])
    ]);
  }

  /* --------------------------------------------------- preguntas explicadas */

  function explicadasView() {
    var bank = window.SPBank.loaded();
    var allExp = (bank ? bank.questions : []).filter(function (q) { return q.sourceKind === 'ejemplos_explicados'; });
    var wrap = el('div');

    wrap.appendChild(el('div', { class: 'section__head' }, [
      el('h1', { text: 'Preguntas explicadas' }),
      el('p', { text: allExp.length + ' reactivos con dificultad declarada, clave justificada y análisis de distractores.' })
    ]));

    var modSelect = el('select', { class: 'form-select', style: 'max-width:280px', 'aria-label': 'Filtrar por módulo' }, [
      el('option', { value: 'all', text: 'Todos los módulos (' + allExp.length + ')' })
    ]);
    bank.modules.filter(function (m) { return m.special !== 'escritura'; }).forEach(function (m) {
      var cnt = allExp.filter(function (q) { return q.moduleId === m.id; }).length;
      if (cnt) modSelect.appendChild(el('option', { value: m.id, text: m.name + ' (' + cnt + ')' }));
    });

    var diffSelect = el('select', { class: 'form-select', style: 'max-width:220px', 'aria-label': 'Filtrar por dificultad' }, [
      el('option', { value: 'all', text: 'Todas las dificultades' }),
      el('option', { value: 'baja', text: 'Dificultad baja' }),
      el('option', { value: 'media', text: 'Dificultad media' }),
      el('option', { value: 'alta', text: 'Dificultad alta' })
    ]);
    modSelect.value = 'all';
    diffSelect.value = 'all';

    var practiceExpBtn = btn('Practicar estas explicadas', 'btn btn--accent btn--sm', function () {
      var modVal = modSelect.value;
      window.SPPractice.state.moduleIds = modVal === 'all' ? [] : [modVal];
      window.SPPractice.state.competencies = [];
      window.SPPractice.state.difficulty = diffSelect.value === 'all' ? 'explicadas' : diffSelect.value;
      window.SPPractice.state.onlyFailed = false;
      window.SPPractice.state.onlyUnseen = false;
      window.SPPractice.state.count = 30;
      window.SPPractice.start();
    });

    wrap.appendChild(el('div', { class: 'row section' }, [modSelect, diffSelect, practiceExpBtn]));

    var host = el('div', { class: 'stack' });
    wrap.appendChild(host);

    function paint() {
      host.innerHTML = '';
      var items = allExp.filter(function (q) {
        if (modSelect.value !== 'all' && q.moduleId !== modSelect.value) return false;
        if (diffSelect.value !== 'all' && q.difficulty !== diffSelect.value) return false;
        return true;
      });
      if (!items.length) {
        host.appendChild(UI.emptyState('Sin coincidencias', 'No hay ejemplos explicados con ese filtro.'));
        return;
      }

      items.forEach(function (q) {
        var card = el('article', { class: 'qcard' });
        card.appendChild(el('div', { class: 'qcard__head' }, [
          el('span', { class: 'qcard__num', text: 'Ítem #' + q.number }),
          el('span', { class: 'badge badge--gen' }, [UI.icon(q.moduleIcon, 'ui-icon--sm'), el('span', { text: q.moduleName })]),
          el('span', { class: 'badge badge--accent', text: 'Explicada' }),
          q.difficulty ? el('span', { class: 'badge ' + (q.difficulty === 'alta' ? 'badge--warn' : 'badge--muted'), text: 'Dificultad ' + q.difficulty }) : null
        ]));

        var body = el('div', { class: 'qcard__body' });
        var stim = UI.renderStimulus(q);
        if (stim) body.appendChild(stim);
        body.appendChild(UI.renderStem(q));

        var opts = el('ul', { class: 'options', style: 'margin-bottom:16px' });
        q.options.forEach(function (o) {
          var cls = 'option option--locked' + (o.key === q.correct ? ' option--correct' : '');
          opts.appendChild(el('li', null, [
            el('div', { class: cls }, [
              el('span', { class: 'option__key', text: o.key }),
              el('span', { class: 'option__text', html: UI.esc(o.text).replace(/\n/g, '<br>') })
            ])
          ]));
        });
        body.appendChild(opts);

        var fbBox = el('div', { class: 'feedback feedback--ok' }, [
          el('div', { class: 'feedback__head' }, [
            el('div', { class: 'feedback__head-top' }, [
              UI.icon('check', 'ui-icon--sm'),
              el('span', { text: 'Clave: Opción ' + (q.correct || '—') })
            ]),
            el('div', { class: 'feedback__head-sub', text: 'Competencia: ' + q.competency })
          ])
        ]);
        var fbBody = el('div', { class: 'feedback__body' });
        if (q.conceptTip) {
          fbBody.appendChild(UI.conceptTipBox(q.conceptTip));
        }
        if (q.generalFeedback) {
          fbBody.appendChild(el('div', { class: 'feedback__block' }, [
            el('h4', { text: 'Justificación oficial' }),
            el('p', { class: 'mb-0', text: q.generalFeedback })
          ]));
        }
        if (q.options.some(function (o) { return o.feedback; })) {
          var det = el('details', { class: 'feedback__block' });
          det.appendChild(el('summary', { class: 'small', text: 'Análisis de todas las opciones y distractores' }));
          var inner = el('div', { style: 'margin-top:10px' });
          q.options.forEach(function (o) {
            var cls = 'fb-option' + (o.key === q.correct ? ' fb-option--correct' : '');
            inner.appendChild(el('div', { class: cls }, [
              el('span', { class: 'fb-option__key', text: o.key }),
              el('span', { class: 'fb-option__text', text: o.feedback || '' })
            ]));
          });
          det.appendChild(inner);
          fbBody.appendChild(det);
        }
        fbBox.appendChild(fbBody);
        body.appendChild(fbBox);
        card.appendChild(body);
        host.appendChild(card);
      });
    }

    modSelect.addEventListener('change', paint);
    diffSelect.addEventListener('change', paint);
    paint();
    render(wrap);
  }

  /* ---------------------------------------------------------------- progreso */

  function progressView() {
    var bank = window.SPBank.loaded();
    var wrap = el('div');

    wrap.appendChild(el('div', { class: 'section__head' }, [
      el('h1', { text: 'Mi progreso y banco de errores' }),
      el('p', { text: window.SPStore.isBackendActive()
        ? 'Tu avance se guarda en este navegador y se sincroniza automáticamente con tu base SQLite local.'
        : 'Tu historial se guarda en este navegador (localStorage). Puedes exportarlo en JSON en cualquier momento.' })
    ]));

    var sessions = window.SPStore.sessions();
    var allQ = bank.questions;
    var map = Object.create(null);
    allQ.forEach(function (q) { map[q.id] = { module: q.moduleId, competency: q.competency, moduleName: q.moduleName }; });

    var totalAnswered = 0, totalCorrect = 0, distinct = 0;
    allQ.forEach(function (q) {
      var s = window.SPStore.statFor(q.id);
      if (!s || !s.s) return;
      distinct++; totalAnswered += s.s; totalCorrect += s.c;
    });
    var acc = totalAnswered ? Math.round(totalCorrect / totalAnswered * 100) : null;
    var failedIds = window.SPStore.failedQuestionIds();

    wrap.appendChild(el('div', { class: 'kpi-strip section' }, [
      el('div', { class: 'kpi-strip__cell' }, [UI.statBlock(distinct + '/' + allQ.length, 'Trabajadas')]),
      el('div', { class: 'kpi-strip__cell' }, [UI.statBlock(totalAnswered, 'Respuestas')]),
      el('div', { class: 'kpi-strip__cell' }, [UI.statBlock(acc == null ? '—' : acc + ' %', 'Acierto global')]),
      el('div', { class: 'kpi-strip__cell' }, [UI.statBlock(failedIds.length, 'Fallos activos')])
    ]));

    /* Banco de fallos activos */
    var errCard = el('div', { class: 'card section' }, [
      el('div', { class: 'row row--between', style: 'margin-bottom:12px' }, [
        el('div', null, [
          el('h2', { class: 'mb-0', text: 'Banco de preguntas falladas' }),
          el('p', { class: 'muted small mb-0', text: 'Cuando vuelvas a responder correctamente una pregunta fallada, desaparece automáticamente de esta lista.' })
        ]),
        failedIds.length ? btn('Entrenar errores activos', 'btn btn--accent btn--sm', function () {
          window.SPPractice.state.moduleIds = [];
          window.SPPractice.state.competencies = [];
          window.SPPractice.state.onlyFailed = true;
          window.SPPractice.state.onlyUnseen = false;
          window.SPPractice.state.count = Math.min(30, Math.max(5, failedIds.length));
          window.SPPractice.start();
        }) : null
      ])
    ]);
    if (!failedIds.length) {
      errCard.appendChild(el('p', { class: 'muted mb-0', text: '¡Excelente! No tienes preguntas pendientes en tu banco de errores.' }));
    } else {
      var errList = el('div', { class: 'stack' });
      failedIds.slice(0, 12).forEach(function (qid) {
        var q = window.SPBank.questionById(qid);
        if (!q) return;
        errList.appendChild(el('div', { class: 'notice notice--bad' }, [
          el('div', { class: 'row row--between' }, [
            el('strong', { class: 'inline-with-icon' }, [UI.icon(q.moduleIcon, 'ui-icon--sm'), el('span', { text: q.moduleName + ' — Pregunta ' + q.number })]),
            el('span', { class: 'badge badge--ok', text: 'Clave: ' + (q.correct || '—') })
          ]),
          el('p', { class: 'small', style: 'margin:6px 0 0', text: q.stem.slice(0, 160) + (q.stem.length > 160 ? '…' : '') })
        ]));
      });
      if (failedIds.length > 12) {
        errList.appendChild(el('p', { class: 'small muted mb-0', text: 'Y ' + (failedIds.length - 12) + ' pregunta(s) más en el banco.' }));
      }
      errCard.appendChild(errList);
    }
    wrap.appendChild(errCard);

    /* Puntos débiles */
    var weak = window.SPStore.weaknessList(map, 2);
    var weakCard = el('div', { class: 'card section' }, [
      el('h2', { text: 'Tus puntos débiles por competencia' }),
      el('p', { class: 'muted small', text: 'Competencias con al menos 2 respuestas registradas, ordenadas de menor a mayor acierto.' })
    ]);
    if (!weak.length) {
      weakCard.appendChild(el('p', { class: 'muted mb-0', text: 'Aún no hay suficientes datos por competencia. Completa una práctica para ver este desglose.' }));
    } else {
      var t = el('table', { class: 'data' });
      t.appendChild(el('thead', null, [el('tr', null, [
        el('th', { text: 'Módulo' }),
        el('th', { text: 'Competencia' }),
        el('th', { class: 'num', text: 'Aciertos' }),
        el('th', { class: 'num', text: '%' }),
        el('th', { text: '' })
      ])]));
      var tb = el('tbody');
      weak.slice(0, 12).forEach(function (w) {
        var pct = Math.round(w.accuracy * 100);
        tb.appendChild(el('tr', null, [
          el('td', { text: w.moduleName }),
          el('td', { text: w.competency }),
          el('td', { class: 'num', text: w.correct + '/' + w.answered }),
          el('td', { class: 'num', text: pct + ' %' }),
          el('td', null, [btn('Practicar esto', 'btn btn--ghost btn--sm', function () {
            window.SPPractice.state.moduleIds = [w.module];
            window.SPPractice.state.competencies = [w.competency];
            window.SPPractice.state.onlyFailed = false;
            window.SPPractice.state.onlyUnseen = false;
            navigate('#/practica');
          })])
        ]));
      });
      t.appendChild(tb);
      weakCard.appendChild(el('div', { class: 'table-wrap' }, [t]));
    }
    wrap.appendChild(weakCard);

    /* Historial de sesiones */
    var histCard = el('div', { class: 'card section' }, [el('h2', { text: 'Historial de sesiones' })]);
    if (!sessions.length) {
      histCard.appendChild(el('p', { class: 'muted mb-0', text: 'Todavía no has completado ninguna sesión.' }));
    } else {
      var ht = el('table', { class: 'data' });
      ht.appendChild(el('thead', null, [el('tr', null, [
        el('th', { text: 'Fecha' }),
        el('th', { text: 'Modo' }),
        el('th', { text: 'Módulos' }),
        el('th', { class: 'num', text: 'Resultado' }),
        el('th', { class: 'num', text: '%' }),
        el('th', { class: 'num', text: 'Tiempo' })
      ])]));
      var hb = el('tbody');
      sessions.forEach(function (s) {
        var mods = (s.moduleIds || []).map(function (id) {
          var m = window.SPBank.moduleById(id);
          return m ? m.name : id;
        }).join(', ') || 'General';
        hb.appendChild(el('tr', null, [
          el('td', { text: new Date(s.date).toLocaleString('es-CO') }),
          el('td', { text: s.mode === 'simulacro' ? 'Simulacro' : 'Práctica' }),
          el('td', { class: 'small', text: mods }),
          el('td', { class: 'num', text: s.correct + '/' + s.total }),
          el('td', { class: 'num', text: s.score + ' %' }),
          el('td', { class: 'num', text: s.elapsed ? window.SPScoring.formatClock(s.elapsed) : '—' })
        ]));
      });
      ht.appendChild(hb);
      histCard.appendChild(el('div', { class: 'table-wrap' }, [ht]));
    }
    wrap.appendChild(histCard);

    /* Gestión de datos */
    var manage = el('div', { class: 'card section' }, [
      el('h2', { text: 'Tus datos y respaldo' }),
      el('p', { class: 'muted small', text: 'Exporta tu progreso en JSON para respaldarlo o moverlo entre dispositivos.' })
    ]);
    var row = el('div', { class: 'row' });
    row.appendChild(btn('Exportar progreso (.json)', 'btn btn--ghost', function () {
      var blob = new Blob([window.SPStore.exportJSON()], { type: 'application/json' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = 'progreso-saber-pro.json';
      document.body.appendChild(a); a.click(); document.body.removeChild(a);
      setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    }));
    var fileInput = el('input', { type: 'file', accept: '.json,application/json', class: 'sr-only', id: 'importProgress' });
    fileInput.addEventListener('change', function () {
      var f = fileInput.files && fileInput.files[0];
      if (!f) return;
      var reader = new FileReader();
      reader.onload = function () {
        try {
          window.SPStore.importJSON(String(reader.result));
          UI.toast('Progreso importado.');
          route();
        } catch (err) {
          UI.toast('No se pudo importar: ' + err.message);
        }
      };
      reader.readAsText(f);
    });
    row.appendChild(el('label', { class: 'btn btn--ghost', for: 'importProgress', text: 'Importar progreso' }));
    row.appendChild(fileInput);
    row.appendChild(btn('Borrar todo el progreso', 'btn btn--danger', function () {
      UI.confirmDialog({
        title: '¿Borrar todo el progreso?',
        message: 'Se eliminarán tus estadísticas, historial de sesiones, banco de errores y escritos guardados.',
        acceptText: 'Sí, borrar todo',
        cancelText: 'Cancelar'
      }).then(function (ok) {
        if (!ok) return;
        window.SPStore.clearAll();
        UI.toast('Progreso borrado.');
        route();
      });
    }));
    manage.appendChild(row);
    wrap.appendChild(manage);

    var scale = levelScaleCard('progress');
    if (scale) wrap.appendChild(scale);

    render(wrap);
  }

  function levelScaleCard(mode) {
    var bank = window.SPBank.loaded();
    var refs = [];
    (bank.modules || []).forEach(function (m) {
      var info = window.SPBank.nivelesFor(m.id);
      if (info && info.levels && info.levels.length) refs.push({ module: m, info: info });
    });
    if (!refs.length) return null;

    var wrap = el('div', { class: 'card section' }, [
      el('h2', { text: 'Niveles de desempeño oficiales (0–300)' }),
      el('p', {
        class: 'muted small',
        text: 'El ICFES reporta puntajes en una escala de 0 a 300 agrupados en cuatro niveles para los módulos con escala publicada.'
      })
    ]);

    refs.forEach(function (r) {
      var accuracy = null;
      if (mode === 'progress') {
        var qs = window.SPBank.questionsOf(r.module.id);
        var ms = window.SPStore.moduleStats(qs.map(function (q) { return q.id; }));
        accuracy = ms.accuracy;
      }
      var holder = el('div', { style: 'margin-top:16px' }, [
        el('h3', { class: 'inline-with-icon' }, [UI.icon(r.module.icon), el('span', { text: r.module.name })])
      ]);

      var table = el('table', { class: 'data' });
      var headCells = [
        el('th', { text: 'Nivel' }),
        el('th', { class: 'num', text: 'Puntaje' }),
        el('th', { text: 'Qué demuestra el estudiante' })
      ];
      if (mode === 'progress') headCells.push(el('th', { text: 'Ubicación estimada' }));
      table.appendChild(el('thead', null, [el('tr', null, headCells)]));

      var tb = el('tbody');
      var projected = accuracy == null ? null : Math.round(accuracy * 300);
      r.info.levels.forEach(function (l) {
        var cells = [
          el('td', null, [UI.badge('Nivel ' + l.level, l.level >= 3 ? 'ok' : l.level === 2 ? 'warn' : 'muted')]),
          el('td', { class: 'num', text: l.min + ' - ' + l.max }),
          el('td', { class: 'small', text: l.descriptor || '' })
        ];
        if (mode === 'progress') {
          var inside = projected != null && projected >= l.min && projected <= l.max;
          cells.push(el('td', { class: 'small' }, [
            inside ? el('strong', { text: '~ ' + projected + ' puntos' }) : el('span', { class: 'muted', text: '—' })
          ]));
        }
        tb.appendChild(el('tr', null, cells));
      });
      table.appendChild(tb);
      holder.appendChild(el('div', { class: 'table-wrap' }, [table]));
      wrap.appendChild(holder);
    });

    return wrap;
  }

  /* ---------------------------------------------------------------- material */

  function materialView() {
    var items = window.SPBank.resources();
    var wrap = el('div');

    wrap.appendChild(el('div', { class: 'section__head' }, [
      el('h1', { text: 'Material de referencia' }),
      el('p', { text: '24 documentos públicos usados como fuente (cuadernillos, ejemplos explicados, infografías y marcos).' })
    ]));

    wrap.appendChild(UI.requirementNote(
      'Los PDF abren directamente en <a href="https://www.icfes.gov.co" target="_blank" rel="noopener noreferrer">icfes.gov.co</a> en una pestaña nueva.'
    ));

    var filters = [
      { id: 'all', label: 'Todos (' + items.length + ')' },
      { id: 'Cuadernillo Oficial', label: 'Cuadernillos' },
      { id: 'Preguntas Explicadas', label: 'Preguntas Explicadas' },
      { id: 'Infografía Oficial', label: 'Infografías' },
      { id: 'Marco', label: 'Marcos y Niveles' }
    ];
    var activeFilter = 'all';
    var filterBar = el('div', { class: 'filter-scroll section', style: 'margin-top:16px' });
    var gridHost = el('div', { class: 'resource-grid section' });

    function paintResources() {
      gridHost.innerHTML = '';
      var list = items.filter(function (r) {
        if (activeFilter === 'all') return true;
        if (activeFilter === 'Marco') return r.type.indexOf('Marco') !== -1 || r.type.indexOf('Niveles') !== -1;
        return r.type.indexOf(activeFilter) !== -1;
      });
      list.forEach(function (r) {
        var preview = el('div', {
          class: 'resource-card__preview',
          onclick: function () {
            if (r.image) UI.openImageModal(r.image, r.title);
            else window.open(r.pdf_url, '_blank', 'noopener');
          }
        }, [
          r.image
            ? el('img', { src: r.image, alt: 'Vista previa de ' + r.title, loading: 'lazy' })
            : UI.icon('doc', 'ui-icon--lg')
        ]);

        var linkBtn = el('a', {
          class: 'btn btn--sm',
          href: r.pdf_url,
          target: '_blank',
          rel: 'noopener noreferrer',
          text: 'Abrir PDF ↗'
        });
        var actions = el('div', { class: 'row' });
        if (r.image) {
          actions.appendChild(btn('Vista previa', 'btn btn--ghost btn--sm', function () {
            UI.openImageModal(r.image, r.title);
          }));
        }
        actions.appendChild(linkBtn);

        gridHost.appendChild(el('article', { class: 'resource-card', id: 'material-' + r.module_id }, [
          preview,
          el('div', { class: 'resource-card__body' }, [
            el('div', { class: 'row', style: 'gap:6px' }, [
              UI.badge(r.type, 'gen'),
              el('span', { class: 'small muted', text: r.module })
            ]),
            el('h4', { class: 'mb-0', text: r.title }),
            el('p', { text: r.description }),
            actions
          ])
        ]));
      });
    }

    filters.forEach(function (f, i) {
      var b = el('button', {
        class: 'btn btn--ghost btn--sm',
        type: 'button',
        text: f.label,
        'aria-pressed': i === 0 ? 'true' : 'false'
      });
      b.addEventListener('click', function () {
        activeFilter = f.id;
        UI.$$('button', filterBar).forEach(function (x) { x.setAttribute('aria-pressed', 'false'); });
        b.setAttribute('aria-pressed', 'true');
        paintResources();
      });
      filterBar.appendChild(b);
    });

    wrap.appendChild(filterBar);
    wrap.appendChild(gridHost);

    /* Estrategias clave para el día de la prueba */
    wrap.appendChild(el('section', { class: 'card section' }, [
      el('h2', { text: 'Estrategias para el día de la prueba' }),
      el('div', { class: 'grid grid--3' }, [
        el('div', { class: 'essay-criterion-card' }, [
          el('h4', { class: 'inline-with-icon' }, [UI.icon('clock', 'ui-icon--sm'), el('span', { text: 'Gestión del tiempo' })]),
          el('p', { class: 'small muted mb-0', text: 'Calcula ~2 min por ítem. Si uno te frena más de 2,5 min, márcalo y sigue.' })
        ]),
        el('div', { class: 'essay-criterion-card' }, [
          el('h4', { class: 'inline-with-icon' }, [UI.icon('target', 'ui-icon--sm'), el('span', { text: 'Técnica de descarte' })]),
          el('p', { class: 'small muted mb-0', text: 'Elimina primero absolutos («siempre», «nunca») o ideas ajenas al estímulo.' })
        ]),
        el('div', { class: 'essay-criterion-card' }, [
          el('h4', { class: 'inline-with-icon' }, [UI.icon('chart', 'ui-icon--sm'), el('span', { text: 'Gráficas y tablas' })]),
          el('p', { class: 'small muted mb-0', text: 'Antes de operar cifras, verifica título, unidades, escalas y convenciones.' })
        ])
      ])
    ]));

    paintResources();
    render(wrap);
  }

  /* ----------------------------------------------------------- sesión activa */

  function runSession(cfg) {
    var host = el('div');
    render(host);
    var runner = window.SPRunner.create(cfg);
    var destroy = runner.mount(host);
    app.teardown = function () { destroy(); };
    app.ultimaSesion = runner;
    if (runner.retomada && runner.retomada()) {
      UI.toast('Retomamos tu sesión donde la dejaste.');
    }
    return runner;
  }

  function sesionPendiente() {
    var r = window.SPStore.getResume();
    if (!r || !r.qids || !r.qids.length) return null;
    var preguntas = r.qids.map(function (id) { return window.SPBank.questionById(id); });
    if (preguntas.some(function (q) { return !q; })) {
      window.SPStore.clearResume();
      return null;
    }
    return { resume: r, questions: preguntas, respondidas: Object.keys(r.answers || {}).length };
  }

  function reanudarSesion() {
    var p = sesionPendiente();
    if (!p) { UI.toast('La sesión guardada ya no está disponible.'); return; }
    runSession({
      questions: p.questions,
      mode: p.resume.mode || 'practica',
      immediate: p.resume.mode !== 'simulacro',
      timeLimit: p.resume.timeLimit || null,
      shuffleOptions: false,
      meta: p.resume.meta || {},
      resume: p.resume,
      onFinish: function (summary, answers) {
        resultsView(summary, answers, { exam: p.resume.mode === 'simulacro' });
      }
    });
  }

  function descartarSesion() {
    window.SPStore.clearResume();
    UI.toast('Sesión descartada.');
    route();
  }

  function resumeCard() {
    var p = sesionPendiente();
    if (!p) return null;
    var esSimulacro = p.resume.mode === 'simulacro';
    var cuando = p.resume.savedAt ? new Date(p.resume.savedAt).toLocaleString('es-CO') : '';

    return el('div', { class: 'card card--accent resume-card' }, [
      el('div', { class: 'resume-card__head' }, [
        el('h3', { class: 'mb-0', text: 'Tienes una sesión sin terminar' }),
        UI.badge(esSimulacro ? 'Simulacro' : 'Práctica', esSimulacro ? 'accent' : 'gen')
      ]),
      el('p', {
        class: 'muted small',
        text: (esSimulacro ? 'Simulacro cronometrado ' : 'Sesión de práctica ') +
          'con ' + p.respondidas + ' de ' + p.questions.length + ' preguntas respondidas' +
          (cuando ? ' (guardada el ' + cuando + ').' : '.')
      }),
      el('p', {
        class: 'small muted',
        text: esSimulacro
          ? 'Al reanudar, el cronómetro descuenta el tiempo que estuvo cerrada la pestaña.'
          : 'Al reanudar, continúas exactamente donde ibas.'
      }),
      el('div', { class: 'row' }, [
        btn('Continuar donde iba', 'btn btn--accent', reanudarSesion),
        btn('Descartar y empezar de cero', 'btn btn--ghost', descartarSesion)
      ])
    ]);
  }

  /* -------------------------------------------------------------- resultados */

  function resultsView(summary, answers) {
    var wrap = el('div');

    wrap.appendChild(el('div', { class: 'card result-hero section' }, [
      el('div', { class: 'result-hero__score', text: summary.score + ' %' }),
      el('div', { class: 'result-hero__of', text: 'puntaje estimado de práctica (~' + (summary.score300 || window.SPScoring.projected300(summary.score)) + ' / 300 en escala orientativa)' }),
      el('div', { class: 'result-hero__level' }, [
        UI.badge('Nivel ' + summary.level.name, summary.level.tone)
      ]),
      el('p', { class: 'result-hero__msg', text: summary.level.msg }),
      el('div', { class: 'row', style: 'justify-content:center;margin-top:20px' }, [
        btn('Volver a practicar', 'btn btn--accent', function () { navigate('#/practica'); }),
        btn('Ver mi progreso', 'btn btn--ghost', function () { navigate('#/progreso'); }),
        btn('Imprimir / PDF', 'btn btn--ghost', function () { window.print(); })
      ])
    ]));

    var grid = el('div', { class: 'grid grid--3 section' });
    grid.appendChild(el('div', { class: 'card' }, [UI.statBlock(summary.correct + ' / ' + summary.total, 'Respuestas correctas')]));
    grid.appendChild(el('div', { class: 'card' }, [UI.statBlock(summary.blank ? String(summary.blank) : '0', 'Sin responder')]));
    grid.appendChild(el('div', { class: 'card' }, [UI.statBlock(summary.avgTime == null ? '—' : summary.avgTime + ' s', 'Tiempo promedio/pregunta')]));
    wrap.appendChild(grid);

    var elapsed = summary.meta.elapsed != null ? summary.meta.elapsed : summary.totalTime;
    if (elapsed != null) {
      wrap.appendChild(el('p', {
        class: 'small muted center',
        text: 'Tiempo total: ' + window.SPScoring.formatClock(elapsed) +
          (summary.meta.autoSubmitted ? ' — enviada automáticamente al agotarse el tiempo.' : '')
      }));
    }

    if (summary.byModule.length > 1) {
      var modCard = el('div', { class: 'card section' }, [el('h2', { text: 'Resultado por módulo' })]);
      modCard.appendChild(UI.competencyTable(summary.byModule.map(function (m) {
        return { moduleName: m.moduleName, competency: 'Todos los temas del módulo', correct: m.correct, total: m.total, pct: m.pct, level: m.level };
      })));
      wrap.appendChild(modCard);
    }

    var compCard = el('div', { class: 'card section' }, [
      el('h2', { text: 'Resultado por competencia' }),
      el('p', { class: 'muted small', text: 'Afirmaciones y competencias tomadas de los documentos oficiales del ICFES.' })
    ]);
    compCard.appendChild(UI.competencyTable(summary.byCompetency));
    wrap.appendChild(compCard);

    var recs = window.SPScoring.recommendations(summary, 4);
    var recCard = el('div', { class: 'card section' }, [el('h2', { text: 'Qué te conviene repasar' })]);
    recs.forEach(function (r) {
      var item = el('div', { class: 'notice', style: 'margin-bottom:12px' }, [
        el('p', { class: 'mb-0', html: '<strong>' + UI.esc(r.title) + '</strong><br>' + UI.esc(r.text) })
      ]);
      if (r.moduleId) {
        item.appendChild(el('div', { style: 'margin-top:10px' }, [
          btn('Practicar esta competencia', 'btn btn--sm', function () {
            window.SPPractice.state.moduleIds = [r.moduleId];
            window.SPPractice.state.competencies = [r.title];
            window.SPPractice.state.onlyFailed = false;
            navigate('#/practica');
          })
        ]));
      }
      recCard.appendChild(item);
    });
    wrap.appendChild(recCard);

    var scale = levelScaleCard('results');
    if (scale) wrap.appendChild(scale);

    /* Revisión detallada colapsable */
    var reviewCard = el('div', { class: 'card section' }, [
      el('h2', { text: 'Revisión pregunta por pregunta' }),
      el('p', { class: 'muted small', text: 'Despliega cada pregunta para revisar el estímulo, tu respuesta, la clave oficial y el concepto clave.' })
    ]);

    var filterRow = el('div', { class: 'row', style: 'margin-bottom:16px' });
    var filters = [
      { id: 'all', label: 'Todas' },
      { id: 'bad', label: 'Solo las que fallé' },
      { id: 'ok', label: 'Solo aciertos' },
      { id: 'blank', label: 'Sin responder' }
    ];
    var listHost = el('div');
    var allExpanded = false;
    var toggleAllBtn = el('button', { class: 'btn btn--ghost btn--sm', type: 'button', text: '▾ Desplegar todas' });
    toggleAllBtn.addEventListener('click', function () {
      allExpanded = !allExpanded;
      UI.$$('.review-item', listHost).forEach(function (det) { det.open = allExpanded; });
      toggleAllBtn.textContent = allExpanded ? '▴ Colapsar todas' : '▾ Desplegar todas';
    });

    filters.forEach(function (f, i) {
      var b = el('button', { class: 'btn btn--ghost btn--sm', type: 'button', text: f.label, 'aria-pressed': i === 0 ? 'true' : 'false' });
      b.addEventListener('click', function () {
        UI.$$('button[data-filter]', filterRow).forEach(function (x) { x.setAttribute('aria-pressed', 'false'); });
        b.setAttribute('aria-pressed', 'true');
        paintList(f.id);
      });
      b.setAttribute('data-filter', f.id);
      filterRow.appendChild(b);
    });
    filterRow.appendChild(toggleAllBtn);
    reviewCard.appendChild(filterRow);
    reviewCard.appendChild(listHost);

    function paintList(filter) {
      listHost.innerHTML = '';
      allExpanded = false;
      toggleAllBtn.textContent = '▾ Desplegar todas';
      var items = answers.filter(function (a) {
        if (filter === 'bad') return !a.correct;
        if (filter === 'ok') return !!a.correct;
        if (filter === 'blank') return !a.chosenKey;
        return true;
      });
      if (!items.length) {
        listHost.appendChild(el('p', { class: 'muted', text: 'No hay preguntas en esta categoría.' }));
        return;
      }
      items.forEach(function (a) { listHost.appendChild(reviewItem(a)); });
    }

    function reviewItem(a) {
      var q = window.SPBank.questionById(a.qid);
      var det = el('details', { class: 'review-item' });
      var tone = a.correct ? 'ok' : (a.chosenKey ? 'bad' : 'warn');
      det.appendChild(el('summary', null, [
        el('span', { class: 'badge badge--' + tone }, [
          a.correct ? UI.icon('check', 'ui-icon--sm') : (a.chosenKey ? UI.icon('x', 'ui-icon--sm') : null),
          el('span', { text: a.correct ? 'Correcta' : (a.chosenKey ? 'Incorrecta' : 'Sin responder') })
        ]),
        el('span', { text: 'Pregunta ' + a.number }),
        el('span', { class: 'small muted', text: q ? q.moduleName : '' }),
        el('span', { class: 'small muted', text: 'Tu respuesta: ' + (a.chosenKey || '—') + ' · Clave: ' + (q && q.correct ? q.correct : '—') })
      ]));

      var body = el('div', { class: 'review-item__body' });
      if (!q) {
        body.appendChild(el('p', { class: 'muted', text: 'No se encontró el detalle de esta pregunta.' }));
        det.appendChild(body);
        return det;
      }

      var stimulus = UI.renderStimulus(q);
      if (stimulus) body.appendChild(stimulus);
      body.appendChild(UI.renderStem(q));

      var list = el('ul', { class: 'options', style: 'margin-bottom:14px' });
      q.options.forEach(function (o) {
        var cls = 'option option--locked';
        if (q.correct === o.key) cls += ' option--correct';
        else if (a.chosenKey === o.key) cls += ' option--wrong';
        list.appendChild(el('li', null, [
          el('div', { class: cls }, [
            el('span', { class: 'option__key', text: o.key }),
            el('span', { class: 'option__text', html: UI.esc(o.text).replace(/\n/g, '<br>') })
          ])
        ]));
      });
      body.appendChild(list);

      var fb = window.SPScoring.buildFeedback(q, a.chosenKey || '__none__');
      var fbWrap = el('div', { class: 'feedback ' + (a.correct ? 'feedback--ok' : 'feedback--bad') });
      fbWrap.appendChild(el('div', { class: 'feedback__head' }, [
        el('div', { class: 'feedback__head-top' }, [
          a.correct ? UI.icon('check', 'ui-icon--sm') : UI.icon('x', 'ui-icon--sm'),
          el('span', { text: a.correct ? 'Respondiste correctamente (' + a.chosenKey + ')' : (a.chosenKey ? 'Elegiste (' + a.chosenKey + '), clave (' + q.correct + ')' : 'Sin respuesta (clave ' + q.correct + ')') })
        ])
      ]));
      var fbBody = el('div', { class: 'feedback__body' });
      if (fb.conceptTip) {
        fbBody.appendChild(UI.conceptTipBox(fb.conceptTip));
      }
      var correctOpt = fb.byOption.filter(function (o) { return o.key === q.correct; })[0];
      var explain = (correctOpt && correctOpt.feedback) || q.generalFeedback;
      if (explain) {
        fbBody.appendChild(el('div', { class: 'feedback__block' }, [
          el('h4', { text: 'Por qué ' + q.correct + ' es la correcta' }),
          el('p', { class: 'mb-0', text: explain })
        ]));
      }
      if (!a.correct && fb.reason) {
        fbBody.appendChild(el('div', { class: 'feedback__block' }, [
          el('h4', { text: 'Qué falló en tu opción (' + a.chosenKey + ')' }),
          el('p', { class: 'mb-0', text: fb.reason })
        ]));
      }
      var optBox = el('div');
      fb.byOption.forEach(function (o) {
        var cls = 'fb-option' + (o.key === q.correct ? ' fb-option--correct' : o.key === a.chosenKey ? ' fb-option--wrong' : '');
        optBox.appendChild(el('div', { class: cls }, [
          el('span', { class: 'fb-option__key', text: o.key }),
          el('span', { class: 'fb-option__text', text: o.feedback || (o.key === q.correct ? 'Respuesta correcta según el ICFES.' : 'No responde lo que pide el enunciado.') })
        ]));
      });
      fbBody.appendChild(el('div', { class: 'feedback__block' }, [
        el('h4', { text: 'Análisis de cada opción' }),
        optBox
      ]));
      fbWrap.appendChild(fbBody);
      body.appendChild(fbWrap);

      det.appendChild(body);
      return det;
    }

    wrap.appendChild(reviewCard);
    paintList('all');
    render(wrap);
  }

  /* ---------------------------------------------- tema, sonido, menú móvil */

  function setSvgUse(btnNode, symbolId, fallbackText) {
    if (!btnNode) return;
    var useEl = btnNode.querySelector && btnNode.querySelector('use');
    if (useEl) useEl.setAttribute('href', '#' + symbolId);
    else btnNode.textContent = fallbackText;
  }

  function setupThemeAndSound() {
    var themeBtn = document.getElementById('themeToggle');
    var soundBtn = document.getElementById('soundToggle');
    var themeMeta = document.querySelector && document.querySelector('meta[name="theme-color"]');

    function applyTheme(theme) {
      document.documentElement.setAttribute('data-theme', theme);
      window.SPStore.setTheme(theme);
      if (themeMeta) themeMeta.setAttribute('content', theme === 'dark' ? '#11110f' : '#184e3d');
      if (themeBtn) {
        setSvgUse(themeBtn, theme === 'dark' ? 'ic-sun' : 'ic-moon', theme === 'dark' ? 'Claro' : 'Oscuro');
        themeBtn.setAttribute('aria-pressed', theme === 'dark' ? 'true' : 'false');
      }
    }

    function applySound() {
      var on = window.SPAudio ? window.SPAudio.isEnabled() : true;
      if (soundBtn) {
        setSvgUse(soundBtn, on ? 'ic-vol-on' : 'ic-vol-off', on ? 'Sonido' : 'Silencio');
        soundBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
      }
    }

    applyTheme(window.SPStore.getTheme());
    applySound();

    if (themeBtn) {
      themeBtn.addEventListener('click', function () {
        var curr = document.documentElement.getAttribute('data-theme') || 'light';
        applyTheme(curr === 'dark' ? 'light' : 'dark');
      });
    }
    if (soundBtn) {
      soundBtn.addEventListener('click', function () {
        if (window.SPAudio) window.SPAudio.toggle();
        applySound();
      });
    }
  }

  function setupMobileMenu() {
    var toggle = document.getElementById('menuToggle');
    var nav = document.getElementById('topnav-mobile');
    var label = document.getElementById('menuToggleLabel');
    if (!toggle || !nav) return;

    var DESKTOP = 861;
    function isOpen() { return !nav.hidden; }
    function open(val) {
      nav.hidden = !val;
      toggle.setAttribute('aria-expanded', val ? 'true' : 'false');
      toggle.setAttribute('aria-label', val ? 'Cerrar menú de navegación' : 'Abrir menú de navegación');
      if (label) label.textContent = val ? 'Cerrar' : 'Menú';
      var useEl = toggle.querySelector && toggle.querySelector('use');
      if (useEl) useEl.setAttribute('href', val ? '#ic-close' : '#ic-menu');
    }

    toggle.addEventListener('click', function (ev) {
      ev.stopPropagation();
      open(!isOpen());
    });
    nav.addEventListener('click', function (ev) {
      var link = ev.target.closest && ev.target.closest('a');
      if (link) open(false);
    });
    window.addEventListener('hashchange', function () {
      if (isOpen()) open(false);
    });
    document.addEventListener('click', function (ev) {
      if (!isOpen()) return;
      if (nav.contains(ev.target) || toggle.contains(ev.target)) return;
      open(false);
    });
    document.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape' && isOpen()) {
        open(false);
        toggle.focus();
      }
    });
    window.addEventListener('resize', function () {
      if (window.innerWidth >= DESKTOP && isOpen()) open(false);
    });
    open(false);
  }

  function mostrarVersion() {
    var nodo = document.getElementById('appVersion');
    if (!nodo) return;
    fetch('version.json', { cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (v) {
        if (!v || !v.build) return;
        var fecha = v.generado ? new Date(v.generado) : null;
        nodo.textContent = 'Compilación ' + v.build +
          (fecha ? ' · ' + fecha.toLocaleDateString('es-CO', { day: 'numeric', month: 'short', year: 'numeric' }) : '');
        nodo.hidden = false;
      })
      .catch(function () {});
  }

  function boot() {
    app.viewEl = document.getElementById('view');

    if (!window.SPStore.isAvailable()) {
      var warn = document.getElementById('storageWarn');
      if (warn) warn.hidden = false;
    }

    setupThemeAndSound();
    setupMobileMenu();
    UI.setupLightbox();

    window.addEventListener('hashchange', route);
    mostrarVersion();
    render(UI.spinner('Cargando banco oficial de preguntas…'));

    Promise.all([
      window.SPBank.load(),
      window.SPBank.loadDocumentos(),
      window.SPBank.loadResources(),
      window.SPStore.initBackendSync()
    ]).then(function () {
      var syncBadge = document.getElementById('syncModeBadge');
      if (syncBadge) {
        syncBadge.textContent = window.SPStore.isBackendActive()
          ? 'Modo local (SQLite + navegador)'
          : 'Modo estático (navegador)';
        syncBadge.hidden = false;
      }
      route();
    }).catch(function (err) {
      console.error(err);
      render(UI.errorPanel(
        'No se pudo cargar el banco de preguntas',
        'Si abriste index.html directamente desde el explorador de archivos, ejecuta ./start.sh y abre http://localhost:8000.'
      ));
    });
  }

  window.SPApp = {
    boot: boot,
    navigate: navigate,
    route: route,
    render: render,
    runSession: runSession,
    ultimaSesion: function () { return app.ultimaSesion; },
    sesionPendiente: sesionPendiente,
    reanudarSesion: reanudarSesion,
    resultsView: resultsView
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
