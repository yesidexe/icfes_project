/* ==========================================================================
   test/contrast-audit.js — auditoría de contraste WCAG AA (Claro y Oscuro)
   y verificación de reglas :hover con color explícito.
   Ejecuta: node test/contrast-audit.js
   ========================================================================== */
'use strict';

const fs = require('fs');
const path = require('path');

const CSS = path.resolve(__dirname, '..', 'site', 'assets', 'css', 'styles.css');
const css = fs.readFileSync(CSS, 'utf8');

function hexToRgb(hex) {
  let h = hex.trim().replace('#', '');
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
}

function luminance([r, g, b]) {
  const a = [r, g, b].map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * a[0] + 0.7152 * a[1] + 0.0722 * a[2];
}

function contrast(fg, bg) {
  const l1 = luminance(hexToRgb(fg));
  const l2 = luminance(hexToRgb(bg));
  const [hi, lo] = l1 > l2 ? [l1, l2] : [l2, l1];
  return (hi + 0.05) / (lo + 0.05);
}

function extractTokens(blockRe) {
  const m = blockRe.exec(css);
  const out = {};
  if (!m) return out;
  m[1].replace(/(--[\w-]+)\s*:\s*([^;]+);/g, (_, name, val) => {
    out[name] = val.trim();
  });
  return out;
}

const lightTokens = extractTokens(/:root\s*\{([\s\S]*?)\}/);
const darkTokens = Object.assign({}, lightTokens, extractTokens(/\[data-theme="dark"\]\s*\{([\s\S]*?)\}/));

function resolve(color, tokens) {
  let c = String(color).trim();
  let guard = 0;
  while (c.startsWith('var(') && guard++ < 10) {
    const name = c.slice(4, -1).trim().split(',')[0].trim();
    c = tokens[name] !== undefined ? tokens[name] : c;
  }
  return c;
}

const PAIRS = [
  ['texto principal sobre tarjeta', 'var(--c-ink)', 'var(--c-surface)', 4.5],
  ['texto suave sobre tarjeta', 'var(--c-ink-soft)', 'var(--c-surface)', 4.5],
  ['texto tenue sobre tarjeta', 'var(--c-ink-faint)', 'var(--c-surface)', 4.5],
  ['texto sobre fondo de página', 'var(--c-ink)', 'var(--c-bg)', 4.5],
  ['texto tenue sobre fondo alterno', 'var(--c-ink-faint)', 'var(--c-surface-alt)', 4.5],
  ['botón primario', '#ffffff', 'var(--c-brand)', 4.5],
  ['botón acento', '#241a00', 'var(--c-accent)', 4.5],
  ['botón peligro', '#ffffff', '#b52020', 4.5],
  ['botón fantasma', 'var(--c-brand-600)', 'var(--c-surface)', 4.5],
  ['botón fantasma hover', 'var(--c-brand-600)', 'var(--c-brand-50)', 4.5],
  ['botón callado', 'var(--c-ink-soft)', 'var(--c-surface)', 4.5],
  ['botón callado hover', 'var(--c-ink)', 'var(--c-line-soft)', 4.5],
  ['opción normal', 'var(--c-ink)', 'var(--c-surface)', 4.5],
  ['opción hover / elegida', 'var(--c-ink)', 'var(--c-brand-50)', 4.5],
  ['opción correcta', 'var(--c-ink)', 'var(--c-ok-bg)', 4.5],
  ['opción incorrecta', 'var(--c-ink)', 'var(--c-bad-bg)', 4.5],
  ['concepto clave', 'var(--c-ink)', 'var(--c-accent-50)', 4.5],
  ['título concepto clave', 'var(--c-warn)', 'var(--c-accent-50)', 4.5],
  ['aviso informativo', 'var(--c-ink-soft)', 'var(--c-brand-50)', 4.5],
  ['aviso advertencia', 'var(--c-warn)', 'var(--c-warn-bg)', 4.5],
  ['aviso error', 'var(--c-bad)', 'var(--c-bad-bg)', 4.5],
  ['aviso correcto', 'var(--c-ok)', 'var(--c-ok-bg)', 4.5],
  ['badge genérica', 'var(--c-brand-600)', 'var(--c-brand-50)', 4.5],
  ['badge específica', 'var(--c-esp)', 'var(--c-esp-bg)', 4.5],
  ['badge tenue', 'var(--c-ink-faint)', 'var(--c-line-soft)', 4.5]
];

let fallos = 0;
let totalChecks = 0;

[['CLARO', lightTokens], ['OSCURO', darkTokens]].forEach(([label, tok]) => {
  console.log(`\nAuditoría de contraste — Tema ${label} (WCAG AA >= 4.5:1):\n`);
  PAIRS.forEach(([desc, fgRaw, bgRaw, min]) => {
    totalChecks++;
    const fg = resolve(fgRaw, tok);
    const bg = resolve(bgRaw, tok);
    const ratio = contrast(fg, bg);
    const ok = ratio >= min;
    if (!ok) fallos++;
    console.log(`  ${ok ? 'OK ' : 'BAJO'} ${ratio.toFixed(2).padStart(5)}:1  ${desc} (${fg} sobre ${bg})`);
  });
});

console.log('\nReglas :hover que cambian el fondo:\n');
const bloques = css.replace(/\/\*[\s\S]*?\*\//g, '').match(/[^{}]*\{[^}]*\}/g) || [];
let hoverSinColor = 0;
bloques.forEach((bloque) => {
  const sel = bloque.slice(0, bloque.indexOf('{')).trim();
  if (!sel.includes(':hover')) return;
  const cuerpo = bloque.slice(bloque.indexOf('{') + 1);
  if (!/(^|[;\s])background(-color)?\s*:/.test(cuerpo)) return;
  if (!/(^|[;\s])color\s*:/.test(cuerpo)) {
    console.log(`  !  ${sel} -> cambia fondo sin declarar color`);
    hoverSinColor++;
  }
});
if (!hoverSinColor) console.log('  OK  todas las reglas :hover que cambian fondo declaran color explícito');

console.log('\n' + '-'.repeat(62));
console.log(`Pares evaluados: ${totalChecks} | debajo de AA: ${fallos} | :hover sin color: ${hoverSinColor}`);
process.exitCode = fallos || hoverSinColor ? 1 : 0;
