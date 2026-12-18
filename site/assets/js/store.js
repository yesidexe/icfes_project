/* ==========================================================================
   store.js — persistencia híbrida: localStorage + sincronización opcional con
   SQLite local (server.py) cuando el backend está activo.
   Se expone como window.SPStore.
   ========================================================================== */
(function () {
  'use strict';

  var KEY = 'saberpro.progress.v1';
  var THEME_KEY = 'saberpro.theme';
  var memory = null;
  var available = true;
  var backendActive = false;

  try {
    var probe = '__sp_probe__';
    window.localStorage.setItem(probe, '1');
    window.localStorage.removeItem(probe);
  } catch (err) {
    available = false;
  }

  function blank() {
    return {
      version: 1,
      created: new Date().toISOString(),
      stats: Object.create(null),
      seen: Object.create(null),
      sessions: [],
      essays: [],
      resume: null,
      config: {
        feedbackMode: 'immediate',
        shuffleOptions: false,
        shuffleQuestions: false,
        onlyFailed: false
      }
    };
  }

  function load() {
    if (memory) return memory;
    var data = blank();
    if (available) {
      try {
        var raw = window.localStorage.getItem(KEY);
        if (raw) {
          var parsed = JSON.parse(raw);
          if (parsed && typeof parsed === 'object') {
            data = Object.assign(data, parsed);
            data.stats = Object.assign(Object.create(null), parsed.stats || {});
            data.seen = Object.assign(Object.create(null), parsed.seen || {});
            data.sessions = Array.isArray(parsed.sessions) ? parsed.sessions : [];
            data.essays = Array.isArray(parsed.essays) ? parsed.essays : [];
            data.resume = parsed.resume && typeof parsed.resume === 'object' ? parsed.resume : null;
            data.config = Object.assign(blank().config, parsed.config || {});
          }
        }
      } catch (err) {
        console.warn('[store] no se pudo leer el progreso guardado:', err);
      }
    }
    memory = data;
    return memory;
  }

  function saveNow() {
    if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; }
    if (!available) return;
    try {
      window.localStorage.setItem(KEY, JSON.stringify(memory));
    } catch (err) {
      console.warn('[store] no se pudo guardar:', err);
    }
  }

  var saveTimer = null;
  function save() {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(function () {
      saveTimer = null;
      if (!available) return;
      try {
        window.localStorage.setItem(KEY, JSON.stringify(memory));
      } catch (err) {
        console.warn('[store] no se pudo guardar el progreso:', err);
      }
    }, 200);
  }

  function postAPI(path, payload) {
    if (!backendActive || typeof fetch !== 'function') return Promise.resolve(null);
    return fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload || {})
    }).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; });
  }

  function initBackendSync() {
    if (typeof fetch !== 'function') return Promise.resolve(false);
    return fetch('/api/health', { cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (info) {
        if (!info || info.status !== 'ok') return false;
        backendActive = true;
        return fetch('/api/state', { cache: 'no-store' })
          .then(function (r) { return r.ok ? r.json() : null; })
          .then(function (remote) {
            if (!remote) return true;
            var local = load();
            var localHasData = Object.keys(local.stats).length > 0 || local.sessions.length > 0 || local.essays.length > 0;
            var remoteHasData = Object.keys(remote.stats || {}).length > 0 || (remote.sessions || []).length > 0 || (remote.essays || []).length > 0;
            if (remoteHasData && !localHasData) {
              local.stats = Object.assign(Object.create(null), remote.stats || {});
              local.sessions = Array.isArray(remote.sessions) ? remote.sessions : [];
              local.essays = Array.isArray(remote.essays) ? remote.essays : [];
              saveNow();
            } else if (localHasData && !remoteHasData) {
              postAPI('/api/import', local);
            }
            return true;
          });
      })
      .catch(function () { backendActive = false; return false; });
  }

  function statFor(qid) { return load().stats[qid] || null; }

  function recordAnswer(qid, isCorrect, opts) {
    var d = load();
    var s = d.stats[qid];
    if (!s) s = d.stats[qid] = { s: 0, c: 0, r: [], t: 0, first: null };
    s.s += 1;
    if (isCorrect) s.c += 1;
    s.r.push(!!isCorrect);
    if (s.r.length > 10) s.r = s.r.slice(-10);
    s.t = Date.now();
    if (!s.first) s.first = isCorrect ? 'ok' : 'bad';
    save();
    if (!(opts && opts.skipSync)) {
      postAPI('/api/answer', { qid: qid, correct: !!isCorrect, ts: s.t });
    }
  }

  function markSeen(qids) {
    var d = load();
    var now = Date.now();
    (qids || []).forEach(function (qid) { d.seen[qid] = now; });
    save();
  }

  function isSeen(qid) { return !!load().seen[qid]; }

  function addSession(session) {
    var d = load();
    var rec = Object.assign({ date: new Date().toISOString() }, session);
    d.sessions.unshift(rec);
    if (d.sessions.length > 60) d.sessions = d.sessions.slice(0, 60);
    (session.answers || []).forEach(function (a) {
      if (a.recorded) return;
      if (a.chosenKey == null && a.correct === false && session.mode === 'practica') return;
      recordAnswer(a.qid, a.correct, { skipSync: true });
    });
    save();
    postAPI('/api/session', rec);
    return rec;
  }

  function sessions() { return load().sessions.slice(); }

  function addEssay(essay) {
    var d = load();
    var rec = Object.assign({ date: new Date().toISOString() }, essay);
    d.essays.unshift(rec);
    if (d.essays.length > 40) d.essays = d.essays.slice(0, 40);
    save();
    postAPI('/api/essay', rec);
    return rec;
  }

  function essays() { return load().essays.slice(); }

  function saveResume(snapshot) {
    var d = load();
    d.resume = Object.assign({}, snapshot, { savedAt: Date.now() });
    saveNow();
  }

  function getResume() {
    var d = load();
    if (!d.resume) return null;
    var horas = (Date.now() - (d.resume.savedAt || 0)) / 36e5;
    if (horas > 24) { d.resume = null; save(); return null; }
    return d.resume;
  }

  function clearResume() {
    var d = load();
    if (d.resume) { d.resume = null; saveNow(); }
  }

  function config() { return load().config; }
  function setConfig(patch) {
    var d = load();
    d.config = Object.assign(d.config, patch);
    save();
    return d.config;
  }

  function clearAll() {
    memory = blank();
    if (available) {
      try { window.localStorage.removeItem(KEY); } catch (err) { /* ignorar */ }
    }
    save();
    postAPI('/api/reset', {});
  }

  function exportJSON() { return JSON.stringify(load(), null, 2); }

  function importJSON(text) {
    var parsed = JSON.parse(text);
    if (!parsed || typeof parsed !== 'object' || !parsed.stats) {
      throw new Error('El archivo no tiene el formato esperado.');
    }
    memory = Object.assign(blank(), parsed);
    memory.stats = Object.assign(Object.create(null), parsed.stats || {});
    memory.seen = Object.assign(Object.create(null), parsed.seen || {});
    saveNow();
    postAPI('/api/import', memory);
  }

  function moduleStats(qids) {
    var d = load();
    var answered = 0, correct = 0, distinct = 0;
    qids.forEach(function (qid) {
      var s = d.stats[qid];
      if (!s || !s.s) return;
      distinct += 1;
      answered += s.s;
      correct += s.c;
    });
    return {
      distinct: distinct,
      total: qids.length,
      answered: answered,
      correct: correct,
      accuracy: answered ? correct / answered : null,
      coverage: qids.length ? distinct / qids.length : 0
    };
  }

  function competencyStats(map) {
    var d = load();
    var byKey = Object.create(null);
    Object.keys(map).forEach(function (qid) {
      var s = d.stats[qid];
      if (!s || !s.s) return;
      var meta = map[qid];
      var key = meta.module + '||' + meta.competency;
      var acc = byKey[key] || (byKey[key] = { module: meta.module, moduleName: meta.moduleName || meta.module, competency: meta.competency, answered: 0, correct: 0 });
      acc.answered += s.s;
      acc.correct += s.c;
    });
    return Object.keys(byKey).map(function (k) {
      var a = byKey[k];
      a.accuracy = a.answered ? a.correct / a.answered : null;
      return a;
    }).sort(function (a, b) {
      if (a.module !== b.module) return a.module < b.module ? -1 : 1;
      return a.accuracy - b.accuracy;
    });
  }

  function weaknessList(map, minAnswered) {
    return competencyStats(map)
      .filter(function (c) { return c.answered >= (minAnswered || 2); })
      .sort(function (a, b) { return a.accuracy - b.accuracy; });
  }

  function failedQuestionIds() {
    var d = load();
    return Object.keys(d.stats).filter(function (qid) {
      var s = d.stats[qid];
      return s && s.s > 0 && s.r[s.r.length - 1] === false;
    });
  }

  function last10Accuracy() {
    var d = load();
    var all = [];
    Object.keys(d.stats).forEach(function (qid) {
      var s = d.stats[qid];
      if (s && s.t) all.push({ t: s.t, r: s.r });
    });
    all.sort(function (a, b) { return a.t - b.t; });
    var recent = [];
    all.forEach(function (x) { recent = recent.concat(x.r); });
    recent = recent.slice(-10);
    if (!recent.length) return null;
    return recent.filter(Boolean).length / recent.length;
  }

  function getTheme() {
    try { return window.localStorage.getItem(THEME_KEY) || 'light'; } catch (e) { return 'light'; }
  }
  function setTheme(theme) {
    try { window.localStorage.setItem(THEME_KEY, theme); } catch (e) { /* ignorar */ }
  }

  window.SPStore = {
    isAvailable: function () { return available; },
    isBackendActive: function () { return backendActive; },
    initBackendSync: initBackendSync,
    load: load,
    save: save,
    saveNow: saveNow,
    statFor: statFor,
    recordAnswer: recordAnswer,
    markSeen: markSeen,
    isSeen: isSeen,
    addSession: addSession,
    sessions: sessions,
    saveResume: saveResume,
    getResume: getResume,
    clearResume: clearResume,
    addEssay: addEssay,
    essays: essays,
    config: config,
    setConfig: setConfig,
    clearAll: clearAll,
    exportJSON: exportJSON,
    importJSON: importJSON,
    moduleStats: moduleStats,
    competencyStats: competencyStats,
    weaknessList: weaknessList,
    failedQuestionIds: failedQuestionIds,
    last10Accuracy: last10Accuracy,
    getTheme: getTheme,
    setTheme: setTheme
  };
})();
