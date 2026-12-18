/* ==========================================================================
   runner.js — motor compartido de resolución de preguntas (Práctica y Simulacro).
   Se expone como window.SPRunner.
   ========================================================================== */
(function () {
  'use strict';

  var el = window.SPUI.el;
  var esc = window.SPUI.esc;

  function create(cfg) {
    var runnerTestHook = { confirmar: null };
    var questions = cfg.questions.slice();
    var immediate = !!cfg.immediate;
    var state = {
      index: 0,
      answers: Object.create(null),
      flagged: Object.create(null),
      startedAt: Date.now(),
      questionStart: Date.now(),
      finished: false,
      remaining: cfg.timeLimit || null
    };
    var retomada = false;

    if (cfg.resume) {
      var r = cfg.resume;
      retomada = true;
      state.index = Math.min(Math.max(0, r.index || 0), questions.length - 1);
      Object.keys(r.answers || {}).forEach(function (qid) { state.answers[qid] = r.answers[qid]; });
      (r.flagged || []).forEach(function (qid) { state.flagged[qid] = true; });
      if (cfg.timeLimit != null) {
        var transcurrido = Math.round((Date.now() - (r.savedAt || Date.now())) / 1000);
        state.remaining = Math.max(0, (r.remaining != null ? r.remaining : cfg.timeLimit) - transcurrido);
      }
    }

    var timerId = null;
    var root = null;
    var mobileMapOpen = false;
    var optionOrder = Object.create(null);

    function optionsFor(q) {
      if (!optionOrder[q.id]) {
        optionOrder[q.id] = cfg.shuffleOptions ? window.SPBank.shuffle(q.options) : q.options.slice();
      }
      return optionOrder[q.id];
    }

    var bloques = (function () {
      var vistos = Object.create(null);
      var out = [];
      questions.forEach(function (q, i) {
        if (!q.passageGroup) { out.push({ tipo: 'suelta', i: i, q: q }); return; }
        if (vistos[q.passageGroup] === undefined) {
          vistos[q.passageGroup] = out.length;
          out.push({ tipo: 'bloque', grupo: q.passageGroup, items: [i] });
        } else {
          out[vistos[q.passageGroup]].items.push(i);
        }
      });
      return out;
    })();

    var bloqueDe = Object.create(null);
    bloques.forEach(function (b, bi) {
      if (b.tipo === 'bloque') b.items.forEach(function (i) { bloqueDe[i] = bi; });
      else bloqueDe[b.i] = bi;
    });

    function current() { return questions[state.index]; }

    function bloqueRevelado(b) {
      if (!immediate) return false;
      return b.items.some(function (i) {
        var a = state.answers[questions[i].id];
        return !!(a && a.chosenKey && a.locked);
      });
    }

    function confirmarSalida(alConfirmar) {
      var sinResponder = questions.filter(function (qq) { return !state.answers[qq.id]; }).length;
      if (!sinResponder) { alConfirmar(); return; }
      var pendiente = window.SPUI.confirmDialog({
        title: sinResponder === 1
          ? 'Te queda 1 pregunta sin responder'
          : 'Te quedan ' + sinResponder + ' preguntas sin responder',
        message: 'Si terminas ahora, las preguntas sin responder contarán como incorrectas en tu reporte.',
        acceptText: 'Terminar de todas formas',
        cancelText: 'Seguir respondiendo'
      });
      runnerTestHook.confirmar = alConfirmar;
      pendiente.then(function (ok) { if (ok) alConfirmar(); });
    }

    function guardarProgreso() {
      if (state.finished || !window.SPStore.saveResume) return;
      window.SPStore.saveResume({
        mode: cfg.mode,
        qids: questions.map(function (q) { return q.id; }),
        index: state.index,
        answers: state.answers,
        flagged: Object.keys(state.flagged),
        remaining: state.remaining,
        timeLimit: cfg.timeLimit || null,
        shuffleOptions: !!cfg.shuffleOptions,
        optionOrder: optionOrder,
        meta: cfg.meta || {},
        startedAt: state.startedAt
      });
    }

    function answerOf(q) { return state.answers[q.id] || null; }

    function record(q, chosenKey, confirmarYa) {
      var prev = state.answers[q.id];
      var seconds = Math.round((Date.now() - state.questionStart) / 1000);
      state.answers[q.id] = {
        chosenKey: chosenKey,
        correct: !!q.correct && chosenKey === q.correct,
        seconds: (prev ? prev.seconds : 0) + Math.max(0, seconds),
        locked: !!confirmarYa
      };
      state.questionStart = Date.now();
    }

    function render() {
      var bi = bloqueDe[state.index];
      var b = bloques[bi];
      if (b && b.tipo === 'bloque' && b.items.length > 1) return renderBloque(b, bi);
      return renderSuelta();
    }

    function renderBloque(b, bi) {
      var primera = questions[b.items[0]];
      var revelado = bloqueRevelado(b);
      var body = el('div', { class: 'qcard__body' });

      var est = window.SPUI.renderStimulus(primera);
      if (est) body.appendChild(est);

      body.appendChild(el('p', {
        class: 'group-intro',
        text: 'Este texto responde ' + b.items.length + ' preguntas seguidas (n.º ' +
          primera.number + ' a ' + questions[b.items[b.items.length - 1]].number +
          '). Se muestran juntas y en su orden original.'
      }));

      var lista = el('div', { class: 'group-list' });
      b.items.forEach(function (i) {
        var q = questions[i];
        var a = state.answers[q.id];
        var itemCfg = {
          disabled: revelado,
          onChange: function (valor) {
            if (valor) elegirEnBloque(q, valor);
            else borrarEnBloque(q);
          }
        };
        if (revelado) {
          itemCfg.correct = !!(a && a.correct);
          itemCfg.feedback = feedbackDe(q, a);
        }
        lista.appendChild(window.SPUI.groupItem(q, a ? a.chosenKey : '', itemCfg));
      });
      body.appendChild(lista);

      var foot = el('div', { class: 'qcard__foot' });
      var prev = el('button', { class: 'btn btn--ghost', type: 'button', text: '← Anterior' });
      prev.disabled = bi === 0;
      prev.addEventListener('click', function () { irABloque(bi - 1); });

      var ultimo = bi >= bloques.length - 1;
      var pendientes = b.items.filter(function (i) { return !state.answers[questions[i].id]; }).length;

      foot.appendChild(prev);
      foot.appendChild(el('span', {
        class: 'small ' + (pendientes ? 'muted' : ''),
        text: pendientes ? pendientes + ' sin elegir' : 'Todo elegido'
      }));
      foot.appendChild(el('span', { style: 'margin-left:auto' }));

      if (immediate && !revelado) {
        var elegidas = b.items.length - pendientes;
        var comprobar = el('button', {
          class: 'btn btn--accent' + (elegidas ? ' btn--pulse' : ''), type: 'button',
          text: 'Comprobar respuestas' + (pendientes ? ' (' + elegidas + '/' + b.items.length + ')' : '')
        });
        comprobar.disabled = pendientes === b.items.length;
        comprobar.addEventListener('click', function () { comprobarBloque(b); });
        foot.appendChild(comprobar);
      }

      var sig = el('button', {
        class: 'btn', type: 'button',
        text: ultimo ? 'Finalizar y ver resultados' : 'Siguiente →'
      });
      sig.addEventListener('click', function () {
        if (ultimo) confirmarSalida(function () { finish(false); });
        else irABloque(bi + 1);
      });
      foot.appendChild(sig);

      var head = el('div', { class: 'qcard__head' }, [
        el('span', {
          class: 'qcard__num',
          text: 'Pregunta ' + primera.number + ' - ' + questions[b.items[b.items.length - 1]].number
        }),
        window.SPUI.groupBadge(primera.group),
        el('span', { class: 'badge badge--muted' }, [window.SPUI.icon(primera.moduleIcon, 'ui-icon--sm'), el('span', { text: primera.moduleName })]),
        primera.sourceKind === 'ejemplos_explicados'
          ? el('span', { class: 'badge badge--accent', text: 'Explicada' })
          : (primera.year ? el('span', { class: 'badge badge--muted', text: 'Cuadernillo ' + primera.year }) : null),
        revelado
          ? (function () {
              var bien = b.items.filter(function (i) {
                var a = state.answers[questions[i].id];
                return !!(a && a.correct);
              }).length;
              return el('span', {
                class: 'badge ' + (bien === b.items.length ? 'badge--ok' : 'badge--bad'),
                text: bien + '/' + b.items.length + ' correctas'
              });
            })()
          : null
      ]);

      var card = el('div', { class: 'qcard' }, [head, body, foot]);
      var mainCol = el('div', null, [mobileHud(), card]);
      var view = el('div', { class: 'runner' }, [mainCol, aside()]);
      if (root) { root.innerHTML = ''; root.appendChild(view); }
      return view;
    }

    function feedbackDe(q, a) {
      var fb = window.SPScoring.buildFeedback(q, a ? a.chosenKey : '__none__');
      var caja = el('div', { class: 'group-item__fb-body' });
      var correcta = q.options.filter(function (o) { return o.key === q.correct; })[0];

      if (!fb.correct && correcta) {
        caja.appendChild(el('p', {
          class: 'mb-0',
          html: '<strong>Respuesta correcta: ' + q.correct + '. ' + esc(correcta.text) + '</strong>'
        }));
      }
      if (!fb.correct && fb.reason) {
        caja.appendChild(el('p', { class: 'mb-0', text: 'Tu opción (' + fb.chosenKey + '): ' + fb.reason }));
      }
      var explica = (correcta && correcta.feedback) || q.generalFeedback;
      if (explica) {
        caja.appendChild(el('p', { class: 'mb-0', text: (!fb.correct ? 'Por qué es correcta: ' : '') + explica }));
      }
      if (fb.conceptTip) {
        caja.appendChild(window.SPUI.conceptTipBox(fb.conceptTip, 'margin-top:8px;margin-bottom:0'));
      }
      return caja;
    }

    function elegirEnBloque(q, valor) {
      if (window.SPAudio) window.SPAudio.play('click');
      record(q, valor, false);
      guardarProgreso();
      render();
    }

    function borrarEnBloque(q) {
      if (state.answers[q.id] && state.answers[q.id].locked && immediate) return;
      delete state.answers[q.id];
      guardarProgreso();
      render();
    }

    function comprobarBloque(b) {
      var allOk = true;
      var checked = 0;
      b.items.forEach(function (i) {
        var q = questions[i];
        var a = state.answers[q.id];
        if (a && a.chosenKey && !a.locked) {
          a.locked = true;
          checked++;
          if (!a.correct) allOk = false;
          window.SPStore.recordAnswer(q.id, a.correct);
        }
      });
      if (checked && window.SPAudio) window.SPAudio.play(allOk ? 'correct' : 'incorrect');
      guardarProgreso();
      render();
      var head = root && root.querySelector('.qcard');
      if (head) head.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }

    function irABloque(bi) {
      if (bi < 0 || bi >= bloques.length) return;
      state.index = bloques[bi].tipo === 'bloque' ? bloques[bi].items[0] : bloques[bi].i;
      state.questionStart = Date.now();
      guardarProgreso();
      render();
      var head = root && root.querySelector('.qcard');
      if (head) head.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }

    function renderSuelta() {
      var q = current();
      var a = answerOf(q);
      var locked = !!(a && a.locked && immediate);

      var body = el('div', { class: 'qcard__body' });
      var stimulus = window.SPUI.renderStimulus(q);
      if (stimulus) body.appendChild(stimulus);
      body.appendChild(window.SPUI.renderStem(q));

      var list = el('ul', { class: 'options', role: 'list' });
      optionsFor(q).forEach(function (opt) {
        var isChosen = a && a.chosenKey === opt.key;
        var isCorrect = q.correct && opt.key === q.correct;
        var revelar = locked && immediate;
        var cls = 'option';
        if (locked) cls += ' option--locked';
        if (revelar && isCorrect) cls += ' option--correct';
        if (revelar && isChosen && !isCorrect) cls += ' option--wrong';
        if (isChosen && !revelar) cls += ' option--chosen';

        var btn = el('button', {
          type: 'button',
          class: cls,
          'aria-pressed': isChosen ? 'true' : 'false',
          dataset: { key: opt.key }
        }, [
          el('span', { class: 'option__key', 'aria-hidden': 'true', text: opt.key }),
          el('span', { class: 'option__text', html: opt.text.split('\n').map(esc).join('<br>') }),
          (isChosen && !revelar)
            ? el('span', { class: 'option__check', 'aria-hidden': 'true' }, [window.SPUI.icon('check', 'ui-icon--sm'), el('span', { text: 'tu respuesta' })])
            : null
        ]);

        if (locked) {
          btn.disabled = true;
          btn.setAttribute('aria-disabled', 'true');
        } else {
          btn.addEventListener('click', function () { choose(opt.key); });
        }

        var li = el('li', null, [btn]);
        li.dataset.key = opt.key;
        list.appendChild(li);
      });
      body.appendChild(list);

      if (!q.correct) {
        body.appendChild(el('div', { class: 'notice notice--warn', style: 'margin-top:16px' }, [
          el('strong', { text: 'Pregunta sin clave registrada. ' }),
          el('span', { text: 'Se muestra por completitud del cuadernillo, pero no se califica.' })
        ]));
      }

      if (q.passageGroup) {
        var mismoBloque = questions.filter(function (qq) { return qq.passageGroup === q.passageGroup; });
        if (mismoBloque.length > 1) {
          var pos = mismoBloque.map(function (qq) { return qq.number; });
          body.appendChild(el('p', {
            class: 'passage-hint',
            text: 'Este texto responde ' + mismoBloque.length + ' preguntas seguidas (n.º ' + pos.join(', ') + ').'
          }));
        }
      }

      if (locked && immediate) {
        body.appendChild(feedbackBlock(q, a));
      }

      var foot = el('div', { class: 'qcard__foot' });
      var prevBtn = el('button', { class: 'btn btn--ghost', type: 'button', text: '← Anterior' });
      prevBtn.disabled = state.index === 0;
      prevBtn.addEventListener('click', function () { go(-1); });

      var flagBtn = el('button', {
        class: 'btn btn--ghost', type: 'button',
        'aria-pressed': state.flagged[q.id] ? 'true' : 'false'
      }, [
        window.SPUI.icon(state.flagged[q.id] ? 'flag-fill' : 'flag', 'ui-icon--sm'),
        el('span', { text: state.flagged[q.id] ? 'Marcada' : 'Marcar' })
      ]);
      flagBtn.addEventListener('click', function () {
        if (state.flagged[q.id]) delete state.flagged[q.id];
        else state.flagged[q.id] = true;
        if (window.SPAudio) window.SPAudio.play('click');
        guardarProgreso();
        render();
      });

      var ultima = state.index >= questions.length - 1;
      var elegida = !!(a && a.chosenKey);
      var sinComprobar = !locked && elegida;

      var checkBtn = null;
      if (immediate && sinComprobar) {
        checkBtn = el('button', { class: 'btn btn--accent btn--pulse', type: 'button', text: 'Comprobar respuesta' });
        checkBtn.addEventListener('click', function () { comprobar(); });
      }

      var nextBtn = el('button', { class: 'btn', type: 'button', text: ultima ? 'Finalizar y ver resultados' : 'Siguiente →' });
      nextBtn.addEventListener('click', function () {
        if (ultima) {
          avanzar(function () { confirmarSalida(function () { finish(false); }); });
        } else {
          avanzar(function () { go(1); });
        }
      });

      foot.appendChild(prevBtn);
      foot.appendChild(flagBtn);
      if (!immediate) {
        var pend = questions.filter(function (qq) { return !state.answers[qq.id]; }).length;
        foot.appendChild(el('span', {
          class: 'small muted',
          text: pend ? pend + ' sin responder' : 'Todas respondidas'
        }));
      }
      foot.appendChild(el('span', { style: 'margin-left:auto' }));
      if (checkBtn) foot.appendChild(checkBtn);
      foot.appendChild(nextBtn);
      if (cfg.onQuit) {
        var quit = el('button', { class: 'btn btn--quiet btn--sm', type: 'button', text: 'Salir' });
        quit.addEventListener('click', function () { cfg.onQuit(state); });
        foot.appendChild(quit);
      }

      var head = el('div', { class: 'qcard__head' }, [
        el('span', { class: 'qcard__num', text: 'Pregunta ' + (state.index + 1) + ' de ' + questions.length }),
        window.SPUI.groupBadge(q.group),
        el('span', { class: 'badge badge--muted' }, [window.SPUI.icon(q.moduleIcon, 'ui-icon--sm'), el('span', { text: q.moduleName })]),
        q.sourceKind === 'ejemplos_explicados'
          ? el('span', { class: 'badge badge--accent', text: 'Explicada' })
          : (q.year ? el('span', { class: 'badge badge--muted', text: 'Cuadernillo ' + q.year }) : null),
        q.difficulty ? el('span', {
          class: 'badge ' + (q.difficulty === 'alta' ? 'badge--warn' : 'badge--muted'),
          text: 'Dificultad ' + q.difficulty
        }) : null
      ]);

      var card = el('div', { class: 'qcard' }, [head, body, foot]);
      var mainCol = el('div', null, [mobileHud(), card]);
      var view = el('div', { class: 'runner' }, [mainCol, aside()]);
      if (root) { root.innerHTML = ''; root.appendChild(view); }
      return view;
    }

    function mobileHud() {
      var answered = questions.filter(function (qq) {
        var a = state.answers[qq.id];
        return !!(a && (a.locked || !immediate));
      }).length;
      var meta = el('div', { class: 'runner-hud__meta' }, [
        el('span', { text: 'Avance: ' + answered + ' / ' + questions.length })
      ]);
      if (state.remaining != null) {
        meta.appendChild(el('span', {
          class: 'runner-hud__clock' + (state.remaining <= 60 ? ' timer--low' : ''),
          id: 'clockMobile',
          text: window.SPScoring.formatClock(state.remaining)
        }));
      }
      var drawer = el('div', { class: 'runner-hud__drawer' + (mobileMapOpen ? '' : ' hidden') }, [
        navGrid(function () { mobileMapOpen = false; })
      ]);
      var mapBtn = el('button', {
        class: 'btn btn--ghost btn--sm',
        type: 'button',
        'aria-expanded': mobileMapOpen ? 'true' : 'false'
      }, [
        window.SPUI.icon('map', 'ui-icon--sm'),
        el('span', { text: mobileMapOpen ? 'Cerrar mapa' : 'Mapa' })
      ]);
      mapBtn.addEventListener('click', function () {
        mobileMapOpen = !mobileMapOpen;
        drawer.classList.toggle('hidden', !mobileMapOpen);
        mapBtn.setAttribute('aria-expanded', mobileMapOpen ? 'true' : 'false');
        var sp = mapBtn.querySelector && mapBtn.querySelector('span:last-child');
        if (sp) sp.textContent = mobileMapOpen ? 'Cerrar mapa' : 'Mapa';
      });
      return el('div', { class: 'runner-hud' }, [
        el('div', { class: 'runner-hud__bar' }, [meta, mapBtn]),
        drawer
      ]);
    }

    function aside() {
      var panelNav = el('div', { class: 'panel' }, [
        el('h3', { text: 'Navegación' }),
        navGrid()
      ]);

      var panelInfo = el('div', { class: 'panel' }, [
        el('h3', { text: immediate ? 'Sesión de práctica' : 'Simulacro en curso' })
      ]);

      if (state.remaining != null) {
        var t = el('div', { class: 'timer' + (state.remaining <= 60 ? ' timer--low' : ''), id: 'clock', text: window.SPScoring.formatClock(state.remaining) });
        panelInfo.appendChild(el('div', { class: 'timer__label', text: 'Tiempo restante' }));
        panelInfo.appendChild(t);
      }

      var answered = questions.filter(function (q) {
        var a = state.answers[q.id];
        return !!(a && (a.locked || !immediate));
      }).length;
      var correct = questions.filter(function (q) {
        var a = state.answers[q.id];
        return !!(a && a.locked && a.correct);
      }).length;

      panelInfo.appendChild(el('ul', { class: 'summary-list' }, [
        el('li', null, [el('span', { text: 'Respondidas' }), el('strong', { text: answered + ' / ' + questions.length })]),
        el('li', null, [el('span', { text: 'Sin responder' }), el('strong', { text: (questions.length - answered) + '' })]),
        immediate ? el('li', null, [el('span', { text: 'Aciertos' }), el('strong', { text: correct + '' })]) : null,
        el('li', null, [el('span', { text: 'Marcadas' }), el('strong', { text: Object.keys(state.flagged).length + '' })])
      ]));

      var btns = el('div', { class: 'row', style: 'margin-top:12px' });
      if (bloqueDe[state.index] < bloques.length - 1) {
        var fin = el('button', {
          class: 'btn btn--ghost btn--block', type: 'button',
          text: immediate ? 'Terminar y ver resultados' : 'Entregar simulacro ahora'
        });
        fin.addEventListener('click', function () {
          avanzar(function () { confirmarSalida(function () { finish(false); }); });
        });
        btns.appendChild(fin);
      } else {
        btns.appendChild(el('p', {
          class: 'small muted mb-0',
          text: 'Usa «Finalizar y ver resultados» para cerrar la sesión.'
        }));
      }
      panelInfo.appendChild(btns);

      var panels = [panelInfo, panelNav];
      if (immediate) {
        panels.push(el('div', { class: 'panel' }, [
          el('h3', { text: 'Atajos de teclado' }),
          el('p', { class: 'small muted mb-0', html: '<kbd>A</kbd>–<kbd>D</kbd> elegir · <kbd>Enter</kbd> comprobar · <kbd>→</kbd> siguiente · <kbd>M</kbd> marcar' })
        ]));
      }
      return el('div', { class: 'runner__aside' }, panels);
    }

    function navGrid(onNavigate) {
      var grid = el('div', { class: 'qnav' });
      var actual = bloqueDe[state.index];

      bloques.forEach(function (b, bi) {
        var indices = b.tipo === 'bloque' ? b.items : [b.i];
        var resp = indices.map(function (i) { return state.answers[questions[i].id]; });
        var elegidas = resp.filter(Boolean).length;
        var comprobadas = resp.filter(function (a) { return a && a.locked; }).length;
        var aciertos = resp.filter(function (a) { return a && a.locked && a.correct; }).length;
        var marcada = indices.some(function (i) { return state.flagged[questions[i].id]; });
        var esGrupo = b.tipo === 'bloque' && indices.length > 1;

        var cls = 'qnav__item';
        if (bi === actual) cls += ' qnav__item--current';
        if (comprobadas && comprobadas === indices.length) {
          cls += aciertos === indices.length ? ' qnav__item--ok' : ' qnav__item--bad';
        } else if (elegidas) {
          cls += immediate ? ' qnav__item--chosen' : ' qnav__item--seen';
        }
        if (marcada) cls += ' qnav__item--flag';
        if (esGrupo) cls += ' qnav__item--group';

        var etiqueta = esGrupo
          ? questions[indices[0]].number + '-' + questions[indices[indices.length - 1]].number
          : String(questions[indices[0]].number);

        var btn = el('button', {
          class: cls, type: 'button', text: etiqueta,
          title: esGrupo ? 'Texto con ' + indices.length + ' preguntas' : 'Ir a la pregunta ' + etiqueta
        });
        btn.addEventListener('click', function () {
          if (onNavigate) onNavigate();
          irABloque(bi);
        });
        grid.appendChild(btn);
      });
      return grid;
    }

    function feedbackBlock(q, a) {
      var fb = window.SPScoring.buildFeedback(q, a.chosenKey);
      var wrap = el('div', { class: 'feedback ' + (fb.correct ? 'feedback--ok' : 'feedback--bad') });

      var headSub = fb.correct
        ? 'Elegiste la opción (' + fb.chosenKey + ').'
        : 'Elegiste la opción (' + fb.chosenKey + '), pero la correcta es (' + (fb.correctKey || '—') + ').';

      wrap.appendChild(el('div', { class: 'feedback__head' }, [
        el('div', { class: 'feedback__head-top' }, [
          window.SPUI.icon(fb.correct ? 'check' : 'x', 'ui-icon--sm'),
          el('span', { text: fb.correct ? '¡Correcto!' : 'Incorrecto' }),
          !fb.correct && fb.correctKey ? el('span', { class: 'badge badge--ok', text: 'Clave: ' + fb.correctKey }) : null
        ]),
        el('div', { class: 'feedback__head-sub', text: headSub })
      ]));

      var body = el('div', { class: 'feedback__body' });

      if (fb.conceptTip) {
        body.appendChild(window.SPUI.conceptTipBox(fb.conceptTip));
      }

      if (!fb.correct) {
        if (fb.reason) {
          body.appendChild(el('div', { class: 'feedback__block' }, [
            el('h4', { text: 'Por qué tu respuesta (' + fb.chosenKey + ') no es la correcta' }),
            el('p', { class: 'mb-0', html: esc(fb.reason) })
          ]));
        }

        if (fb.correctKey) {
          var cb = el('div', { class: 'feedback__block' }, [
            el('h4', { text: 'La respuesta correcta es ' + fb.correctKey })
          ]);
          if (fb.correctText) cb.appendChild(el('p', { html: '<strong>' + esc(fb.correctText) + '</strong>' }));
          var correctOpt = q.options.filter(function (o) { return o.key === fb.correctKey; })[0];
          var explainText = (correctOpt && correctOpt.feedback) || fb.general;
          if (explainText) cb.appendChild(el('p', { class: 'mb-0', html: esc(explainText) }));
          body.appendChild(cb);
        }

        if (fb.general && (q.options.filter(function (o) { return o.key === fb.correctKey; })[0] || {}).feedback) {
          body.appendChild(el('div', { class: 'feedback__block' }, [
            el('h4', { text: 'Fundamento general' }),
            el('p', { class: 'mb-0', html: esc(fb.general) })
          ]));
        }

        var det = el('details', { class: 'feedback__block' });
        det.appendChild(el('summary', { class: 'small', text: 'Ver el análisis de todas las opciones' }));
        var inner = el('div', { style: 'margin-top:10px' });
        fb.byOption.forEach(function (o) {
          var cls = 'fb-option' + (o.key === fb.correctKey ? ' fb-option--correct' : o.key === fb.chosenKey ? ' fb-option--wrong' : '');
          var text = o.feedback || (o.key === fb.correctKey
            ? 'Es la opción que responde exactamente lo que pide el enunciado.'
            : 'No responde lo que pide el enunciado o se apoya en información que el texto no sostiene.');
          inner.appendChild(el('div', { class: cls }, [
            el('span', { class: 'fb-option__key', text: o.key }),
            el('span', { class: 'fb-option__text', text: text })
          ]));
        });
        det.appendChild(inner);
        body.appendChild(det);
      } else {
        var ok = el('div', { class: 'feedback__block' }, [
          el('h4', { text: 'Por qué es correcta' })
        ]);
        var correctOpt2 = q.options.filter(function (o) { return o.key === fb.correctKey; })[0];
        var explain = (correctOpt2 && correctOpt2.feedback) || fb.general;
        ok.appendChild(el('p', {
          class: 'mb-0',
          html: explain ? esc(explain) : 'Tu elección coincide con la clave oficial.'
        }));
        body.appendChild(ok);

        if (fb.hasPerOption) {
          var det2 = el('details', { class: 'feedback__block' });
          det2.appendChild(el('summary', { class: 'small', text: 'Ver por qué las otras opciones no aplican' }));
          var inner2 = el('div', { style: 'margin-top:10px' });
          fb.byOption.filter(function (o) { return o.key !== fb.correctKey; }).forEach(function (o) {
            inner2.appendChild(el('div', { class: 'fb-option' }, [
              el('span', { class: 'fb-option__key', text: o.key }),
              el('span', { class: 'fb-option__text', text: o.feedback || 'No responde lo que pide el enunciado.' })
            ]));
          });
          det2.appendChild(inner2);
          body.appendChild(det2);
        }
      }

      if (fb.editorNote) {
        body.appendChild(el('p', { class: 'small muted', style: 'margin-top:10px', text: fb.editorNote }));
      }

      body.appendChild(el('div', { class: 'feedback__block' }, [
        el('p', { class: 'small muted mb-0', text: 'Competencia evaluada: ' + q.competency }),
        q.competencyNote ? el('p', { class: 'small muted mb-0', text: q.competencyNote }) : null
      ]));

      wrap.appendChild(body);
      return wrap;
    }

    function choose(key) {
      var q = current();
      var previa = state.answers[q.id];
      if (previa && previa.locked && immediate) return;
      if (window.SPAudio) window.SPAudio.play('click');
      record(q, key, false);
      guardarProgreso();
      render();
    }

    function comprobar() {
      var q = current();
      var a = state.answers[q.id];
      if (!a || !a.chosenKey || a.locked) return;
      a.locked = true;
      if (window.SPAudio) window.SPAudio.play(a.correct ? 'correct' : 'incorrect');
      window.SPStore.recordAnswer(q.id, a.correct);
      guardarProgreso();
      render();
      var fb = root && root.querySelector('.feedback');
      if (fb) fb.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }

    function avanzar(siguiente) {
      var q = current();
      var a = state.answers[q.id];
      if (immediate && a && a.chosenKey && !a.locked) {
        a.locked = true;
        window.SPStore.recordAnswer(q.id, a.correct);
        guardarProgreso();
      }
      siguiente();
    }

    function go(delta) { jumpTo(state.index + delta); }

    function jumpTo(i) {
      if (i < 0 || i >= questions.length) return;
      state.index = i;
      state.questionStart = Date.now();
      guardarProgreso();
      render();
      var head = root && root.querySelector('.qcard');
      if (head) head.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }

    function buildAnswers() {
      return questions.map(function (q) {
        var a = state.answers[q.id];
        return {
          qid: q.id,
          number: q.number,
          moduleId: q.moduleId,
          moduleName: q.moduleName,
          competency: q.competency,
          chosenKey: a ? a.chosenKey : null,
          correctKey: q.correct,
          correct: !!(a && a.correct),
          recorded: !!(immediate && a && a.locked),
          seconds: a ? a.seconds : 0,
          flagged: !!state.flagged[q.id],
          seen: true
        };
      });
    }

    function finish(auto) {
      if (state.finished) return;
      state.finished = true;
      stopTimer();
      if (window.SPStore.clearResume) window.SPStore.clearResume();
      var answers = buildAnswers();
      var summary = window.SPScoring.summarize(answers, Object.assign({
        mode: cfg.mode,
        autoSubmitted: !!auto,
        timeLimit: cfg.timeLimit || null,
        elapsed: Math.round((Date.now() - state.startedAt) / 1000)
      }, cfg.meta || {}));
      window.SPStore.markSeen(questions.map(function (q) { return q.id; }));
      window.SPStore.addSession({
        mode: cfg.mode,
        moduleIds: (cfg.meta && cfg.meta.moduleIds) || [],
        score: summary.score,
        correct: summary.correct,
        total: summary.total,
        elapsed: summary.meta.elapsed,
        answers: answers.map(function (a) {
          return { qid: a.qid, correct: a.correct, recorded: !!a.recorded, moduleId: a.moduleId, competency: a.competency, chosenKey: a.chosenKey };
        })
      });
      if (cfg.onFinish) cfg.onFinish(summary, answers, questions);
      else window.SPApp.resultsView(summary, answers);
    }

    function startTimer() {
      if (state.remaining == null) return;
      var last = Date.now();
      timerId = setInterval(function () {
        var now = Date.now();
        state.remaining -= Math.round((now - last) / 1000);
        last = now;
        var clock = root && root.querySelector('#clock');
        var clockMob = root && root.querySelector('#clockMobile');
        var formatted = window.SPScoring.formatClock(state.remaining);
        if (clock) {
          clock.textContent = formatted;
          if (state.remaining <= 60) clock.classList.add('timer--low');
        }
        if (clockMob) {
          clockMob.textContent = formatted;
          if (state.remaining <= 60) clockMob.classList.add('timer--low');
        }
        if (state.remaining <= 0) {
          stopTimer();
          window.SPUI.toast('Se agotó el tiempo. Se enviaron tus respuestas.');
          finish(true);
        }
      }, 1000);
    }

    function stopTimer() {
      if (timerId) { clearInterval(timerId); timerId = null; }
    }

    function onKey(ev) {
      if (state.finished) return;
      var tag = (ev.target && ev.target.tagName) || '';
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (ev.metaKey || ev.ctrlKey || ev.altKey) return;

      var k = ev.key.toUpperCase();
      var q = current();
      var bi = bloqueDe[state.index];
      var b = bloques[bi];
      var enBloque = !!(b && b.tipo === 'bloque' && b.items.length > 1);
      var opts = optionsFor(q);
      if (k === 'ARROWRIGHT') {
        if (enBloque) irABloque(bi + 1); else go(1);
        ev.preventDefault();
        return;
      }
      if (k === 'ARROWLEFT') {
        if (enBloque) irABloque(bi - 1); else go(-1);
        ev.preventDefault();
        return;
      }
      if (k === 'M' || k === 'F') {
        if (state.flagged[q.id]) delete state.flagged[q.id]; else state.flagged[q.id] = true;
        render();
        ev.preventDefault();
        return;
      }
      if (k === 'ENTER') {
        var a = state.answers[q.id];
        if (immediate && a && a.chosenKey && !a.locked) {
          comprobar();
          ev.preventDefault();
          return;
        }
        if (state.index >= questions.length - 1) {
          avanzar(function () { confirmarSalida(function () { finish(false); }); });
          ev.preventDefault();
        }
        return;
      }
      var numMap = { '1': 'A', '2': 'B', '3': 'C', '4': 'D' };
      var letter = numMap[k] || k;
      if (/^[A-H]$/.test(letter)) {
        var exists = opts.some(function (o) { return o.key === letter; });
        if (exists && !(state.answers[q.id] && state.answers[q.id].locked)) {
          choose(letter);
          ev.preventDefault();
        }
      }
    }

    function mount(container) {
      root = container;
      render();
      startTimer();
      guardarProgreso();
      document.addEventListener('keydown', onKey);
      window.addEventListener('visibilitychange', guardarProgreso);
      window.addEventListener('pagehide', guardarProgreso);
      window.addEventListener('beforeunload', guardarProgreso);

      return function destroy() {
        stopTimer();
        document.removeEventListener('keydown', onKey);
        window.removeEventListener('visibilitychange', guardarProgreso);
        window.removeEventListener('pagehide', guardarProgreso);
        window.removeEventListener('beforeunload', guardarProgreso);
      };
    }

    return {
      mount: mount,
      state: state,
      finish: finish,
      buildAnswers: buildAnswers,
      retomada: function () { return retomada; },
      testHook: runnerTestHook
    };
  }

  window.SPRunner = { create: create };
})();
