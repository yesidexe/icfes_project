/* ==========================================================================
   test/layout-audit.js — auditoría estática del layout y del responsive.
   Ejecuta: node test/layout-audit.js
   ========================================================================== */
'use strict';

const fs = require('fs');
const path = require('path');

const SITE = path.resolve(__dirname, '..', 'site');
const css = fs.readFileSync(path.join(SITE, 'assets', 'css', 'styles.css'), 'utf8')
  .replace(/\/\*[\s\S]*?\*\//g, '');
const html = fs.readFileSync(path.join(SITE, 'index.html'), 'utf8');

let fallos = 0;
let avisos = 0;

function fail(msg) { fallos++; console.log('  ✘ ' + msg); }
function warn(msg) { avisos++; console.log('  ~ ' + msg); }
function ok(msg) { console.log('  ✔ ' + msg); }

console.log('\nAuditoría de layout y responsive\n');

if (/<meta[^>]+name=["']viewport["'][^>]+width=device-width/.test(html)) ok('viewport con width=device-width');
else fail('falta meta viewport');

if (/<html[^>]+lang=["']es["']/.test(html)) ok('idioma declarado (es)');
else warn('falta lang="es"');

const anchosFijos = [];
css.replace(/([^{}]+)\{([^}]*)\}/g, (m, sel, cuerpo) => {
  const w = /(?:^|[;\s])width\s*:\s*(\d+)px/.exec(cuerpo);
  if (w && !/max-width|min-width/.test(cuerpo)) {
    anchosFijos.push({ sel: sel.trim().split(/\s*,\s*/).pop(), px: parseInt(w[1], 10) });
  }
  return m;
});
const rigidos = anchosFijos.filter((a) => a.px > 320 && !/#|@media/.test(a.sel));
if (rigidos.length) rigidos.forEach((a) => fail(`width fijo ${a.px}px en ${a.sel}`));
else ok('ningún contenedor con ancho fijo > 320px');

const compactCss = css.replace(/\s+/g, ' ');
if (/img\s*\{[^}]*max-width\s*:\s*100%/.test(compactCss)) ok('imágenes con max-width: 100%');
else fail('falta img { max-width: 100% }');

if (/\.table-wrap\s*\{[^}]*overflow-x\s*:\s*auto/.test(compactCss)) ok('tablas con scroll horizontal (.table-wrap)');
else fail('falta overflow-x: auto en .table-wrap');

if (/\.stimulus\s+pre\s*\{[^}]*overflow-x\s*:\s*auto/.test(compactCss)) ok('bloques <pre> con scroll horizontal');
else warn('bloques <pre> sin overflow-x: auto');

const queries = (css.match(/@media[^{]+/g) || []).map((q) => q.trim());
if (queries.some((q) => /max-width:\s*(8\d\d|9\d\d|10\d\d)px/.test(q))) ok('quiebre para tablet/mediano');
else fail('falta quiebre para tablet');
if (queries.some((q) => /max-width:\s*(4\d\d|5\d\d|6\d\d)px/.test(q))) ok('quiebre para móvil');
else fail('falta quiebre para móvil');
if (queries.some((q) => /prefers-reduced-motion/.test(q))) ok('respeta prefers-reduced-motion');
else warn('falta prefers-reduced-motion');
if (queries.some((q) => /@media\s+print/.test(q))) ok('tiene estilos de impresión');
else warn('faltan estilos de impresión');

const gridCols = (css.match(/grid-template-columns\s*:\s*[^;]+/g) || []);
const nonMinmax = gridCols.filter((g) => !/minmax\(/.test(g) && !/1fr/.test(g));
if (!nonMinmax.length) ok('rejillas responsivas sin desbordamiento');
else warn('rejillas fijas: ' + nonMinmax.join(' | '));

if (/\.topnav--mobile\[hidden\]\s*\{\s*display:\s*none/.test(compactCss)) ok('[hidden] oculta correctamente .topnav--mobile');
else fail('.topnav--mobile[hidden] no fuerza display: none');

if (/focus-visible/.test(css)) ok('estados de foco visibles (:focus-visible)');
else fail('falta :focus-visible');

console.log('\n' + '-'.repeat(62));
console.log(`Fallos: ${fallos} | advertencias: ${avisos}`);
process.exitCode = fallos ? 1 : 0;
