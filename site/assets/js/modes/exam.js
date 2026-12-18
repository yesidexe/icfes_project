/* ==========================================================================
   modes/exam.js — Simulacro cronometrado (sin retroalimentación hasta el final).
   Se expone como window.SPExam.
   ========================================================================== */
(function () {
  'use strict';

  var el = window.SPUI.el;
  var UI = window.SPUI;

  var state = {
    preset: 'generica',
    moduleIds: [],
    count: 40,
    minutes: 60,
    shuffleQuestions: true,
    shuffleOptions: true
  };

  var GENERIC_IDS = ['lectura_critica', 'razonamiento_cuantitativo', 'competencias_ciudadanas', 'ingles', 'pensamiento_cientifico'];
  var SPECIFIC_IDS = ['pensamiento_cientifico', 'diseno_software', 'formulacion_proyectos'];

  function available(ids) {
    return ids.filter(function (id) { return window.SPBank.questionsOf(id).length > 0; });
  }

  function setupView() {
    if (!state.moduleIds.length) state.moduleIds = available(GENERIC_IDS);

    var wrap = el('div');
    wrap.appendChild(el('div', { class: 'section__head' }, [
      el('h1', { text: 'Simulacro cronometrado' }),
      el('p', { text: 'Reloj regresivo, navegación libre y resultados consolidados al entregar.' })
    ]));

    wrap.appendChild(UI.requirementNote(
      'Este simulacro es una <strong>reproducción aproximada</strong> basada en preguntas oficiales del ICFES. El puntaje estimado de 0 a 300 es orientativo.'
    ));

    var setup = el('div', { class: 'setup', style: 'margin-top:24px' });
    var form = el('form', { class: 'stack', novalidate: true });

    var fs0 = el('fieldset', { class: 'fieldset' }, [
      el('legend', { text: '1. Tipo de simulacro' })
    ]);
    var presetBox = el('div', { class: 'checks' });
    var PRESETS = [
      { id: 'generica', title: 'Sesión genérica completa', hint: 'Lectura crítica, razonamiento cuantitativo, competencias ciudadanas, inglés y pensamiento científico.' },
      { id: 'especifica', title: 'Sesión de módulos específicos', hint: 'Pensamiento científico, diseño de software y formulación de proyectos.' },
      { id: 'custom', title: 'Personalizado', hint: 'Elige los módulos, cantidad y duración a tu medida.' }
    ];
    PRESETS.forEach(function (p) {
      var input = el('input', { type: 'radio', name: 'preset', value: p.id, checked: state.preset === p.id });
      var label = el('label', { class: 'check' + (input.checked ? ' check--on' : '') }, [
        input,
        el('span', null, [
          el('span', { class: 'check__label', text: p.title }),
          el('span', { class: 'check__hint', text: p.hint })
        ])
      ]);
      input.addEventListener('change', function () {
        state.preset = p.id;
        UI.$$('.check', presetBox).forEach(function (n) { n.classList.remove('check--on'); });
        label.classList.add('check--on');
        applyPreset();
        syncModules();
        refresh();
      });
      presetBox.appendChild(label);
    });
    fs0.appendChild(presetBox);
    form.appendChild(fs0);

    var fs1 = el('fieldset', { class: 'fieldset' }, [
      el('legend', { text: '2. Módulos incluidos' })
    ]);
    var checks = el('div', { class: 'checks' });
    window.SPBank.loaded().modules.filter(function (m) { return m.special !== 'escritura'; }).forEach(function (m) {
      var qs = window.SPBank.questionsOf(m.id);
      var input = el('input', { type: 'checkbox', value: m.id, checked: state.moduleIds.indexOf(m.id) !== -1 });
      if (!qs.length) input.disabled = true;
      var box = el('label', { class: 'check' + (input.checked ? ' check--on' : ''), 'aria-disabled': qs.length ? null : 'true' }, [
        input,
        el('span', null, [
          el('span', { class: 'check__label' }, [UI.icon(m.icon, 'ui-icon--sm'), el('span', { text: m.name })]),
          el('span', { class: 'check__hint', text: qs.length + ' preguntas · ' + window.SPBank.groupLabel(m.group) })
        ])
      ]);
      input.addEventListener('change', function () {
        var i = state.moduleIds.indexOf(m.id);
        if (input.checked && i === -1) state.moduleIds.push(m.id);
        if (!input.checked && i !== -1) state.moduleIds.splice(i, 1);
        box.classList.toggle('check--on', input.checked);
        state.preset = 'custom';
        UI.$$('input[name=preset]', presetBox).forEach(function (r) {
          r.checked = r.value === 'custom';
          r.closest('.check').classList.toggle('check--on', r.checked);
        });
        refresh();
      });
      checks.appendChild(box);
    });
    fs1.appendChild(checks);
    form.appendChild(fs1);

    var fs2 = el('fieldset', { class: 'fieldset' }, [
      el('legend', { text: '3. Tiempo y cantidad de preguntas' })
    ]);
    var countRange = el('input', { type: 'range', min: '10', max: '80', step: '5', value: String(state.count), id: 'examCount' });
    var countOut = el('output', { for: 'examCount', text: state.count + ' preguntas' });
    countRange.addEventListener('input', function () {
      state.count = parseInt(countRange.value, 10);
      countOut.textContent = state.count + ' preguntas';
      autoTime();
      refresh();
    });
    fs2.appendChild(el('div', { class: 'range mb-4' }, [countRange, countOut]));

    var minInput = el('input', { type: 'number', min: '5', max: '240', value: String(state.minutes), id: 'examMinutes', class: 'form-input', style: 'width:90px' });
    minInput.addEventListener('input', function () {
      state.minutes = Math.max(5, Math.min(240, parseInt(minInput.value, 10) || 60));
      refresh();
    });
    fs2.appendChild(el('div', { class: 'row mb-4' }, [
      el('label', { for: 'examMinutes', class: 'small', text: 'Minutos:' }),
      minInput,
      el('span', { class: 'small muted', text: '(ritmo sugerido ≈ 1,5 min/pregunta)' })
    ]));

    var shufQ = el('input', { type: 'checkbox', id: 'examShuffleQ', checked: state.shuffleQuestions });
    shufQ.addEventListener('change', function () { state.shuffleQuestions = shufQ.checked; });
    fs2.appendChild(el('label', { class: 'switch', for: 'examShuffleQ' }, [
      shufQ,
      el('span', { class: 'small', text: 'Barajar el orden (los textos compartidos permanecen agrupados y en orden)' })
    ]));

    form.appendChild(fs2);
    setup.appendChild(form);

    var aside = el('div', { class: 'stack' });
    var summary = el('div', { class: 'panel' });
    var startBtn = el('button', { class: 'btn btn--lg btn--block btn--accent', type: 'button', text: 'Comenzar simulacro' });
    startBtn.addEventListener('click', function () { start(); });
    aside.appendChild(summary);
    aside.appendChild(el('div', { class: 'panel' }, [
      el('h3', { text: 'Reglas del simulacro' }),
      el('ul', { class: 'small muted', style: 'padding-left:18px;margin-bottom:0' }, [
        el('li', { text: 'No verás aciertos ni errores hasta finalizar.' }),
        el('li', { text: 'Si recargas la página, tu avance se guarda y se descuenta el tiempo transcurrido.' }),
        el('li', { text: 'Si se agota el tiempo, la prueba se envía automáticamente.' })
      ])
    ]));
    setup.appendChild(aside);
    wrap.appendChild(setup);

    function applyPreset() {
      if (state.preset === 'generica') {
        state.moduleIds = available(GENERIC_IDS);
        state.count = Math.min(50, totalPool());
        autoTime();
      } else if (state.preset === 'especifica') {
        state.moduleIds = available(SPECIFIC_IDS);
        state.count = Math.min(50, totalPool());
        autoTime();
      }
      countRange.value = String(Math.min(80, Math.max(10, state.count)));
      countOut.textContent = state.count + ' preguntas';
      minInput.value = String(state.minutes);
    }

    function totalPool() { return window.SPBank.filterQuestions({ moduleIds: state.moduleIds }).length; }
    function autoTime() {
      state.minutes = Math.max(5, Math.round(window.SPScoring.suggestedSeconds(state.count) / 60));
      minInput.value = String(state.minutes);
    }
    function syncModules() {
      UI.$$('input[type=checkbox][value]', checks).forEach(function (input) {
        input.checked = state.moduleIds.indexOf(input.value) !== -1;
        input.closest('.check').classList.toggle('check--on', input.checked);
      });
    }

    function refresh() {
      var p = window.SPBank.filterQuestions({ moduleIds: state.moduleIds });
      var n = Math.min(state.count, p.length);
      summary.innerHTML = '';
      summary.appendChild(el('h3', { text: 'Tu simulacro' }));
      summary.appendChild(el('ul', { class: 'summary-list' }, [
        el('li', null, [el('span', { text: 'Módulos' }), el('strong', { text: String(state.moduleIds.length) })]),
        el('li', null, [el('span', { text: 'Banco disponible' }), el('strong', { text: p.length + ' preguntas' })]),
        el('li', null, [el('span', { text: 'Preguntas' }), el('strong', { text: String(n) })]),
        el('li', null, [el('span', { text: 'Tiempo límite' }), el('strong', { text: state.minutes + ' min' })]),
        el('li', null, [el('span', { text: 'Ritmo' }), el('strong', { text: n ? (state.minutes * 60 / n).toFixed(0) + ' s/pregunta' : '—' })])
      ]));
      startBtn.disabled = !n;
      summary.appendChild(el('div', { style: 'margin-top:14px' }, [startBtn]));
    }

    if (state.preset !== 'custom') applyPreset();
    syncModules();
    refresh();
    window.SPApp.render(wrap);
    return wrap;
  }

  function start() {
    var p = window.SPBank.filterQuestions({ moduleIds: state.moduleIds });
    if (!p.length) { UI.toast('Selecciona al menos un módulo con preguntas.'); return; }

    var chosen = window.SPBank.pickByBlocks(p, Math.min(state.count, p.length)).questions;
    if (!chosen.length) chosen = p.slice(0, Math.min(state.count, p.length));

    chosen.sort(function (a, b) {
      if (a.moduleId !== b.moduleId) return a.moduleId < b.moduleId ? -1 : 1;
      return a.number - b.number;
    });
    if (state.shuffleQuestions) chosen = window.SPBank.shuffleBlocks(chosen);
    showInstructions(chosen);
  }

  function showInstructions(chosen) {
    var perModule = Object.create(null);
    chosen.forEach(function (q) { perModule[q.moduleId] = (perModule[q.moduleId] || 0) + 1; });

    var list = el('ul', { class: 'summary-list' });
    Object.keys(perModule).forEach(function (mid) {
      var m = window.SPBank.moduleById(mid);
      list.appendChild(el('li', null, [
        el('span', { class: 'inline-with-icon' }, [UI.icon(m.icon, 'ui-icon--sm'), el('span', { text: m.name })]),
        el('strong', { text: perModule[mid] + ' preguntas' })
      ]));
    });

    var view = el('div', { class: 'reading' }, [
      el('h1', { text: 'Antes de comenzar' }),
      el('div', { class: 'card card--accent stack' }, [
        el('p', { class: 'mb-0', html: 'Vas a responder <strong>' + chosen.length + ' preguntas</strong> en <strong>' + state.minutes + ' minutos</strong>. El cronómetro inicia cuando pulses «Comenzar simulacro».' }),
        list,
        el('div', { class: 'notice' }, [
          el('p', { class: 'mb-0', text: 'Consejo: si un ítem te frena, usa «Marcar» (tecla M o F) y retómalo al final desde el mapa.' })
        ])
      ]),
      el('div', { class: 'row', style: 'margin-top:24px' }, [
        (function () {
          var b = el('button', { class: 'btn btn--lg btn--accent', type: 'button', text: 'Comenzar simulacro' });
          b.addEventListener('click', function () { run(chosen); });
          return b;
        })(),
        (function () {
          var b = el('button', { class: 'btn btn--ghost btn--lg', type: 'button', text: 'Volver a configurar' });
          b.addEventListener('click', function () { window.SPApp.navigate('#/simulacro'); });
          return b;
        })()
      ])
    ]);

    window.SPApp.render(view);
  }

  function run(chosen) {
    window.SPApp.runSession({
      questions: chosen,
      mode: 'simulacro',
      immediate: false,
      timeLimit: state.minutes * 60,
      shuffleOptions: state.shuffleOptions,
      meta: { moduleIds: state.moduleIds.slice(), count: chosen.length, minutes: state.minutes, title: 'Simulacro' },
      onFinish: function (summary, answers) {
        window.SPApp.resultsView(summary, answers, { exam: true });
      }
    });
  }

  window.SPExam = { setupView: setupView, start: start, state: state };
})();
