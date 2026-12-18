/* ==========================================================================
   bank.js — catálogo de módulos, carga del banco de preguntas y algoritmos
   de barajado/selección respetando bloques de texto compartido.
   Se expone como window.SPBank.
   ========================================================================== */
(function () {
  'use strict';

  var DATA_DIR = 'data/';

  var MODULES = [
    {
      id: 'lectura_critica',
      name: 'Lectura crítica',
      group: 'generica',
      icon: '📖',
      color: '#1c5d49',
      files: ['lectura_critica.json', 'lectura_critica_ejemplos.json'],
      desc: 'Comprender, interpretar y evaluar textos continuos y discontinuos: ideas locales, sentido global y postura crítica.'
    },
    {
      id: 'razonamiento_cuantitativo',
      name: 'Razonamiento cuantitativo',
      group: 'generica',
      icon: '📊',
      color: '#b45309',
      files: ['razonamiento_cuantitativo.json', 'razonamiento_cuantitativo_ejemplos.json'],
      desc: 'Interpretar datos, formular estrategias matemáticas y argumentar con evidencia numérica y gráfica.'
    },
    {
      id: 'competencias_ciudadanas',
      name: 'Competencias ciudadanas',
      group: 'generica',
      icon: '⚖️',
      color: '#9f3a24',
      files: ['competencias_ciudadanas.json', 'competencias_ciudadanas_ejemplos.json'],
      desc: 'Analizar situaciones sociales, reconocer perspectivas en conflicto, valorar argumentos y aplicar la Constitución.'
    },
    {
      id: 'comunicacion_escrita',
      name: 'Comunicación escrita',
      group: 'generica',
      icon: '✍️',
      color: '#7c4a2d',
      files: ['comunicacion_escrita.json'],
      desc: 'Producción de texto argumentativo con tiempos oficiales, rúbrica ICFES y análisis estructural automático.',
      special: 'escritura'
    },
    {
      id: 'ingles',
      name: 'Inglés',
      group: 'generica',
      icon: '🌎',
      color: '#3f6b57',
      files: ['ingles.json', 'ingles_ejemplos.json'],
      desc: 'Relacionar vocabulario, completar conversaciones, textos tipo Cloze y comprensión de lectura.'
    },
    {
      id: 'pensamiento_cientifico',
      name: 'Pensamiento científico',
      group: 'especifica',
      icon: '🔬',
      color: '#2f6f68',
      files: ['pensamiento_cientifico_2026.json', 'pensamiento_cientifico_ejemplos.json'],
      desc: 'Interpretar datos empíricos, modelar fenómenos, diseñar experimentos y evaluar metodologías.'
    },
    {
      id: 'diseno_software',
      name: 'Diseño de software',
      group: 'especifica',
      icon: '💻',
      color: '#a14d3a',
      files: ['diseno_software.json', 'diseno_software_ejemplos.json'],
      desc: 'Ciclo de vida, requisitos, patrones de diseño, modelado UML, pruebas y aseguramiento de calidad.'
    },
    {
      id: 'formulacion_proyectos',
      name: 'Formulación de proyectos de ingeniería',
      group: 'especifica',
      icon: '📐',
      color: '#8b6220',
      files: ['formulacion_proyectos.json', 'formulacion_proyectos_ejemplos.json'],
      desc: 'Identificar problemas, evaluar alternativas técnicas y financieras, gestionar riesgos y rutas críticas.'
    }
  ];

  var REFERENCE_FILES = ['niveles.json', 'documentos.json'];

  var reference = null;
  var documentos = null;
  var resources = null;
  var docOrigin = 'https://www.icfes.gov.co';

  var cache = null;
  var loading = null;

  function fetchJSON(file) {
    return fetch(DATA_DIR + file, { cache: 'no-cache' }).then(function (res) {
      if (!res.ok) throw new Error('No se pudo cargar ' + file + ' (HTTP ' + res.status + ')');
      return res.json();
    });
  }

  function moduleById(id) {
    for (var i = 0; i < MODULES.length; i++) if (MODULES[i].id === id) return MODULES[i];
    return null;
  }

  function groupLabel(group) {
    return group === 'especifica' ? 'Específica' : 'Genérica';
  }

  var INSTRUCTION_RE = /^\s*(?:RESPONDA|RESPONDE|CONTESTE|LEA)\b[^\n]*?(?:INFORMACI[ÓO]N|TEXTO|EJEMPLO|SIGUIENTE|ANTERIOR)[^\n]*\n+/i;

  function splitInstruction(stimulus) {
    var text = String(stimulus || '').trim();
    var m = INSTRUCTION_RE.exec(text);
    if (!m) return { instruction: '', body: text };
    var instruction = m[0].trim().replace(/\s+/g, ' ');
    var body = text.slice(m[0].length).trim();
    if (body.length < 20) return { instruction: '', body: text };
    return { instruction: instruction, body: body };
  }

  function normalizeQuestion(raw, mod, qIndex, sourceSlug) {
    var id = (sourceSlug ? sourceSlug + '_' : mod.id + '_') + 'q' +
      (raw.number != null ? raw.number : qIndex + 1);
    var options = (raw.options || []).map(function (o) {
      return { key: String(o.key), text: String(o.text == null ? '' : o.text).trim() };
    });
    var feedbackMap = raw.option_feedback && typeof raw.option_feedback === 'object' ? raw.option_feedback : {};
    options.forEach(function (o) {
      var fb = feedbackMap[o.key];
      o.feedback = typeof fb === 'string' && fb.trim() ? fb.trim() : '';
    });

    var split = splitInstruction(raw.stimulus);
    var passageGroup = split.instruction ? mod.id + '|' + split.instruction : '';

    return {
      id: id,
      number: raw.number != null ? raw.number : qIndex + 1,
      moduleId: mod.id,
      moduleName: mod.name,
      moduleIcon: mod.icon,
      group: mod.group,
      year: raw.year || null,
      competency: (raw.competency || 'Sin clasificar').trim(),
      difficulty: raw.difficulty || null,
      instruction: split.instruction,
      passageGroup: passageGroup,
      stimulus: split.body,
      stimulusType: raw.stimulus_type || '',
      stem: (raw.stem || '').trim(),
      options: options,
      correct: raw.correct ? String(raw.correct) : null,
      generalFeedback: (raw.general_feedback || '').trim(),
      conceptTip: raw.concept_tip && raw.concept_tip.title ? raw.concept_tip : null,
      editorNote: (raw.editor_note || '').trim(),
      figure: raw.figure || null,
      originalFigure: raw.original_figure || null,
      tags: Array.isArray(raw.tags) ? raw.tags : [],
      competencyNote: ''
    };
  }

  function normalizeDataset(dataset, mod) {
    var note = (dataset.competency_note || '').trim();
    var kind = dataset.kind || 'cuadernillo';
    var slug = kind === 'ejemplos_explicados' ? mod.id + '_ej' : mod.id;
    var qs = (dataset.questions || []).map(function (raw, i) {
      var q = normalizeQuestion(raw, mod, i, slug);
      q.sourceKind = kind;
      q.year = q.year || dataset.year || null;
      q.competencyNote = note;
      return q;
    }).filter(function (q) { return q.stem && q.options.length >= 2; });

    return {
      module: mod,
      sourcePdf: dataset.source_pdf || '',
      kind: kind,
      year: dataset.year || null,
      competencyNote: note,
      questions: qs
    };
  }

  function load() {
    if (cache) return Promise.resolve(cache);
    if (loading) return loading;

    var jobs = MODULES.map(function (mod) {
      if (mod.special === 'escritura') {
        return fetchJSON(mod.files[0]).then(function (data) {
          return { mod: mod, essays: data, parts: [] };
        }).catch(function () {
          return { mod: mod, essays: { prompts: [], rubric: [] }, parts: [] };
        });
      }

      var parts = (mod.files || []).map(function (file) {
        return fetchJSON(file).then(function (data) {
          var norm = normalizeDataset(data, mod);
          return {
            file: file,
            questions: norm.questions,
            sourcePdf: norm.sourcePdf,
            year: norm.year,
            kind: norm.kind,
            competencyNote: norm.competencyNote,
            error: null
          };
        }).catch(function (err) {
          return { file: file, questions: [], error: err.message };
        });
      });

      return Promise.all(parts).then(function (res) {
        return { mod: mod, parts: res };
      });
    });

    loading = Promise.all(jobs).then(function (results) {
      var byModule = Object.create(null);
      var all = [];
      var essays = null;
      var errors = [];

      results.forEach(function (r) {
        if (r.mod.special === 'escritura') {
          essays = {
            module: r.mod,
            prompts: (r.essays && r.essays.prompts) || [],
            rubric: (r.essays && r.essays.rubric) || [],
            exemplars: (r.essays && r.essays.exemplar_evaluations) || [],
            time: (r.essays && r.essays.time) || null
          };
          return;
        }

        var questions = [];
        var sources = [];
        var years = [];
        var moduleNote = '';
        (r.parts || []).forEach(function (part) {
          if (part.error) {
            errors.push({ module: r.mod, message: part.error, file: part.file });
            return;
          }
          if (part.competencyNote && !moduleNote) moduleNote = part.competencyNote;
          questions = questions.concat(part.questions);
          if (part.sourcePdf) sources.push(part.sourcePdf);
          if (part.year && years.indexOf(part.year) === -1) years.push(part.year);
        });

        if (moduleNote) {
          questions.forEach(function (q) { q.competencyNote = moduleNote; });
        }

        byModule[r.mod.id] = {
          module: r.mod,
          questions: questions,
          sourcePdf: sources[0] || '',
          sourcePdfs: sources,
          years: years.sort(),
          year: years.length ? years[0] : null,
          competencyNote: moduleNote
        };
        all = all.concat(questions);
      });

      cache = { modules: MODULES, byModule: byModule, questions: all, essays: essays, errors: errors, index: indexBy(all) };
      loading = null;
      loadReference();
      loadDocumentos();
      loadResources();
      return cache;
    });

    return loading;
  }

  function loadReference() {
    if (reference) return Promise.resolve(reference);
    return Promise.all(REFERENCE_FILES.map(function (f) {
      return fetchJSON(f).catch(function () { return null; });
    })).then(function (parts) {
      var merged = { modules: [] };
      parts.forEach(function (p) {
        if (p && Array.isArray(p.modules)) merged.modules = merged.modules.concat(p.modules);
        if (p && p.source && !merged.source) merged.source = p.source;
        if (p && p.note && !merged.note) merged.note = p.note;
        if (p && p.documents) merged.documents = p.documents;
        if (p && p.origin) merged.docOrigin = p.origin;
      });
      reference = merged;
      return reference;
    });
  }

  function loadDocumentos() {
    if (documentos) return Promise.resolve(documentos);
    return fetchJSON('documentos.json').then(function (data) {
      documentos = (data && data.documents) || {};
      docOrigin = (data && data.origin) || 'https://www.icfes.gov.co';
      return documentos;
    }).catch(function () {
      documentos = {};
      docOrigin = 'https://www.icfes.gov.co';
      return documentos;
    });
  }

  function loadResources() {
    if (resources) return Promise.resolve(resources);
    return fetchJSON('resources.json').then(function (data) {
      resources = Array.isArray(data) ? data : [];
      return resources;
    }).catch(function () {
      resources = [];
      return resources;
    });
  }

  function nivelesFor(moduleId) {
    if (!reference) return null;
    for (var i = 0; i < reference.modules.length; i++) {
      if (reference.modules[i].module_id === moduleId) return reference.modules[i];
    }
    return null;
  }

  function indexBy(questions) {
    var idx = Object.create(null);
    questions.forEach(function (q) { idx[q.id] = q; });
    return idx;
  }

  function questionById(id) { return cache && cache.index[id] ? cache.index[id] : null; }
  function questionsOf(moduleId) { return (cache && cache.byModule[moduleId]) ? cache.byModule[moduleId].questions : []; }

  function filterQuestions(opts) {
    if (!cache) return [];
    var moduleIds = opts.moduleIds && opts.moduleIds.length ? opts.moduleIds : null;
    var pool = moduleIds
      ? cache.questions.filter(function (q) { return moduleIds.indexOf(q.moduleId) !== -1; })
      : cache.questions.slice();

    if (opts.competencies && opts.competencies.length) {
      pool = pool.filter(function (q) { return opts.competencies.indexOf(q.competency) !== -1; });
    }
    if (opts.difficulties && opts.difficulties.length) {
      pool = pool.filter(function (q) { return opts.difficulties.indexOf(q.difficulty) !== -1; });
    }
    if (opts.onlyExplained) {
      pool = pool.filter(function (q) { return q.sourceKind === 'ejemplos_explicados'; });
    }
    if (opts.onlyUnseen) {
      pool = pool.filter(function (q) { return !window.SPStore.isSeen(q.id); });
    }
    if (opts.onlyFailed) {
      var failed = window.SPStore.failedQuestionIds();
      pool = pool.filter(function (q) { return failed.indexOf(q.id) !== -1; });
    }
    return pool;
  }

  function shuffle(arr) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  function shuffleBlocks(questions) {
    var unidades = [];
    var i = 0;
    while (i < questions.length) {
      var q = questions[i];
      var grupo = q.passageGroup;
      if (grupo) {
        var run = [];
        while (i < questions.length && questions[i].passageGroup === grupo) {
          run.push(questions[i]);
          i++;
        }
        unidades.push(run);
      } else {
        unidades.push([q]);
        i++;
      }
    }
    var mezcladas = shuffle(unidades);
    var out = [];
    mezcladas.forEach(function (u) { out = out.concat(u); });
    return out;
  }

  function pickByBlocks(pool, n) {
    var bloques = Object.create(null);
    var sueltas = [];
    var orden = [];
    pool.forEach(function (q) {
      if (!q.passageGroup) { sueltas.push(q); return; }
      if (!bloques[q.passageGroup]) {
        bloques[q.passageGroup] = [];
        orden.push(q.passageGroup);
      }
      bloques[q.passageGroup].push(q);
    });

    var elegidos = shuffle(orden.map(function (g) { return bloques[g]; }))
      .filter(function (items) { return items.length <= n; });

    var out = [];
    var usados = Object.create(null);
    elegidos.forEach(function (items) {
      if (out.length + items.length > n) return;
      items.forEach(function (q) { usados[q.id] = true; });
      out = out.concat(items);
    });

    var libres = shuffle(sueltas).filter(function (q) { return !usados[q.id]; });
    while (out.length < n && libres.length) out.push(libres.shift());

    return { questions: out, bloquesIncluidos: elegidos.length };
  }

  function competencies(moduleIds) {
    if (!cache) return [];
    var seen = Object.create(null);
    var out = [];
    cache.questions.forEach(function (q) {
      if (moduleIds && moduleIds.length && moduleIds.indexOf(q.moduleId) === -1) return;
      var key = q.moduleId + '||' + q.competency;
      if (seen[key]) return;
      seen[key] = true;
      out.push({ moduleId: q.moduleId, moduleName: q.moduleName, competency: q.competency });
    });
    return out.sort(function (a, b) {
      if (a.moduleName !== b.moduleName) return a.moduleName < b.moduleName ? -1 : 1;
      return a.competency < b.competency ? -1 : 1;
    });
  }

  function totals() {
    if (!cache) return { questions: 0, modules: 0 };
    var withQ = MODULES.filter(function (m) { return cache.byModule[m.id] && cache.byModule[m.id].questions.length; });
    return { questions: cache.questions.length, modules: withQ.length };
  }

  window.SPBank = {
    MODULES: MODULES,
    groupLabel: groupLabel,
    load: load,
    loadReference: loadReference,
    loadDocumentos: loadDocumentos,
    loadResources: loadResources,
    documentos: function () { return documentos; },
    resources: function () { return resources || []; },
    docOrigin: function () { return docOrigin; },
    nivelesFor: nivelesFor,
    reference: function () { return reference; },
    moduleById: moduleById,
    questionById: questionById,
    questionsOf: questionsOf,
    filterQuestions: filterQuestions,
    competencies: competencies,
    shuffle: shuffle,
    shuffleBlocks: shuffleBlocks,
    pickByBlocks: pickByBlocks,
    totals: totals,
    loaded: function () { return cache; }
  };
})();
