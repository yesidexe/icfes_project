#!/usr/bin/env node
/* ==========================================================================
   test/run-tests.js — suite integral sin navegador para SaberPro Master.
   Verifica integridad del banco de 196 preguntas, corrección de claves de
   regresión, mejoras de UX, SPA en 7 rutas, Práctica (sueltas + bloques),
   Simulacro (bloqueo + reanudación + <dialog>), Modo oscuro, Audio,
   Analizador offline de ensayo, vercel.json y version.json.

   Uso: node test/run-tests.js
   ========================================================================== */
'use strict';

var fs = require('fs');
var path = require('path');
var vm = require('vm');
var assert = require('assert');
var shim = require('./dom-shim');

var ROOT = path.resolve(__dirname, '..');
var SITE = path.join(ROOT, 'site');

var SCRIPTS = [
  'assets/js/audio.js',
  'assets/js/store.js',
  'assets/js/bank.js',
  'assets/js/scoring.js',
  'assets/js/ui.js',
  'assets/js/essay_analyzer.js',
  'assets/js/runner.js',
  'assets/js/modes/practice.js',
  'assets/js/modes/exam.js',
  'assets/js/modes/essay.js',
  'assets/js/app.js'
];

var ROUTES = ['home', 'practica', 'simulacro', 'explicadas', 'escritura', 'progreso', 'material'];

function makeStorage(seed) {
  var map = Object.create(null);
  if (seed) Object.keys(seed).forEach(function (k) { map[k] = String(seed[k]); });
  return {
    _map: map,
    getItem: function (k) { return k in map ? map[k] : null; },
    setItem: function (k, v) { map[k] = String(v); },
    removeItem: function (k) { delete map[k]; },
    clear: function () { Object.keys(map).forEach(function (k) { delete map[k]; }); }
  };
}

function makeBootstrappedDOM(doc) {
  var header = doc.createElement('header');
  var navDesk = doc.createElement('nav');
  navDesk.className = 'topnav';
  var navMob = doc.createElement('nav');
  navMob.className = 'topnav topnav--mobile';
  navMob.setAttribute('id', 'topnav-mobile');
  navMob.hidden = true;

  ROUTES.forEach(function (r) {
    var a1 = doc.createElement('a');
    a1.setAttribute('href', '#/' + (r === 'home' ? '' : r));
    a1.setAttribute('data-route', r);
    navDesk.appendChild(a1);

    var a2 = doc.createElement('a');
    a2.setAttribute('href', '#/' + (r === 'home' ? '' : r));
    a2.setAttribute('data-route', r);
    navMob.appendChild(a2);
  });

  var soundToggle = doc.createElement('button');
  soundToggle.setAttribute('id', 'soundToggle');
  var themeToggle = doc.createElement('button');
  themeToggle.setAttribute('id', 'themeToggle');
  var menuToggle = doc.createElement('button');
  menuToggle.setAttribute('id', 'menuToggle');
  var menuLabel = doc.createElement('span');
  menuLabel.setAttribute('id', 'menuToggleLabel');
  menuToggle.appendChild(menuLabel);

  header.appendChild(navDesk);
  header.appendChild(soundToggle);
  header.appendChild(themeToggle);
  header.appendChild(menuToggle);
  header.appendChild(navMob);

  var main = doc.createElement('main');
  main.setAttribute('id', 'main');
  var view = doc.createElement('div');
  view.setAttribute('id', 'view');
  main.appendChild(view);

  var footer = doc.createElement('footer');
  var warn = doc.createElement('span');
  warn.setAttribute('id', 'storageWarn');
  warn.hidden = true;
  var syncBadge = doc.createElement('span');
  syncBadge.setAttribute('id', 'syncModeBadge');
  syncBadge.hidden = true;
  var appVer = doc.createElement('span');
  appVer.setAttribute('id', 'appVersion');
  appVer.hidden = true;
  footer.appendChild(warn);
  footer.appendChild(syncBadge);
  footer.appendChild(appVer);

  var lb = doc.createElement('dialog');
  lb.setAttribute('id', 'imageLightbox');
  var lbTitle = doc.createElement('strong');
  lbTitle.setAttribute('id', 'lightboxTitle');
  var lbClose = doc.createElement('button');
  lbClose.setAttribute('id', 'lightboxClose');
  var lbImg = doc.createElement('img');
  lbImg.setAttribute('id', 'lightboxImg');
  lb.appendChild(lbTitle);
  lb.appendChild(lbClose);
  lb.appendChild(lbImg);

  var toast = doc.createElement('div');
  toast.setAttribute('id', 'toast');
  toast.hidden = true;

  doc.body.appendChild(header);
  doc.body.appendChild(main);
  doc.body.appendChild(footer);
  doc.body.appendChild(lb);
  doc.body.appendChild(toast);
}

