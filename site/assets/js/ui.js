/* ==========================================================================
   ui.js — utilidades de interfaz, tablas semánticas HTML, subrayado visual,
   citas al pie de la imagen, lightbox HD y confirmaciones accesibles.
   Se expone como window.SPUI.
   ========================================================================== */
(function () {
  'use strict';

  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function el(tag, attrs, children) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        var v = attrs[k];
        if (v == null || v === false) return;
        if (k === 'class') node.className = v;
        else if (k === 'text') node.textContent = v;
        else if (k === 'html') node.innerHTML = v;
        else if (k === 'dataset') Object.keys(v).forEach(function (d) { node.dataset[d] = v[d]; });
        else if (k.slice(0, 2) === 'on' && typeof v === 'function') node.addEventListener(k.slice(2), v);
        else node.setAttribute(k, v === true ? '' : v);
      });
    }
    (children || []).forEach(function (c) {
      if (c == null) return;
      node.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    });
    return node;
  }

  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

  var toastTimer = null;
  var toastHideTimer = null;
  function toast(message, ms) {
    var node = $('#toast');
    if (!node) return;
    if (toastTimer) { clearTimeout(toastTimer); toastTimer = null; }
    if (toastHideTimer) { clearTimeout(toastHideTimer); toastHideTimer = null; }
    node.textContent = message;
    node.hidden = false;
    node.classList.remove('toast--visible');
    if (typeof window.requestAnimationFrame === 'function') {
      window.requestAnimationFrame(function () {
        node.classList.add('toast--visible');
      });
    } else {
      node.classList.add('toast--visible');
    }
    toastTimer = setTimeout(function () {
      node.classList.remove('toast--visible');
      toastHideTimer = setTimeout(function () {
        node.hidden = true;
        toastHideTimer = null;
      }, 280);
      toastTimer = null;
    }, ms || 3200);
  }

  function copyToClipboard(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text);
    }
    return new Promise(function (resolve, reject) {
      try {
        var ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.left = '-9999px';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
        resolve();
      } catch (err) { reject(err); }
    });
  }

  function debounce(fn, wait) {
    var t = null;
    return function () {
      var args = arguments, ctx = this;
      if (t) clearTimeout(t);
      t = setTimeout(function () { t = null; fn.apply(ctx, args); }, wait || 180);
    };
  }

  /* -------------------------------------------------- formato y subrayados */

  /**
   * Soporta ==ejemplo== (<mark>) y [[u:palabra]] (<u class="stimulus-underline">).
   * Escapa todo el contenido de forma segura contra XSS.
   */
  function resaltar(linea) {
    var s = String(linea || '');
    var out = '';
    var re = /==(.+?)==|\[\[u:(.+?)\]\]/g;
    var last = 0;
    var m;
    while ((m = re.exec(s)) !== null) {
      out += esc(s.slice(last, m.index));
      if (m[1] != null) out += '<mark>' + esc(m[1]) + '</mark>';
      else if (m[2] != null) out += '<u class="stimulus-underline">' + esc(m[2]) + '</u>';
      last = m.index + m[0].length;
    }
    out += esc(s.slice(last));
    return out;
  }

  /**
   * Separa citas "Tomado de..." para ubicarlas al final de figuras/tablas.
   */
  function splitSourceCitation(text) {
    var lines = String(text || '').replace(/\r/g, '').split('\n');
    var kept = [];
    var sources = [];
    lines.forEach(function (line) {
      if (/^\s*Tomado\s+de\b/i.test(line)) {
        sources.push(line.trim());
      } else {
        kept.push(line);
      }
    });
    return {
      body: kept.join('\n').trim(),
      source: sources.join(' ').trim()
    };
  }

  /**
   * Detecta bloques tabulares y los convierte en tablas HTML semánticas.
   * Soporta filas separadas por `|` y tablas alineadas con espacios múltiples.
   */
  function splitTabularRow(line, usePipe) {
    if (usePipe) return line.split('|').map(function (c) { return c.trim(); });
    return line.trim().split(/\s{2,}/).map(function (c) { return c.trim(); });
  }

  function parseTableBlock(block) {
    var lines = block.split('\n').filter(function (l) { return l.trim(); });
    if (lines.length < 3) return null;

    var pipeLines = lines.filter(function (l) { return l.indexOf('|') !== -1; });
    var usePipe = pipeLines.length >= 2 && pipeLines.length / lines.length >= 0.5;
    if (!usePipe) {
      var multi = lines.filter(function (l) { return /\S\s{2,}\S/.test(l); }).length;
      if (multi / lines.length < 0.5) return null;
    }

    var caption = '';
    var tableLines = lines.slice();
    while (tableLines.length > 2) {
      var firstCols = splitTabularRow(tableLines[0], usePipe);
      var secondCols = splitTabularRow(tableLines[1], usePipe);
      if (firstCols.length === 1 && secondCols.length >= 2) {
        caption = (caption ? caption + ' — ' : '') + firstCols[0];
        tableLines.shift();
      } else {
        break;
      }
    }

    var rows = tableLines
      .filter(function (l) { return !/^[\s|\-–—]+$/.test(l); })
      .map(function (l) { return splitTabularRow(l, usePipe); });
    if (rows.length < 2) return null;

    var colCounts = rows.map(function (r) { return r.length; });
    var maxCols = Math.max.apply(null, colCounts);
    if (maxCols < 2) return null;

    return { caption: caption, headers: rows[0], rows: rows.slice(1), maxCols: maxCols };
  }

  function buildSemanticTable(parsed, question) {
    var table = el('table', { class: 'data-table' });
    var thead = el('thead');
    var hr = el('tr');
    for (var i = 0; i < parsed.maxCols; i++) {
      hr.appendChild(el('th', { text: parsed.headers[i] || '' }));
    }
    thead.appendChild(hr);
    table.appendChild(thead);

    var tbody = el('tbody');
    parsed.rows.forEach(function (r) {
      if (r.length === 1 && parsed.maxCols > 1) {
        var trNote = el('tr');
        trNote.appendChild(el('td', { colspan: String(parsed.maxCols), class: 'small muted', text: r[0] }));
        tbody.appendChild(trNote);
        return;
      }
      var tr = el('tr');
      for (var c = 0; c < parsed.maxCols; c++) {
        tr.appendChild(el('td', { text: r[c] || '' }));
      }
      tbody.appendChild(tr);
    });
    table.appendChild(tbody);

    var card = el('div', { class: 'stimulus-table-card' });
    var bar = el('div', { class: 'stimulus-table-bar' }, [
      el('span', { text: parsed.caption || 'Tabla de datos oficial' })
    ]);

    var origBox = null;
    if (question && question.originalFigure) {
      var toggleBtn = el('button', {
        class: 'btn btn--ghost btn--sm', type: 'button',
        text: 'Ver tabla original del cuadernillo',
        'aria-pressed': 'false'
      });
      origBox = el('div', { class: 'figure-card__frame hidden', style: 'margin-top:10px' }, [
        el('img', {
          src: 'assets/' + question.originalFigure,
          alt: 'Tabla original del cuadernillo ICFES para la pregunta ' + question.number,
          class: 'figure-card__img',
          onclick: function () { openImageModal('assets/' + question.originalFigure, 'Tabla original — Pregunta ' + question.number); }
        })
      ]);
      toggleBtn.addEventListener('click', function () {
        var open = origBox.classList.contains('hidden');
        origBox.classList.toggle('hidden', !open);
        toggleBtn.setAttribute('aria-pressed', open ? 'true' : 'false');
        toggleBtn.textContent = open ? 'Ocultar original del cuadernillo' : 'Ver tabla original del cuadernillo';
      });
      bar.appendChild(toggleBtn);
    }

    card.appendChild(bar);
    card.appendChild(el('div', { class: 'table-wrap' }, [table]));
    if (origBox) card.appendChild(origBox);
    return card;
  }

  function looksTabular(text) {
    var lines = String(text || '').split('\n').filter(function (l) { return l.trim(); });
    if (lines.length < 3) return false;
    var multi = lines.filter(function (l) { return /\S\s{2,}\S/.test(l) || /\|/.test(l); }).length;
    return multi / lines.length >= 0.5;
  }

  function textNodes(text, question) {
    var trimmed = String(text || '').replace(/\r/g, '').trim();
    if (!trimmed) return [];
    var blocks = trimmed.split(/\n\s*\n/);
    var out = [];
    blocks.forEach(function (block) {
      var parsedTable = parseTableBlock(block);
      if (parsedTable) {
        out.push(buildSemanticTable(parsedTable, question));
        return;
      }
      if (looksTabular(block)) {
        out.push(el('pre', { text: block.replace(/==(.+?)==/g, '$1').replace(/\[\[u:(.+?)\]\]/g, '$1') }));
        return;
      }
      var lines = block.split('\n').map(function (l) { return l.trim(); }).filter(Boolean);
      out.push(el('p', { html: lines.map(resaltar).join('<br>') }));
    });
    return out;
  }

  function openImageModal(src, title) {
    var dlg = document.getElementById('imageLightbox');
    var img = document.getElementById('lightboxImg');
    var ttl = document.getElementById('lightboxTitle');
    if (!dlg || !img) return;
    img.src = src;
    img.alt = title || 'Imagen ampliada';
    if (ttl) ttl.textContent = title || 'Vista ampliada';
    if (typeof dlg.showModal === 'function') dlg.showModal();
    else dlg.setAttribute('open', '');
  }

  function setupLightbox() {
    var dlg = document.getElementById('imageLightbox');
    var closeBtn = document.getElementById('lightboxClose');
    if (!dlg) return;
    function close() {
      if (dlg.open && dlg.close) dlg.close();
      else dlg.removeAttribute('open');
    }
    if (closeBtn) closeBtn.addEventListener('click', close);
    dlg.addEventListener('click', function (ev) {
      if (ev.target === dlg) close();
    });
  }

  function renderStimulus(question) {
    var hasFigure = !!question.figure;
    if (!question.stimulus && !hasFigure && !question.editorNote) return null;

    var body = el('div', { class: 'stimulus__body' });
    var splitSrc = splitSourceCitation(question.stimulus || '');
    var mainBody = hasFigure ? splitSrc.body : (question.stimulus || '').trim();

    if (mainBody) {
      textNodes(mainBody, question).forEach(function (n) { body.appendChild(n); });
    }

    if (hasFigure) {
      var srcPath = 'assets/' + question.figure;
      var figTitle = 'Figura de apoyo — Pregunta ' + question.number + ' (' + question.moduleName + ')';
      body.appendChild(el('div', { class: 'figure-card' }, [
        el('div', { class: 'figure-card__head' }, [
          el('span', { text: 'Recurso gráfico oficial' }),
          el('button', {
            class: 'btn btn--ghost btn--sm', type: 'button', text: 'Ampliar imagen',
            onclick: function () { openImageModal(srcPath, figTitle); }
          })
        ]),
        el('div', { class: 'figure-card__frame' }, [
          el('img', {
            src: srcPath,
            alt: figTitle,
            class: 'figure-card__img',
            loading: 'lazy',
            onclick: function () { openImageModal(srcPath, figTitle); }
          })
        ])
      ]));
    }

    if (hasFigure && splitSrc.source) {
      body.appendChild(el('div', { class: 'stimulus__source', text: splitSrc.source }));
    }

    if (question.editorNote && !question.correct) {
      body.appendChild(el('p', { class: 'small muted', style: 'margin-top:10px', text: question.editorNote }));
    } else if (question.editorNote && question.moduleId === 'formulacion_proyectos' && question.number === 8) {
      body.appendChild(el('p', { class: 'small muted', style: 'margin-top:10px', text: question.editorNote }));
    }

    var typeLabel = {
      texto: 'Texto', tabla: 'Tabla', grafico: 'Gráfico', caso: 'Caso',
      aviso: 'Aviso', afiche: 'Afiche', historieta: 'Historieta', mapa: 'Mapa',
      anuncio: 'Anuncio', carta: 'Carta', articulo: 'Artículo', conversacion: 'Conversación'
    }[question.stimulusType];
    if (!typeLabel) typeLabel = hasFigure ? 'Información gráfica' : 'Información';

    return el('div', { class: 'stimulus' }, [
      el('div', { class: 'stimulus__label', text: typeLabel }),
      body
    ]);
  }

  function renderStem(question) {
    var wrap = el('div', { class: 'stem' });
    textNodes(question.stem, question).forEach(function (n) { wrap.appendChild(n); });
    return wrap;
  }

  /* ------------------------------------------- bloques de preguntas (listas) */

  function answerSelect(question, chosenKey, disabled, onChange) {
    var sel = el('select', {
      class: 'group-item__select',
      'aria-label': 'Respuesta para la pregunta ' + question.number + ' (' + question.options.length + ' opciones)'
    });
    sel.appendChild(el('option', { value: '', text: '— elegir —' }));
    question.options.forEach(function (o) {
      var opt = el('option', { value: o.key, text: o.key + '. ' + o.text.replace(/\n/g, ' ') });
      if (o.key === chosenKey) opt.selected = true;
      sel.appendChild(opt);
    });
    if (disabled) sel.disabled = true;
    else if (onChange) {
      sel.addEventListener('change', function () { onChange(sel.value); });
    }
    return sel;
  }

  function groupItem(question, chosenKey, opts) {
    var cfg = opts || {};
    var clase = 'group-item';
    if (cfg.correct === true) clase += ' group-item--ok';
    else if (cfg.correct === false) clase += ' group-item--bad';

    var fila = el('div', { class: clase });
    fila.appendChild(el('span', { class: 'group-item__num', text: String(question.number) }));

    var cuerpo = el('div', { class: 'group-item__body' });
    cuerpo.appendChild(el('div', {
      class: 'group-item__stem',
      html: question.stem.split('\n').map(resaltar).join('<br>')
    }));

    /* Muestra SIEMPRE la respuesta elegida (incluyendo cuando ya se comprobó)
       para que el estudiante no pierda de vista qué marcó cuando acierta. */
    if (chosenKey) {
      var opt = question.options.filter(function (o) { return o.key === chosenKey; })[0];
      if (opt) {
        cuerpo.appendChild(el('p', {
          class: 'group-item__choice',
          text: 'Tu respuesta: ' + chosenKey + '. ' + opt.text.replace(/\n/g, ' ')
        }));
      }
    } else if (cfg.disabled) {
      cuerpo.appendChild(el('p', {
        class: 'group-item__choice',
        text: 'Sin respuesta seleccionada'
      }));
    }

    cuerpo.appendChild(answerSelect(question, chosenKey, cfg.disabled, cfg.onChange));
    fila.appendChild(cuerpo);

    if (cfg.feedback) {
      var det = el('details', { class: 'group-item__fb' });
      det.appendChild(el('summary', {
        text: cfg.correct ? 'Ver explicación' : 'Ver respuesta correcta y explicación'
      }));
      det.appendChild(cfg.feedback);
      cuerpo.appendChild(det);
    }

    if (cfg.correct === true) fila.appendChild(el('span', { class: 'group-item__mark', 'aria-hidden': 'true' }, [icon('check')]));
    else if (cfg.correct === false) fila.appendChild(el('span', { class: 'group-item__mark', 'aria-hidden': 'true' }, [icon('x')]));

    return fila;
  }

  /* ------------------------------------------------------------- fragmentos */

  function badge(text, tone) {
    return el('span', { class: 'badge' + (tone ? ' badge--' + tone : ''), text: text });
  }

  function groupBadge(group) {
    return badge(window.SPBank.groupLabel(group), group === 'especifica' ? 'esp' : 'gen');
  }

  function pctBar(value, tone) {
    var t = tone || (value >= 70 ? 'ok' : value >= 50 ? 'warn' : 'bad');
    return el('div', { class: 'bar' }, [
      el('div', { class: 'bar__fill bar__fill--' + t, style: 'width:' + Math.max(0, Math.min(100, value)) + '%' })
    ]);
  }

  function statBlock(value, label) {
    return el('div', { class: 'stat' }, [
      el('div', { class: 'stat__value', text: String(value) }),
      el('div', { class: 'stat__label', text: label })
    ]);
  }

  function confirmDialog(opts) {
    var cfg = opts || {};
    var titulo = cfg.title || '¿Seguro?';
    var mensaje = cfg.message || '';
    var aceptarTxt = cfg.acceptText || 'Continuar';
    var cancelarTxt = cfg.cancelText || 'Cancelar';

    return new Promise(function (resolve) {
      var resuelto = false;
      function cerrar(valor) {
        if (resuelto) return;
        resuelto = true;
        if (dialog) dialog.setAttribute('data-resultado', String(valor));
        if (dialog && dialog.open && dialog.close) dialog.close();
        if (dialog && dialog.parentNode) dialog.parentNode.removeChild(dialog);
        document.removeEventListener('keydown', alTeclear);
        resolve(valor);
      }
      function alTeclear(ev) { if (ev.key === 'Escape') cerrar(false); }

      var btnAceptar = el('button', { class: 'btn btn--accent', type: 'button', text: aceptarTxt });
      var btnCancelar = el('button', { class: 'btn btn--ghost', type: 'button', text: cancelarTxt });
      btnAceptar.addEventListener('click', function () { cerrar(true); });
      btnCancelar.addEventListener('click', function () { cerrar(false); });

      var caja = el('div', { class: 'confirm-box' }, [
        el('h3', { text: titulo }),
        el('p', { class: 'muted mb-0', text: mensaje }),
        el('div', { class: 'row row--end', style: 'margin-top:var(--space-5)' }, [btnCancelar, btnAceptar])
      ]);

      var dialog = document.createElement('dialog');
      dialog.className = 'confirm-dialog';
      dialog.appendChild(caja);
      document.body.appendChild(dialog);

      if (typeof dialog.showModal === 'function') dialog.showModal();
      else dialog.setAttribute('open', '');
      document.addEventListener('keydown', alTeclear);
      setTimeout(function () { btnAceptar.focus(); }, 30);
    });
  }

  function emptyState(title, message, action) {
    return el('div', { class: 'card center' }, [
      el('h3', { text: title }),
      el('p', { class: 'muted', text: message }),
      action || null
    ]);
  }

  function spinner(message) {
    return el('div', { class: 'loading' }, [
      el('div', { class: 'spinner' }),
      el('p', { text: message || 'Cargando banco de preguntas…' })
    ]);
  }

  function errorPanel(title, message) {
    return el('div', { class: 'notice notice--bad' }, [
      el('strong', { text: title }),
      el('p', { text: message })
    ]);
  }

  function competencyTable(rows) {
    var table = el('table', { class: 'data' });
    table.appendChild(el('thead', null, [
      el('tr', null, [
        el('th', { text: 'Módulo' }),
        el('th', { text: 'Competencia / afirmación evaluada' }),
        el('th', { class: 'num', text: 'Aciertos' }),
        el('th', { class: 'num', text: '%' }),
        el('th', { text: 'Nivel' })
      ])
    ]));
    var tbody = el('tbody');
    rows.forEach(function (r) {
      tbody.appendChild(el('tr', null, [
        el('td', { text: r.moduleName }),
        el('td', { text: r.competency }),
        el('td', { class: 'num', text: r.correct + '/' + r.total }),
        el('td', { class: 'num', text: r.pct + ' %' }),
        el('td', null, [badge(r.level.name, r.level.tone)])
      ]));
    });
    table.appendChild(tbody);
    return el('div', { class: 'table-wrap' }, [table]);
  }

  function icon(name, extraClass) {
    var safe = String(name || 'book').replace(/[^a-z0-9_-]/gi, '');
    var cls = 'ui-icon' + (extraClass ? ' ' + extraClass : '');
    return el('span', {
      class: 'icon-inline',
      'aria-hidden': 'true',
      html: '<svg class="' + cls + '" aria-hidden="true" focusable="false"><use href="#ic-' + safe + '"></use></svg>'
    });
  }

  function conceptTipBox(tip, extraStyle) {
    if (!tip || !tip.title) return null;
    return el('div', { class: 'concept-tip', style: extraStyle || null }, [
      el('strong', { class: 'concept-tip__title' }, [icon('bulb'), el('span', { text: tip.title })]),
      el('p', { text: tip.body || '' })
    ]);
  }

  function bindSpotlight(container) {
    if (!container || typeof window.requestAnimationFrame !== 'function') return;
    container.addEventListener('pointermove', function (ev) {
      var card = ev.target && ev.target.closest && ev.target.closest('.module-card');
      if (!card || !card.getBoundingClientRect || !card.style || !card.style.setProperty) return;
      var rect = card.getBoundingClientRect();
      card.style.setProperty('--mx', Math.round(ev.clientX - rect.left) + 'px');
      card.style.setProperty('--my', Math.round(ev.clientY - rect.top) + 'px');
    });
  }

  function mountHeroParticles(canvas) {
    if (!canvas || typeof canvas.getContext !== 'function') return function () {};
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      return function () {};
    }
    var ctx = canvas.getContext('2d');
    if (!ctx) return function () {};

    var rafId = null;
    var active = true;
    var width = 0;
    var height = 0;
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var pointer = { x: 0.5, y: 0.5, tx: 0.5, ty: 0.5 };
    var count = (window.innerWidth && window.innerWidth < 640) ? 16 : 28;
    var nodes = [];

    function resize() {
      var parent = canvas.parentNode;
      if (!parent || !parent.getBoundingClientRect) return;
      var rect = parent.getBoundingClientRect();
      width = Math.max(240, Math.floor(rect.width));
      height = Math.max(140, Math.floor(rect.height));
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    resize();
    for (var i = 0; i < count; i++) {
      nodes.push({
        x: Math.random() * width,
        y: Math.random() * height,
        vx: (Math.random() - 0.5) * 0.28,
        vy: (Math.random() - 0.5) * 0.24,
        r: 1.3 + Math.random() * 2.1,
        warm: i % 3 !== 0,
        alpha: 0.16 + Math.random() * 0.24,
        phase: Math.random() * Math.PI * 2
      });
    }

    function step(ts) {
      if (!active) { rafId = null; return; }
      pointer.x += (pointer.tx - pointer.x) * 0.05;
      pointer.y += (pointer.ty - pointer.y) * 0.05;
      ctx.clearRect(0, 0, width, height);

      var px = (pointer.x - 0.5) * 18;
      var py = (pointer.y - 0.5) * 14;
      var t = (ts || 0) * 0.0012;

      for (var i = 0; i < nodes.length; i++) {
        var n = nodes[i];
        n.x += n.vx;
        n.y += n.vy;
        if (n.x < -12) n.x = width + 12;
        if (n.x > width + 12) n.x = -12;
        if (n.y < -12) n.y = height + 12;
        if (n.y > height + 12) n.y = -12;

        var drawX = n.x + px * (n.r * 0.45);
        var drawY = n.y + py * (n.r * 0.45);
        var pulse = 0.78 + 0.22 * Math.sin(t + n.phase);

        for (var j = i + 1; j < nodes.length; j++) {
          var m = nodes[j];
          var dx = drawX - (m.x + px * (m.r * 0.45));
          var dy = drawY - (m.y + py * (m.r * 0.45));
          var dist = Math.sqrt(dx * dx + dy * dy);
          if (dist < 118) {
            ctx.beginPath();
            ctx.moveTo(drawX, drawY);
            ctx.lineTo(m.x + px * (m.r * 0.45), m.y + py * (m.r * 0.45));
            ctx.strokeStyle = 'rgba(246, 231, 204, ' + ((1 - dist / 118) * 0.11).toFixed(3) + ')';
            ctx.lineWidth = 0.8;
            ctx.stroke();
          }
        }

        ctx.beginPath();
        ctx.arc(drawX, drawY, n.r, 0, Math.PI * 2);
        ctx.fillStyle = n.warm
          ? 'rgba(240, 188, 104, ' + (n.alpha * pulse).toFixed(3) + ')'
          : 'rgba(138, 222, 189, ' + (n.alpha * pulse).toFixed(3) + ')';
        ctx.fill();
      }
      rafId = window.requestAnimationFrame(step);
    }

    function onPointer(ev) {
      var parent = canvas.parentNode;
      if (!parent || !parent.getBoundingClientRect) return;
      var r = parent.getBoundingClientRect();
      if (!r.width || !r.height) return;
      pointer.tx = Math.max(0, Math.min(1, (ev.clientX - r.left) / r.width));
      pointer.ty = Math.max(0, Math.min(1, (ev.clientY - r.top) / r.height));
    }

    var host = canvas.parentNode;
    if (host && host.addEventListener) host.addEventListener('pointermove', onPointer);
    window.addEventListener('resize', resize);

    var io = null;
    if (typeof window.IntersectionObserver === 'function' && host) {
      io = new window.IntersectionObserver(function (entries) {
        var vis = entries[0] ? entries[0].isIntersecting : true;
        if (vis && !rafId) {
          active = true;
          rafId = window.requestAnimationFrame(step);
        } else if (!vis) {
          active = false;
          if (rafId) { window.cancelAnimationFrame(rafId); rafId = null; }
        }
      }, { threshold: 0.05 });
      io.observe(host);
    }

    rafId = window.requestAnimationFrame(step);

    return function destroy() {
      active = false;
      if (rafId && window.cancelAnimationFrame) window.cancelAnimationFrame(rafId);
      if (io) io.disconnect();
      if (host && host.removeEventListener) host.removeEventListener('pointermove', onPointer);
      window.removeEventListener('resize', resize);
    };
  }

  function requirementNote(htmlText) {
    var notice = el('div', { class: 'notice' });
    notice.innerHTML = htmlText;
    return notice;
  }

  window.SPUI = {
    esc: esc,
    el: el,
    $: $,
    $$: $$,
    icon: icon,
    conceptTipBox: conceptTipBox,
    bindSpotlight: bindSpotlight,
    mountHeroParticles: mountHeroParticles,
    toast: toast,
    confirmDialog: confirmDialog,
    copyToClipboard: copyToClipboard,
    debounce: debounce,
    resaltar: resaltar,
    textNodes: textNodes,
    renderStimulus: renderStimulus,
    renderStem: renderStem,
    answerSelect: answerSelect,
    groupItem: groupItem,
    openImageModal: openImageModal,
    setupLightbox: setupLightbox,
    badge: badge,
    groupBadge: groupBadge,
    pctBar: pctBar,
    statBlock: statBlock,
    emptyState: emptyState,
    spinner: spinner,
    errorPanel: errorPanel,
    competencyTable: competencyTable,
    requirementNote: requirementNote
  };
})();
