/* ==========================================================================
   modes/practice.js — configurador y ejecución del modo Práctica.
   Se expone como window.SPPractice.
   ========================================================================== */
(function () {
  'use strict';

  var el = window.SPUI.el;
  var UI = window.SPUI;

  var state = {
    moduleIds: [],
    competencies: [],
    difficulty: 'all', // all | explicadas | baja | media | alta
    count: 10,
    onlyUnseen: false,
    onlyFailed: false,
    shuffleQuestions: true,
    shuffleOptions: false,
    timed: false,
    minutes: 20
  };

  function availableModuleIds() {
    var bank = window.SPBank.loaded();
    if (!bank) return [];
    return bank.modules
      .filter(function (m) { return m.special !== 'escritura'; })
      .filter(function (m) { return (bank.byModule[m.id] || {}).questions && bank.byModule[m.id].questions.length; })
      .map(function (m) { return m.id; });
  }

  function pool() {
    var opts = {
      moduleIds: state.moduleIds,
      competencies: state.competencies,
      onlyUnseen: state.onlyUnseen,
      onlyFailed: state.onlyFailed
    };
    if (state.difficulty === 'explicadas') opts.onlyExplained = true;
    else if (state.difficulty !== 'all') opts.difficulties = [state.difficulty];
    return window.SPBank.filterQuestions(opts);
  }

  function setupView() {
    var bank = window.SPBank.loaded();
    var mods = bank.modules.filter(function (m) { return m.special !== 'escritura'; });

    if (!state.moduleIds.length) state.moduleIds = availableModuleIds();

    var wrap = el('div');
    wrap.appendChild(el('div', { class: 'section__head' }, [
      el('h1', { text: 'Configurar práctica' }),
      el('p', { text: 'Selecciona módulos y cantidad de reactivos. Recibirás justificación inmediata en cada respuesta.' })
    ]));

    var setup = el('div', { class: 'setup' });
    var form = el('form', { class: 'stack', novalidate: true });

    /* Paso 1: módulos */
    var fs1 = el('fieldset', { class: 'fieldset' }, [
      el('legend', { text: '1. ¿Qué módulos quieres practicar?' })
    ]);
    var checks = el('div', { class: 'checks' });
    mods.forEach(function (m) {
      var qs = (bank.byModule[m.id] || {}).questions || [];
      var input = el('input', { type: 'checkbox', value: m.id, checked: state.moduleIds.indexOf(m.id) !== -1 });
      var box = el('label', { class: 'check' + (input.checked ? ' check--on' : ''), dataset: { module: m.id } }, [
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
        refresh();
      });
      checks.appendChild(box);
    });
    fs1.appendChild(checks);

    var rowAll = el('div', { class: 'row', style: 'margin-top:12px' });
    var bAll = el('button', { class: 'btn btn--ghost btn--sm', type: 'button', text: 'Todos' });
    bAll.addEventListener('click', function () { state.moduleIds = availableModuleIds(); syncSetup(); refresh(); });
    var bGen = el('button', { class: 'btn btn--ghost btn--sm', type: 'button', text: 'Solo genéricas' });
    bGen.addEventListener('click', function () {
      state.moduleIds = availableModuleIds().filter(function (id) { return window.SPBank.moduleById(id).group === 'generica'; });
      syncSetup(); refresh();
    });
    var bEsp = el('button', { class: 'btn btn--ghost btn--sm', type: 'button', text: 'Solo específicas' });
    bEsp.addEventListener('click', function () {
      state.moduleIds = availableModuleIds().filter(function (id) { return window.SPBank.moduleById(id).group === 'especifica'; });
      syncSetup(); refresh();
    });
    var bNone = el('button', { class: 'btn btn--ghost btn--sm', type: 'button', text: 'Ninguno' });
    bNone.addEventListener('click', function () { state.moduleIds = []; syncSetup(); refresh(); });
    rowAll.appendChild(bAll); rowAll.appendChild(bGen); rowAll.appendChild(bEsp); rowAll.appendChild(bNone);
    fs1.appendChild(rowAll);
    form.appendChild(fs1);

    /* Paso 2: competencias (plegable y opcional) */
    var compAbierto = false;
    var compResumen = el('span', { class: 'fieldset__hint' });
    var compCaret = el('span', { class: 'fieldset__caret', 'aria-hidden': 'true', text: '▸' });
    var compWrap = el('div', { class: 'fieldset__body hidden', id: 'competenciasBody' });
    var compToggle = el('button', {
      class: 'fieldset__toggle', type: 'button',
      'aria-expanded': 'false', 'aria-controls': 'competenciasBody'
    }, [
      compCaret,
      el('span', null, [
        el('strong', { text: '2. Filtrar por competencia ' }),
        el('span', { class: 'badge badge--muted', text: 'OPCIONAL' }),
        el('br'),
        compResumen
      ])
    ]);
    compToggle.addEventListener('click', function () {
      compAbierto = !compAbierto;
      compWrap.classList.toggle('hidden', !compAbierto);
      compCaret.textContent = compAbierto ? '▾' : '▸';
      compToggle.setAttribute('aria-expanded', compAbierto ? 'true' : 'false');
      if (compAbierto) renderCompetencies();
    });
    form.appendChild(el('fieldset', { class: 'fieldset' }, [compToggle, compWrap]));

    /* Paso 3: configuración */
    var fs3 = el('fieldset', { class: 'fieldset' }, [
      el('legend', { text: '3. Configura la sesión' })
    ]);

    var range = el('input', { type: 'range', min: '5', max: '50', step: '5', value: String(state.count), id: 'practiceCount' });
    var out = el('output', { for: 'practiceCount', text: state.count + ' preguntas' });
    range.addEventListener('input', function () {
      state.count = parseInt(range.value, 10);
      out.textContent = state.count + ' preguntas';
      refresh();
    });
    fs3.appendChild(el('div', { class: 'range mb-4' }, [range, out]));

    var diffSel = el('select', { class: 'form-select', id: 'practiceDiffSelect', style: 'max-width:380px;margin-bottom:12px' }, [
      el('option', { value: 'all', text: 'Fuente / dificultad: Todas (cuadernillos + explicadas)' }),
      el('option', { value: 'explicadas', text: 'Solo preguntas explicadas por el ICFES (24)' }),
      el('option', { value: 'baja', text: 'Explicadas: Dificultad baja' }),
      el('option', { value: 'media', text: 'Explicadas: Dificultad media' }),
      el('option', { value: 'alta', text: 'Explicadas: Dificultad alta' })
    ]);
    diffSel.value = state.difficulty;
    diffSel.addEventListener('change', function () { state.difficulty = diffSel.value; refresh(); });
    fs3.appendChild(el('div', { class: 'mb-4' }, [
      el('label', { for: 'practiceDiffSelect', class: 'small', style: 'display:block;font-weight:600;margin-bottom:4px', text: 'Filtro de fuente o dificultad:' }),
      diffSel
    ]));

    fs3.appendChild(switchRow('practiceUnseen', 'Solo preguntas que nunca he visto', state.onlyUnseen, function (v) { state.onlyUnseen = v; refresh(); }));
    fs3.appendChild(switchRow('practiceFailed', 'Solo preguntas que he fallado antes', state.onlyFailed, function (v) { state.onlyFailed = v; refresh(); }));
    fs3.appendChild(switchRow('practiceShuffle', 'Barajar el orden (los textos compartidos permanecen agrupados y en orden)', state.shuffleQuestions, function (v) { state.shuffleQuestions = v; }));
    fs3.appendChild(switchRow('practiceShuffleOpts', 'Barajar el orden de las opciones', state.shuffleOptions, function (v) { state.shuffleOptions = v; }));
    fs3.appendChild(switchRow('practiceTimed', 'Poner límite de tiempo', state.timed, function (v) {
      state.timed = v;
      minutesRow.classList.toggle('hidden', !v);
    }));

    var minutesInput = el('input', { type: 'number', min: '2', max: '180', value: String(state.minutes), id: 'practiceMinutes', class: 'form-input', style: 'width:90px' });
    minutesInput.addEventListener('input', function () {
      state.minutes = Math.max(2, Math.min(180, parseInt(minutesInput.value, 10) || 20));
    });
    var minutesRow = el('div', { class: 'row' + (state.timed ? '' : ' hidden'), style: 'margin:4px 0 8px 32px' }, [
      el('label', { for: 'practiceMinutes', class: 'small', text: 'Minutos:' }),
      minutesInput,
      el('span', { class: 'small muted', text: '(sugerido: ~1,5 min por pregunta)' })
    ]);
    fs3.appendChild(minutesRow);
    form.appendChild(fs3);

    var aside = el('div', { class: 'stack' });
    var summary = el('div', { class: 'panel' });
    var startBtn = el('button', { class: 'btn btn--accent btn--lg btn--block', type: 'button', text: 'Comenzar práctica' });
    startBtn.addEventListener('click', function () { start(); });
    aside.appendChild(summary);
    aside.appendChild(el('div', { class: 'panel' }, [
      el('h3', { text: 'Cómo funciona' }),
      el('ul', { class: 'small muted', style: 'padding-left:18px;margin-bottom:0' }, [
        el('li', { text: 'Elige una opción y confirma con «Comprobar respuesta».' }),
        el('li', { text: 'Los bloques de inglés o lectura compartida se resuelven juntos en una sola vista.' }),
        el('li', { text: 'Si fallas, verás por qué tu opción no aplica, la clave correcta y un concepto clave.' })
      ])
    ]));

    setup.appendChild(form);
    setup.appendChild(aside);
    wrap.appendChild(setup);

    var debouncedRefresh = UI.debounce(refresh, 120);

    function switchRow(id, label, checked, onChange) {
      var input = el('input', { type: 'checkbox', id: id, checked: checked });
      input.addEventListener('change', function () { onChange(input.checked); });
      return el('label', { class: 'switch', for: id }, [
        input,
        el('span', { class: 'small', text: label })
      ]);
    }

    function syncSetup() {
      UI.$$('input[type=checkbox][value]', checks).forEach(function (input) {
        input.checked = state.moduleIds.indexOf(input.value) !== -1;
        input.closest('.check').classList.toggle('check--on', input.checked);
      });
    }

    function actualizarResumenCompetencias() {
      var total = window.SPBank.competencies(state.moduleIds).length;
      var elegidas = state.competencies.length;
      compResumen.textContent = elegidas
        ? elegidas + ' de ' + total + ' competencias seleccionadas (toca para cambiarlas)'
        : 'Sin filtro: se practican todas las competencias (' + total + ' disponibles).';
    }

    function renderCompetencies() {
      compWrap.innerHTML = '';
      var comps = window.SPBank.competencies(state.moduleIds);
      if (!comps.length) {
        compWrap.appendChild(el('p', { class: 'small muted mb-0', text: 'Selecciona al menos un módulo para ver sus competencias.' }));
        return;
      }
      state.competencies = state.competencies.filter(function (c) {
        return comps.some(function (x) { return x.competency === c; });
      });

      var byModule = Object.create(null);
      comps.forEach(function (c) { (byModule[c.moduleId] = byModule[c.moduleId] || []).push(c); });

      var box = el('div', { class: 'checks' });
      Object.keys(byModule).forEach(function (mid) {
        var m = window.SPBank.moduleById(mid);
        var group = el('div', { style: 'grid-column:1/-1' });
        group.appendChild(el('p', { class: 'small', style: 'margin:8px 0 4px' }, [
          el('strong', { class: 'inline-with-icon' }, [UI.icon(m.icon, 'ui-icon--sm'), el('span', { text: m.name })])
        ]));
        byModule[mid].forEach(function (c) {
          var n = window.SPBank.filterQuestions({ moduleIds: [mid], competencies: [c.competency] }).length;
          var input = el('input', { type: 'checkbox', checked: state.competencies.indexOf(c.competency) !== -1 });
          var label = el('label', { class: 'check' + (input.checked ? ' check--on' : '') }, [
            input,
            el('span', null, [
              el('span', { class: 'check__label', text: c.competency }),
              el('span', { class: 'check__hint', text: n + ' preguntas' })
            ])
          ]);
          input.addEventListener('change', function () {
            var i = state.competencies.indexOf(c.competency);
            if (input.checked && i === -1) state.competencies.push(c.competency);
            if (!input.checked && i !== -1) state.competencies.splice(i, 1);
            label.classList.toggle('check--on', input.checked);
            debouncedRefresh();
          });
          group.appendChild(label);
        });
        box.appendChild(group);
      });
      compWrap.appendChild(box);
    }

    function refresh() {
      actualizarResumenCompetencias();
      if (compAbierto) renderCompetencies();
      var p = pool();
      var avg = p.length ? window.SPScoring.suggestedSeconds(Math.min(state.count, p.length)) : 0;

      summary.innerHTML = '';
      summary.appendChild(el('h3', { text: 'Resumen de la sesión' }));
      summary.appendChild(el('ul', { class: 'summary-list' }, [
        el('li', null, [el('span', { text: 'Módulos' }), el('strong', { text: String(state.moduleIds.length) })]),
        el('li', null, [el('span', { text: 'Disponibles con filtros' }), el('strong', { text: String(p.length) })]),
        el('li', null, [el('span', { text: 'A practicar' }), el('strong', { text: String(Math.min(state.count, p.length)) })]),
        state.timed
          ? el('li', null, [el('span', { text: 'Tiempo' }), el('strong', { text: state.minutes + ' min' })])
          : el('li', null, [el('span', { text: 'Ritmo sugerido' }), el('strong', { text: window.SPScoring.formatDuration(avg) })])
      ]));
      startBtn.disabled = p.length === 0;
      summary.appendChild(el('div', { style: 'margin-top:14px' }, [startBtn]));
      if (!p.length) {
        summary.appendChild(el('p', { class: 'small muted mb-0', text: 'No hay preguntas que coincidan con esos filtros.' }));
      }
    }

    refresh();
    window.SPApp.render(wrap);
    return wrap;
  }

  function start() {
    var p = pool();
    if (!p.length) { UI.toast('No hay preguntas con los filtros elegidos.'); return; }

    var elegidas = window.SPBank.pickByBlocks(p, Math.min(state.count, p.length));
    var chosen = elegidas.questions;
    if (!chosen.length) chosen = p.slice(0, Math.min(state.count, p.length));

    if (state.shuffleQuestions) {
      chosen = window.SPBank.shuffleBlocks(chosen);
    } else {
      chosen.sort(function (a, b) {
        if (a.moduleId !== b.moduleId) return a.moduleId < b.moduleId ? -1 : 1;
        return a.number - b.number;
      });
    }

    window.SPApp.runSession({
      questions: chosen,
      mode: 'practica',
      immediate: true,
      timeLimit: state.timed ? state.minutes * 60 : null,
      shuffleOptions: state.shuffleOptions,
      meta: { moduleIds: state.moduleIds.slice(), count: chosen.length, title: 'Práctica' },
      onFinish: function (summary, answers) {
        window.SPApp.resultsView(summary, answers);
      }
    });
  }

  window.SPPractice = { setupView: setupView, start: start, state: state };
})();