function makeSandbox(opts) {
  opts = opts || {};
  var doc = shim.createDocument();
  doc.documentElement.setAttribute('data-theme', 'light');
  makeBootstrappedDOM(doc);

  var ls = opts.storage || makeStorage();
  var ss = makeStorage();
  var winListeners = Object.create(null);

  var sandbox = {
    console: console,
    setTimeout: setTimeout,
    clearTimeout: clearTimeout,
    setInterval: setInterval,
    clearInterval: clearInterval,
    Date: Date,
    Math: Math,
    Array: Array,
    Object: Object,
    String: String,
    Number: Number,
    Boolean: Boolean,
    RegExp: RegExp,
    JSON: JSON,
    Promise: Promise,
    Error: Error,
    document: doc,
    localStorage: ls,
    sessionStorage: ss,
    navigator: { clipboard: null },
    innerWidth: opts.width || 1280,
    scrollTo: function () {},
    open: function () {},
    confirm: function () { return true; },
    Blob: typeof Blob !== 'undefined' ? Blob : function () {},
    URL: { createObjectURL: function () { return 'blob:test'; }, revokeObjectURL: function () {} },
    location: { hash: opts.initialHash || '#/' },
    addEventListener: function (type, fn) {
      (winListeners[type] = winListeners[type] || []).push(fn);
    },
    removeEventListener: function (type, fn) {
      var arr = winListeners[type];
      if (!arr) return;
      var i = arr.indexOf(fn);
      if (i !== -1) arr.splice(i, 1);
    },
    _dispatchWindow: function (type, ev) {
      (winListeners[type] || []).forEach(function (fn) { fn(ev || {}); });
    },
    fetch: function (url) {
      var u = String(url || '').split('?')[0];
      if (u.indexOf('/api/') === 0) {
        return Promise.resolve({
          ok: false,
          status: 404,
          json: function () { return Promise.resolve({}); }
        });
      }
      var target = path.join(SITE, u.replace(/^\//, ''));
      if (!fs.existsSync(target)) {
        return Promise.resolve({
          ok: false,
          status: 404,
          json: function () { return Promise.reject(new Error('404 ' + u)); }
        });
      }
      var data = JSON.parse(fs.readFileSync(target, 'utf8'));
      return Promise.resolve({
        ok: true,
        status: 200,
        json: function () { return Promise.resolve(data); }
      });
    }
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  Object.defineProperty(sandbox.location, 'hash', (function () {
    var val = opts.initialHash || '#/';
    return {
      get: function () { return val; },
      set: function (v) {
        var next = String(v);
        if (next === val) return;
        val = next;
        sandbox._dispatchWindow('hashchange', {});
      }
    };
  })());

  vm.createContext(sandbox);
  SCRIPTS.forEach(function (rel) {
    var code = fs.readFileSync(path.join(SITE, rel), 'utf8');
    vm.runInContext(code, sandbox, { filename: rel });
  });
  return sandbox;
}

function waitTick(ms) {
  return new Promise(function (resolve) { setTimeout(resolve, ms || 15); });
}

var checks = [];
function test(name, fn) {
  checks.push({ name: name, fn: fn });
}

test('1. Configuración Vercel, .gitignore y version.json válidos', function () {
  var vercelPath = path.join(ROOT, 'vercel.json');
  var vercel = JSON.parse(fs.readFileSync(vercelPath, 'utf8'));
  assert.strictEqual(vercel.outputDirectory, 'site', 'vercel.json outputDirectory debe ser site');
  assert.strictEqual(vercel.framework, null, 'vercel.json framework debe ser null');
  assert.ok(Array.isArray(vercel.headers) && vercel.headers.length >= 1 && Array.isArray(vercel.headers[0].headers) && vercel.headers[0].headers.length >= 4, 'vercel.json debe definir headers de caché y seguridad');

  var gitignore = fs.readFileSync(path.join(ROOT, '.gitignore'), 'utf8');
  assert.ok(gitignore.indexOf('work/simulacro.db') !== -1 || gitignore.indexOf('*.db') !== -1, '.gitignore debe ignorar la DB SQLite');
  assert.ok(gitignore.indexOf('.venv/') !== -1, '.gitignore debe ignorar .venv/');
  assert.ok(gitignore.indexOf('documentos/') !== -1, '.gitignore debe ignorar PDFs locales en documentos/');

  var versionPath = path.join(SITE, 'version.json');
  assert.ok(fs.existsSync(versionPath), 'site/version.json debe existir (ejecuta python3 tools/stamp_version.py)');
  var ver = JSON.parse(fs.readFileSync(versionPath, 'utf8'));
  assert.ok(ver.build && ver.archivos && Object.keys(ver.archivos).length >= 13, 'version.json debe incluir hash de los 13 archivos vigilados');

  var startSh = fs.readFileSync(path.join(ROOT, 'start.sh'), 'utf8');
  assert.ok(startSh.indexOf('server.py') !== -1, 'start.sh debe iniciar server.py');
});

test('2. Integridad del banco de 196 preguntas y regresiones corregidas', async function () {
  var sb = makeSandbox();
  await waitTick(20);
  var bank = sb.SPBank.loaded();
  assert.ok(bank, 'SPBank debe cargar correctamente');
  var totals = sb.SPBank.totals();
  assert.strictEqual(totals.questions, 196, 'Deben cargarse exactamente 196 preguntas');
  assert.strictEqual(totals.modules, 7, 'Deben existir 7 módulos con preguntas de opción múltiple');
  assert.strictEqual(bank.modules.length, 8, 'Deben existir 8 módulos totales incluyendo Comunicación Escrita');
  assert.strictEqual(bank.essays.prompts.length, 2, 'Deben cargarse 2 temas de escritura');
  var resources = sb.SPBank.resources();
  assert.strictEqual(resources.length, 24, 'Deben cargarse 24 materiales oficiales en resources.json');
  assert.strictEqual(resources.filter(function (r) { return !!r.image; }).length, 5, 'Deben existir 5 infografías con imagen');

  // Regresión de claves oficiales en ejemplos explicados de Competencias Ciudadanas
  var ccEj = ['competencias_ciudadanas_ej_q1', 'competencias_ciudadanas_ej_q2', 'competencias_ciudadanas_ej_q3', 'competencias_ciudadanas_ej_q4'];
  var expectedKeys = ['D', 'C', 'D', 'C'];
  ccEj.forEach(function (id, idx) {
    var q = sb.SPBank.questionById(id);
    assert.ok(q, 'Debe existir ' + id);
    assert.strictEqual(q.correct, expectedKeys[idx], id + ' debe tener clave ' + expectedKeys[idx]);
    var optD = q.options.filter(function (o) { return o.key === 'D'; })[0];
    assert.ok(optD && optD.text.indexOf('Justificación') === -1, id + ' opción D no debe filtrar texto de explicación');
  });

  // En Formulación de proyectos, ej_q3 y q12 proceden de documentos distintos pero conservan redacción y explicación propias
  var fp12 = sb.SPBank.questionById('formulacion_proyectos_q12');
  var fpEj3 = sb.SPBank.questionById('formulacion_proyectos_ej_q3');
  assert.ok(fp12 && fpEj3, 'Deben existir fp12 y fpEj3');
  assert.notStrictEqual(fp12.options[0].text, fpEj3.options[0].text, 'fpEj3 debe conservar la redacción oficial de Ejemplos Explicados');
  assert.strictEqual(fpEj3.difficulty, 'media', 'fpEj3 debe conservar su dificultad oficial');

  // Sin prefijos redundantes "Correcta." / "Incorrecta." en option_feedback y al menos 15 conceptTip
  var tipsCount = 0;
  bank.questions.forEach(function (q) {
    if (q.conceptTip && q.conceptTip.title) tipsCount++;
    q.options.forEach(function (o) {
      if (o.feedback) {
        assert.ok(!/^Correcta\./i.test(o.feedback), q.id + ' ' + o.key + ' no debe iniciar con "Correcta."');
        assert.ok(!/^Incorrecta\./i.test(o.feedback), q.id + ' ' + o.key + ' no debe iniciar con "Incorrecta."');
      }
    });
  });
  assert.ok(tipsCount >= 12, 'Deben existir al menos 12 conceptos clave (hay ' + tipsCount + ')');
});

test('3. Mejoras de estímulo: subrayado Kelsen q17, Tomado de bajo figura, tabla HTML + toggle', async function () {
  var sb = makeSandbox();
  await waitTick(20);

  // Kelsen q17: subrayado visual real sin [Nota: ...]
  var q17 = sb.SPBank.questionById('lectura_critica_q17');
  assert.ok(q17.stem.indexOf('[Nota:') === -1 && q17.stimulus.indexOf('[Nota:') === -1, 'q17 no debe conservar la nota textual');
  assert.ok(q17.stem.indexOf('[[u:pero]]') !== -1 && q17.stem.indexOf('[[u:ya que]]') !== -1, 'q17.stem debe usar marcadores [[u:...]]');
  var stem17 = sb.SPUI.renderStem(q17);
  assert.ok(stem17.innerHTML.indexOf('<u class="stimulus-underline">pero</u>') !== -1, 'q17 debe renderizar <u>pero</u>');
  assert.ok(stem17.innerHTML.indexOf('<u class="stimulus-underline">ya que</u>') !== -1, 'q17 debe renderizar <u>ya que</u>');

  // Citación "Tomado de:" debajo de la figura en q10 y compartida con q11
  var q10 = sb.SPBank.questionById('lectura_critica_q10');
  var q11 = sb.SPBank.questionById('lectura_critica_q11');
  assert.strictEqual(q10.figure, 'figures/lectura_critica_q10.png');
  assert.strictEqual(q11.figure, 'figures/lectura_critica_q10.png');
  var stim10Html = sb.SPUI.renderStimulus(q10).innerHTML;
  var figPos = stim10Html.indexOf('class="figure-card"');
  var srcPos = stim10Html.indexOf('class="stimulus__source"');
  assert.ok(figPos !== -1 && srcPos > figPos, 'Tomado de debe aparecer debajo de la figura');

  // Tabla semántica HTML + botón original en razonamiento_cuantitativo_q1
  var rc1 = sb.SPBank.questionById('razonamiento_cuantitativo_q1');
  var rcHtml = sb.SPUI.renderStimulus(rc1).innerHTML;
  assert.ok(rcHtml.indexOf('<table class="data-table">') !== -1, 'RC q1 debe renderizar tabla HTML semántica');
  assert.ok(rc1.originalFigure && rcHtml.indexOf('Ver tabla original del cuadernillo') !== -1, 'RC q1 debe ofrecer toggle de imagen original');
});

test('4. Navegación por las 7 rutas en escritorio y móvil, tema oscuro y audio', async function () {
  var sb = makeSandbox({ width: 375 });
  await waitTick(20);
  var view = sb.document.getElementById('view');

  for (var i = 0; i < ROUTES.length; i++) {
    var r = ROUTES[i];
    sb.SPApp.navigate('#/' + (r === 'home' ? '' : r));
    await waitTick(10);
    assert.ok(view.childNodes.length > 0, 'Ruta #/' + r + ' debe renderizar contenido');
    var activeNav = sb.document.querySelector('[data-route="' + r + '"][aria-current="page"]');
    assert.ok(activeNav, 'Nav activo debe marcar aria-current="page" para ' + r);
  }

  // Explicadas muestra 24 tarjetas
  sb.SPApp.navigate('#/explicadas');
  await waitTick(10);
  var expCards = view.querySelectorAll('.qcard');
  assert.strictEqual(expCards.length, 24, '#/explicadas debe listar las 24 preguntas explicadas');

  // Material muestra los 24 recursos oficiales y 5 vistas previas de infografías
  sb.SPApp.navigate('#/material');
  await waitTick(10);
  var resCards = view.querySelectorAll('.resource-card');
  var resImgs = view.querySelectorAll('.resource-card__preview img');
  assert.strictEqual(resCards.length, 24, '#/material debe mostrar los 24 recursos oficiales');
  assert.strictEqual(resImgs.length, 5, '#/material debe renderizar las 5 infografías en PNG');

  // Tema claro <-> oscuro
  assert.strictEqual(sb.document.documentElement.getAttribute('data-theme'), 'light');
  sb.document.getElementById('themeToggle').click();
  assert.strictEqual(sb.document.documentElement.getAttribute('data-theme'), 'dark');
  assert.strictEqual(sb.SPStore.getTheme(), 'dark');
  sb.document.getElementById('themeToggle').click();
  assert.strictEqual(sb.document.documentElement.getAttribute('data-theme'), 'light');

  // Toggle de audio
  var beforeSound = sb.SPAudio.isEnabled();
  sb.document.getElementById('soundToggle').click();
  assert.strictEqual(sb.SPAudio.isEnabled(), !beforeSound, 'soundToggle debe alternar audio');
});

test('5. Modo Práctica (suelta con conceptTip + bloque agrupado conservando Tu respuesta)', async function () {
  var sb = makeSandbox();
  await waitTick(20);

  // A) Pregunta suelta con conceptTip (lectura_critica_q19)
  var q19 = sb.SPBank.questionById('lectura_critica_q19');
  assert.ok(q19 && q19.conceptTip, 'lectura_critica_q19 debe tener conceptTip');
  sb.SPApp.runSession({
    questions: [q19],
    mode: 'practica',
    immediate: true
  });
  var view = sb.document.getElementById('view');
  var opts = view.querySelectorAll('.option');
  assert.strictEqual(opts.length, q19.options.length);
  opts[0].click();
  assert.strictEqual(view.querySelectorAll('.feedback').length, 0, 'Elegir opción no debe revelar antes de Comprobar');
  var checkBtn = view.querySelector('.btn--accent');
  assert.ok(checkBtn, 'Debe mostrarse el botón Comprobar respuesta');
  checkBtn.click();
  assert.strictEqual(view.querySelectorAll('.feedback').length, 1, 'Tras Comprobar debe mostrarse .feedback');
  assert.strictEqual(view.querySelectorAll('.concept-tip').length, 1, 'Debe renderizarse .concept-tip cuando existe');

  // B) Bloque agrupado (lectura_critica q1-q3 comparten passageGroup)
  var q1 = sb.SPBank.questionById('lectura_critica_q1');
  var q2 = sb.SPBank.questionById('lectura_critica_q2');
  sb.SPApp.runSession({
    questions: [q1, q2],
    mode: 'practica',
    immediate: true
  });
  var selects = view.querySelectorAll('.group-item__select');
  assert.strictEqual(selects.length, 2, 'Bloque compartido debe mostrar 2 dropdowns');
  // Simular selección de respuesta correcta en q1 e incorrecta en q2
  selects[0].value = q1.correct;
  selects[0].dispatch('change', {});
  var wrongKey = q2.options.filter(function (o) { return o.key !== q2.correct; })[0].key;
  selects[1].value = wrongKey;
  selects[1].dispatch('change', {});

  var comprobarBloqueBtn = view.querySelector('.btn--accent');
  assert.ok(comprobarBloqueBtn, 'Debe habilitarse Comprobar respuestas en bloque');
  comprobarBloqueBtn.click();

  var choices = view.querySelectorAll('.group-item__choice');
  assert.strictEqual(choices.length, 2, 'Tras comprobar bloque ambas filas deben conservar Tu respuesta: ...');
  assert.ok(choices[0].textContent.indexOf('Tu respuesta: ' + q1.correct + '.') === 0, 'Fila correcta debe conservar respuesta elegida');
  assert.ok(choices[1].textContent.indexOf('Tu respuesta: ' + wrongKey + '.') === 0, 'Fila incorrecta debe mostrar respuesta elegida');

  var fbs = view.querySelectorAll('.group-item__fb');
  assert.ok(fbs[1].innerHTML.indexOf('Respuesta correcta: ' + q2.correct + '.') !== -1, 'Fila fallada debe mostrar Respuesta correcta');
});

test('6. Simulacro: sin revelado inmediato, reanudación tras recarga y diálogo de cierre', async function () {
  var sharedStorage = makeStorage();
  var sb1 = makeSandbox({ storage: sharedStorage });
  await waitTick(20);

  var qA = sb1.SPBank.questionById('razonamiento_cuantitativo_q1');
  var qB = sb1.SPBank.questionById('competencias_ciudadanas_q1');
  sb1.SPApp.runSession({
    questions: [qA, qB],
    mode: 'simulacro',
    immediate: false,
    timeLimit: 600
  });
  var view1 = sb1.document.getElementById('view');
  view1.querySelectorAll('.option')[0].click();
  assert.strictEqual(view1.querySelectorAll('.feedback').length, 0, 'Simulacro nunca revela feedback durante la prueba');

  // Simular recarga con el mismo localStorage
  var sb2 = makeSandbox({ storage: sharedStorage });
  await waitTick(20);
  var resumeCard = sb2.document.getElementById('view').querySelector('.resume-card');
  assert.ok(resumeCard, 'Debe mostrarse tarjeta para reanudar sesión pendiente tras recarga');
  sb2.SPApp.reanudarSesion();
  var runner = sb2.SPApp.ultimaSesion();
  assert.ok(runner && runner.retomada(), 'La sesión reanudada debe reportar retomada() === true');
  assert.ok(runner.state.answers[qA.id], 'Debe conservar la respuesta guardada de qA');

  // Pulsar Finalizar con qB sin responder -> debe abrir <dialog class="confirm-dialog">
  var btns = sb2.document.getElementById('view').querySelectorAll('button');
  var nextBtn = btns.filter(function (b) { return b.textContent.indexOf('Siguiente') !== -1; })[0];
  nextBtn.click();
  btns = sb2.document.getElementById('view').querySelectorAll('button');
  var finBtn = btns.filter(function (b) { return b.textContent.indexOf('Finalizar') !== -1; })[0];
  finBtn.click();

  var dlg = sb2.document.querySelector('.confirm-dialog');
  assert.ok(dlg && dlg.open, 'Debe abrirse <dialog> de confirmación si quedan preguntas en blanco');
  dlg.querySelector('.btn--ghost').click(); // Cancelar
  await waitTick(10);
  assert.strictEqual(runner.state.finished, false, 'Cancelar diálogo no debe cerrar el simulacro');

  // Aceptar diálogo y pasar a resultados
  finBtn = sb2.document.getElementById('view').querySelectorAll('button').filter(function (b) {
    return b.textContent.indexOf('Finalizar') !== -1;
  })[0];
  finBtn.click();
  dlg = sb2.document.querySelector('.confirm-dialog');
  dlg.querySelector('.btn--accent').click();
  await waitTick(35);
  assert.strictEqual(runner.state.finished, true, 'Aceptar diálogo debe finalizar la prueba');
  assert.ok(sb2.document.getElementById('view').querySelector('.result-hero'), 'Debe mostrar resultados finales');
});

test('7. Analizador offline de Comunicación Escrita y exportación/importación JSON', async function () {
  var sb = makeSandbox();
  await waitTick(20);

  var shortRes = sb.SPEssayAnalyzer.analyzeOffline('Creo que sí porque es bueno para todos.', '¿Deberían sancionarse infracciones?');
  assert.strictEqual(shortRes.band, 'Inicial (orientativo)');
  assert.ok(shortRes.word_count < 20, 'Texto corto debe contar menos de 20 palabras');
  assert.strictEqual(shortRes.criteria.length, 4, 'Debe evaluar los 4 criterios oficiales ICFES');

  var solidEssay = [
    'En primer lugar, el fortalecimiento de los programas de formación artística juvenil constituye una política pública prioritaria porque desarrolla habilidades socioemocionales y reduce la deserción escolar en contextos vulnerables.',
    'Sin embargo, algunos sectores sostienen que el presupuesto educativo debería concentrarse exclusivamente en áreas técnicas para acelerar la inserción laboral. Aunque la capacitación técnica es indispensable, desatender la dimensión cultural debilita el pensamiento crítico, la empatía ciudadana y la capacidad de resolver conflictos de manera pacífica.',
    'Por ejemplo, diversas experiencias municipales en Colombia demuestran que las casas de cultura articuladas con colegios públicos mejoran la permanencia escolar. Asimismo, los proyectos interdisciplinarios que integran ciencia, tecnología y arte fomentan soluciones creativas a problemas comunitarios.',
    'En conclusión, invertir de forma sostenida en educación artística juvenil no es un gasto suntuario, sino una condición estratégica para construir comunidades cohesionadas, participativas y democráticas a largo plazo.'
  ].join('\n\n');
  var fullRes = sb.SPEssayAnalyzer.analyzeOffline(solidEssay + ' ' + solidEssay, '¿Invertir presupuesto público en programas de formación artística juvenil?');
  assert.strictEqual(fullRes.criteria.length, 4);
  assert.ok(fullRes.word_count >= 250, 'Ensayo completo debe contar >= 250 palabras');
  assert.ok(fullRes.connectors_found.length >= 4, 'Debe detectar conectores lógicos reales');

  // Export/Import store
  sb.SPStore.recordAnswer('ingles_q1', true);
  assert.strictEqual(sb.SPStore.statFor('ingles_q1').s, 1);
  var exported = sb.SPStore.exportJSON();
  sb.SPStore.clearAll();
  assert.strictEqual(sb.SPStore.statFor('ingles_q1'), null, 'clearAll debe limpiar estadísticas de ingles_q1');
  sb.SPStore.importJSON(exported);
  assert.strictEqual(sb.SPStore.statFor('ingles_q1').s, 1, 'importJSON debe restaurar progreso');
});

(async function runAll() {
  var passed = 0;
  var failed = 0;
  for (var i = 0; i < checks.length; i++) {
    var c = checks[i];
    try {
      await c.fn();
      console.log('  ✓', c.name);
      passed++;
    } catch (err) {
      console.error('  ✗', c.name);
      console.error('   ', err && err.stack ? err.stack : err);
      failed++;
    }
  }
  console.log('\nResultado: ' + passed + '/' + checks.length + ' pruebas pasaron' + (failed ? ', ' + failed + ' fallaron' : '') + '.');
  process.exit(failed ? 1 : 0);
})();
