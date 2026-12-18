/* ==========================================================================
   test/dom-shim.js — implementación mínima del DOM para probar las vistas
   del simulador sin navegador. No pretende ser completa: cubre solo la API
   que usa el sitio (createElement, appendChild, classList, dataset,
   setAttribute, addEventListener, textContent, innerHTML, querySelector,
   querySelectorAll, closest).
   ========================================================================== */
'use strict';

var VOID_TAGS = { img: 1, br: 1, hr: 1, input: 1, meta: 1, link: 1 };

function matchesSimple(node, sel) {
  sel = sel.trim();
  if (!sel) return true;

  // #id  (soporta compuestos como "div#view.card")
  var idMatch = /#([a-zA-Z0-9_-]+)/.exec(sel);
  if (idMatch && node.getAttribute('id') !== idMatch[1]) return false;

  // selector compuesto: tag + .clases + [attrs] (en cualquier orden)
  var tagMatch = /^[a-zA-Z][a-zA-Z0-9-]*/.exec(sel);
  if (tagMatch && node.tagName.toLowerCase() !== tagMatch[0].toLowerCase()) return false;

  var classParts = sel.match(/\.([a-zA-Z0-9_-]+)/g) || [];
  for (var i = 0; i < classParts.length; i++) {
    if (!node.classList.contains(classParts[i].slice(1))) return false;
  }

  var attrParts = (sel.replace(/#[a-zA-Z0-9_-]+/g, '').match(/\[[^\]]+\]/g)) || [];
  for (var j = 0; j < attrParts.length; j++) {
    var body = attrParts[j].slice(1, -1);
    var eq = body.indexOf('=');
    if (eq === -1) {
      if (node.getAttribute(body) == null) return false;
    } else {
      var name = body.slice(0, eq);
      var val = body.slice(eq + 1).replace(/^["']|["']$/g, '');
      if (String(node.getAttribute(name)) !== val) return false;
    }
  }

  var pseudo = sel.match(/::?([a-zA-Z-]+)/g) || [];
  for (var k = 0; k < pseudo.length; k++) {
    var p = pseudo[k].replace(/^::?/, '');
    if (p === 'first-of-type') continue;
    if (p === 'last-child') continue;
  }
  return true;
}

function Node(tagName) {
  this.tagName = String(tagName || 'div').toUpperCase();
  this.childNodes = [];
  this.attributes = Object.create(null);
  this.dataset = Object.create(null);
  this.listeners = Object.create(null);
  this.parentNode = null;
  this.style = new Proxy({}, { get: function (t, k) { return t[k] || ''; }, set: function (t, k, v) { t[k] = v; return true; } });
  this._text = '';
  this._html = '';
  var self = this;
  this.classList = {
    _set: Object.create(null),
    add: function () {
      for (var i = 0; i < arguments.length; i++) this._set[arguments[i]] = true;
      self._syncClass();
    },
    remove: function () {
      for (var i = 0; i < arguments.length; i++) delete this._set[arguments[i]];
      self._syncClass();
    },
    toggle: function (c, force) {
      var on = force === undefined ? !this._set[c] : !!force;
      if (on) this._set[c] = true; else delete this._set[c];
      self._syncClass();
      return on;
    },
    contains: function (c) { return !!this._set[c]; }
  };

  if (this.tagName === 'SELECT') {
    Object.defineProperty(this, 'value', {
      get: function () {
        if (this._selValue !== undefined) return this._selValue;
        var opts = this.childNodes.filter(function (c) { return c.tagName === 'OPTION'; });
        for (var oi = 0; oi < opts.length; oi++) {
          if (opts[oi].selected) return opts[oi].value != null ? opts[oi].value : (opts[oi].attributes.value || '');
        }
        return opts.length ? (opts[0].value != null ? opts[0].value : (opts[0].attributes.value || '')) : '';
      },
      set: function (v) {
        this._selValue = String(v == null ? '' : v);
        var opts = this.childNodes.filter(function (c) { return c.tagName === 'OPTION'; });
        for (var oi = 0; oi < opts.length; oi++) {
          var ov = opts[oi].value != null ? opts[oi].value : (opts[oi].attributes.value || '');
          opts[oi].selected = ov === this._selValue;
        }
      },
      configurable: true
    });
  }
}

Node.prototype._syncClass = function () {
  var names = Object.keys(this.classList._set);
  if (names.length) this.attributes['class'] = names.join(' ');
  else delete this.attributes['class'];
  if (this._className != null) this._className = names.join(' ');
};

Object.defineProperty(Node.prototype, 'className', {
  get: function () { return this.attributes['class'] || ''; },
  set: function (v) {
    this.classList._set = Object.create(null);
    String(v || '').split(/\s+/).filter(Boolean).forEach(function (c) { this.classList._set[c] = true; }, this);
    if (v) this.attributes['class'] = String(v); else delete this.attributes['class'];
  }
});

Object.defineProperty(Node.prototype, 'textContent', {
  get: function () {
    if (this._text) return this._text;
    return this.childNodes.map(function (c) { return c.textContent; }).join('');
  },
  set: function (v) {
    this._text = String(v == null ? '' : v);
    this.childNodes = [];
    this._html = '';
  }
});

Object.defineProperty(Node.prototype, 'innerHTML', {
  get: function () {
    if (this._html) return this._html;
    if (this._text) return this._text;
    return this.childNodes.map(function (c) {
      if (c.__isText) return c.data;
      var attrs = Object.keys(c.attributes).map(function (k) { return ' ' + k + '="' + c.attributes[k] + '"'; }).join('');
      var tag = c.tagName.toLowerCase();
      if (VOID_TAGS[tag]) return '<' + tag + attrs + '>';
      return '<' + tag + attrs + '>' + c.innerHTML + '</' + tag + '>';
    }).join('');
  },
  set: function (v) {
    this._html = String(v == null ? '' : v);
    this.childNodes = [];
    this._text = '';
  }
});

Node.prototype.appendChild = function (child) {
  if (child == null) throw new Error('appendChild(null) en <' + this.tagName.toLowerCase() + '>');
  child.parentNode = this;
  this.childNodes.push(child);
  return child;
};
Node.prototype.removeChild = function (child) {
  var i = this.childNodes.indexOf(child);
  if (i !== -1) this.childNodes.splice(i, 1);
  child.parentNode = null;
  return child;
};
Node.prototype.setAttribute = function (name, value) {
  this.attributes[name] = String(value);
  if (name === 'class') this.className = value;
  if (name === 'id') this.id = String(value);
  if (name.indexOf('data-') === 0) this.dataset[name.slice(5).replace(/-([a-z])/g, function (m, c) { return c.toUpperCase(); })] = String(value);
};
Node.prototype.getAttribute = function (name) {
  if (name === 'class') return this.attributes['class'] || null;
  return name in this.attributes ? this.attributes[name] : null;
};
Node.prototype.removeAttribute = function (name) { delete this.attributes[name]; };
Node.prototype.addEventListener = function (type, fn) {
  (this.listeners[type] = this.listeners[type] || []).push(fn);
};
Node.prototype.removeEventListener = function (type, fn) {
  var arr = this.listeners[type];
  if (!arr) return;
  var i = arr.indexOf(fn);
  if (i !== -1) arr.splice(i, 1);
};
/**
 * Despacha un evento y lo BURBUJEA hacia los ancestros, como el DOM real.
 * Sin el burbujeo, un clic en el texto de un enlace nunca llegaría al
 * manejador delegado en su contenedor y las pruebas darían falsos negativos.
 */
Node.prototype.dispatch = function (type, ev) {
  ev = ev || {};
  ev.type = type;
  ev.target = ev.target || this;
  ev.preventDefault = ev.preventDefault || function () { ev.defaultPrevented = true; };
  ev.stopPropagation = ev.stopPropagation || function () { ev.propagationStopped = true; };

  var nodo = this;
  while (nodo && !nodo.__isText) {
    var oyentes = (nodo.listeners && nodo.listeners[type]) || [];
    for (var i = 0; i < oyentes.length; i++) {
      oyentes[i].call(nodo, ev);
      if (ev.propagationStopped) return ev;
    }
    nodo = nodo.parentNode;
  }
  return ev;
};
Node.prototype.click = function () { return this.dispatch('click', {}); };

Node.prototype._walk = function (fn) {
  for (var i = 0; i < this.childNodes.length; i++) {
    var c = this.childNodes[i];
    if (c.__isText) continue;
    fn(c);
    c._walk(fn);
  }
};

Node.prototype.querySelectorAll = function (selector) {
  var out = [];
  var parts = String(selector).split(',').map(function (s) { return s.trim(); }).filter(Boolean);
  this._walk(function (node) {
    for (var i = 0; i < parts.length; i++) {
      // soporta descendencia "a b": valida solo el último componente
      var chain = parts[i].split(/\s+/).filter(Boolean);
      var last = chain[chain.length - 1];
      if (matchesSimple(node, last)) {
        if (chain.length === 1) { out.push(node); return; }
        // verifica que algún ancestro cumpla los componentes previos
        var ok = true;
        var ancestor = node.parentNode;
        for (var k = chain.length - 1; k > 0; k--) {
          var found = false;
          while (ancestor && !ancestor.__isText) {
            if (matchesSimple(ancestor, chain[k - 1])) { found = true; ancestor = ancestor.parentNode; break; }
            ancestor = ancestor.parentNode;
          }
          if (!found) { ok = false; break; }
        }
        if (ok) out.push(node);
        return;
      }
    }
  });
  return out;
};
Node.prototype.querySelector = function (selector) {
  var all = this.querySelectorAll(selector);
  return all.length ? all[0] : null;
};
Node.prototype.closest = function (selector) {
  var node = this;
  while (node && !node.__isText) {
    if (matchesSimple(node, selector)) return node;
    node = node.parentNode;
  }
  return null;
};
Node.prototype.scrollIntoView = function () { /* no-op */ };
/* <dialog>: solo lo mínimo para que el flujo de confirmación sea testeable */
Node.prototype.showModal = function () { this.open = true; this.setAttribute('open', ''); };
Node.prototype.close = function () { this.open = false; this.removeAttribute('open'); };
Node.prototype.focus = function () { /* no-op */ };
Node.prototype.contains = function (other) {
  var n = other;
  while (n) { if (n === this) return true; n = n.parentNode; }
  return false;
};

function TextNode(data) {
  this.__isText = true;
  this.data = String(data);
  this.parentNode = null;
}
Object.defineProperty(TextNode.prototype, 'textContent', {
  get: function () { return this.data; },
  set: function (v) { this.data = String(v); }
});
TextNode.prototype._walk = function () { };
/* Un nodo de texto no tiene tagName: los manejadores reales usan closest() */
TextNode.prototype.tagName = '#text';
TextNode.prototype.closest = function (selector) {
  var node = this.parentNode;
  while (node && !node.__isText) {
    if (matchesSimple(node, selector)) return node;
    node = node.parentNode;
  }
  return null;
};
TextNode.prototype.contains = function () { return false; };

function createDocument() {
  var doc = new Node('#document');
  doc.createElement = function (tag) { return new Node(tag); };
  doc.createTextNode = function (t) { return new TextNode(t); };
  doc.body = new Node('body');
  doc.documentElement = new Node('html');
  doc.readyState = 'complete';
  doc.listeners = Object.create(null);
  doc.addEventListener = Node.prototype.addEventListener;
  doc.removeEventListener = Node.prototype.removeEventListener;
  doc.dispatch = function (type, ev) {
    ev = ev || {};
    ev.type = type;
    ev.target = ev.target || doc;
    ev.preventDefault = ev.preventDefault || function () { ev.defaultPrevented = true; };
    ev.stopPropagation = ev.stopPropagation || function () { ev.propagationStopped = true; };
    (doc.listeners[type] || []).forEach(function (fn) { fn(ev); });
    return ev;
  };
  doc.getElementById = function (id) {
    var found = null;
    doc._walk(function (n) { if (!found && n.attributes.id === id) found = n; });
    return found;
  };
  var head = new Node('head');
  doc.head = head;
  doc.appendChild(head);
  doc.appendChild(doc.body);
  return doc;
}

module.exports = { createDocument: createDocument, Node: Node, TextNode: TextNode };
