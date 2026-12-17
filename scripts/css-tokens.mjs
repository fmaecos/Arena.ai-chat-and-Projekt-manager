#!/usr/bin/env node
// Erzeugt Design-Tokens aus dem aktuellen CSS und stellt das CSS auf var(--token) um.
//
// Ablauf:
//   1. Alle Hex-Farben aus styles.css und archive-agent.css sammeln.
//   2. Jede Farbe bekommt einen Namen: aus design-tokens.mjs, sonst automatisch aus
//      Familie + Helligkeit (damit sofort jeder Wert einen lesbaren Namen hat).
//   3. Das CSS wird ersetzt; jede Farbe wird auf ihren eigenen Token gemappt, damit sich
//      die Optik nicht aendert.
//   4. Verifikation: gleiche Anzahl Farbauftritte, keine Farbe ohne Token, Masken unberuehrt.
//
// Aufruf:
//   node scripts/css-tokens.mjs            -> Vorschau, schreibt nichts
//   node scripts/css-tokens.mjs --write    -> schreibt die Dateien
//   node scripts/css-tokens.mjs --check    -> Exit 1, wenn Token und CSS auseinanderlaufen
import { readFileSync, writeFileSync, copyFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { CORE_TOKENS, SEMANTIC_TOKENS } from './design-tokens.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const FILES = ['src/styles.css', 'src/views/archive-agent.css'];
const BLOCK_START = '/* === Design-Tokens === */';
const BLOCK_END = '/* === Ende Design-Tokens === */';

const args = new Set(process.argv.slice(2));
const mode = args.has('--write') ? 'write' : args.has('--check') ? 'check' : 'preview';

const hexToRgb = (value) => {
  let hex = value.replace('#', '');
  if (hex.length === 3) hex = [...hex].map((c) => c + c).join('');
  return [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));
};
const channels = (rgb) => rgb.map((v) => v / 255);
const hsl = (rgb) => {
  const [r, g, b] = channels(rgb);
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  if (!d) return { h: 0, s: 0, l };
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h;
  if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
  else if (max === g) h = ((b - r) / d + 2) / 6;
  else h = ((r - g) / d + 4) / 6;
  return { h: h * 360, s, l };
};

// Eine sprechende Familie aus dem Farbton ableiten.
const luminance = (rgb) => {
  const [r, g, b] = rgb.map((v) => { const n = v / 255; return n <= 0.03928 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

// Fasst die Oberflaeche in wenige, sprechende Familien.
//
// Befund aus dem echten CSS: Die UI-Flaechen und -Linien liegen fast alle bei Farbton ~247°
// mit niedriger Saettigung (0.12–0.22). Das ist ein violettstichiges Grau, keine
// Violett-Palette. Echte Akzentfarben haben Saettigung > 0.35.
// Ohne diese Unterscheidung heisst fast jede Farbe "violet", was beim Theme-Bauen nichts hilft.
function family(rgb) {
  const { h, s } = hsl(rgb);
  if (s < 0.10) return 'grey';
  if (s < 0.35) {
    // Gedaempft: nach Farbton benennen, aber als eigene Familie, damit Flaechen von
    // leuchtenden Akzenten unterscheidbar bleiben.
    if (h >= 230 && h < 290) return 'slate';
    if (h >= 190 && h < 230) return 'blue-grey';
    if (h < 60 || h >= 330) return 'warm-grey';
    return 'slate';
  }
  if (h >= 225 && h < 275) return 'violet';
  if (h >= 275 && h < 330) return 'magenta';
  if (h >= 330 || h < 15) return 'rose';
  if (h >= 15 && h < 50) return 'amber';
  if (h >= 50 && h < 160) return 'green';
  if (h >= 160 && h < 200) return 'teal';
  if (h >= 200 && h < 225) return 'blue';
  return 'slate';
}
const shadeName = (l) => {
  const steps = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950, 990];
  const index = Math.min(steps.length - 1, Math.round(l * (steps.length - 1)));
  return steps[index];
};

// Hex-Farben in CSS-Token-Notation: 8, 6 und 3/4 Stellen. Die laengste Variante gewinnt,
// sonst wuerde #58d6a455 als #58d6a4 gelesen und das Alpha-Kuerzel ginge verloren.
const HEX = /#([0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})(?![0-9a-fA-F])/g;

function collectColors(css) {
  const found = new Map();
  for (const match of css.matchAll(HEX)) {
    // Laenge inklusive '#': 4 = dreistellig, 5 = vierstellig, 7 = sechsstellig, 9 = achtstellig.
    // Vierstellige Werte (#0008, #fff2) sind hier Alpha-Formen; dreistellige sind Kurzformen.
    const raw = match[0].toLowerCase();
    if (raw.length === 5) { found.set(raw, (found.get(raw) || 0) + 1); continue; }
    found.set(expandHex(raw), (found.get(expandHex(raw)) || 0) + 1);
  }
  return found;
}

// 8-stellige Werte (rrggbbaa) sind immer Overlays; sie brauchen einen Alpha-spezifischen Namen.
function tokenNameFor(hex, usedNames) {
  const base = TOKENS.filter((token) => token.value.toLowerCase() === hex.toLowerCase());
  if (base.length) {
    for (const token of base) {
      if (!usedNames.has(token.name)) return token.name;
    }
    // Derselbe Wert wird mehrfach benoetigt: Variante mit Ziffer.
    let suffix = 2;
    while (usedNames.has(`${base[0].name}-${suffix}`)) suffix++;
    return `${base[0].name}-${suffix}`;
  }
  return null;
}

// Roh-Tokens: nach Familie gruppiert und INNERHALB der Familie nach Helligkeit sortiert
// (dunkel -> hell). Dadurch ist die Nummer beim naechsten Lauf stabil und sagt etwas aus:
// --slate-05 ist dunkler als --slate-40.
function buildTokenList(allValues) {
  const tokens = CORE_TOKENS.map((token) => ({ ...token }));
  const usedNames = new Set(tokens.map((token) => token.name));
  const covered = new Map();
  for (const token of tokens) covered.set(token.value.toLowerCase(), token);

  for (const token of SEMANTIC_TOKENS) {
    const key = token.value.toLowerCase();
    if (!allValues.has(key) || covered.has(key)) continue;
    tokens.push({ ...token });
    usedNames.add(token.name);
    covered.set(key, token);
  }

  // Restliche 6-stellige Farben nach Familie und Helligkeit einsortieren.
  const families = new Map();
  for (const value of allValues.keys()) {
    if (value.length !== 7 || covered.has(value)) continue;
    const rgb = hexToRgb(value);
    const fam = family(rgb);
    if (!families.has(fam)) families.set(fam, []);
    families.get(fam).push({ value, lum: luminance(rgb) });
  }
  for (const [fam, entries] of [...families].sort((a, b) => a[0].localeCompare(b[0]))) {
    entries.sort((a, b) => a.lum - b.lum);
    entries.forEach((entry, index) => {
      const step = String(index + 1).padStart(2, '0');
      const token = { name: `${fam}-${step}`, value: entry.value, group: fam };
      tokens.push(token);
      covered.set(entry.value, token);
    });
  }

  // Alpha-Varianten zuletzt, Name von der Basisfarbe.
  // ACHTUNG: #0008 und #0005 sind Maskenwerte (Alpha als Maskierung), keine Farben.
  // Sie duerfen kein Token bekommen, weil sie sonst auf andere Werte abfarben.
  const MASK_VALUES = new Set(['#0008', '#0005']);
  for (const value of allValues.keys()) {
    if (value.length === 7 || covered.has(value)) continue;
    if (MASK_VALUES.has(value)) continue;
    const base = covered.get(value.slice(0, 7));
    const baseName = base ? base.name : 'overlay';
    const token = { name: `${baseName}-a${value.slice(7)}`, value, group: base?.group || 'overlay' };
    tokens.push(token);
    covered.set(value, token);
  }
  return tokens;
}

function renderTokenBlock(tokens) {
  const groups = new Map();
  for (const token of tokens) {
    if (!groups.has(token.group)) groups.set(token.group, []);
    groups.get(token.group).push(token);
  }
  const lines = ['/* === Design-Tokens === */',
    '/* Erzeugt von scripts/css-tokens.mjs aus dem bestehenden CSS.',
    '   Jeder Wert entspricht exakt der vorher hart kodierten Farbe.',
    '   Aenderungen hier werden beim naechsten --write ueberschrieben. */',
    ':root{'];
  for (const [group, entries] of groups) {
    lines.push(`  /* ${group} */`);
    for (const token of entries) lines.push(`  --${token.name}:${token.value};`);
  }
  lines.push('}', BLOCK_END);
  return lines.join('\n');
}


// --- Formatierung ----------------------------------------------------------
// Minifiziertes CSS wird lesbar gemacht: ein Selektor pro Zeile, eine Deklaration pro Zeile.
// Bewusst konservativ — nur Umbrueche und Einrueckung, keine Umsortierung, damit der Diff
// zeigt, was sich inhaltlich aendert. Klammern und Anführungszeichen werden respektiert,
// damit Kommas in gradient(...) nicht umbrechen.
export function formatCss(css) {
  let out = '';
  let depth = 0;
  let parens = 0;
  let inString = null;
  let i = 0;
  const indent = () => '  '.repeat(depth);
  while (i < css.length) {
    const ch = css[i];
    if (inString) {
      out += ch;
      if (ch === inString && css[i - 1] !== '\\') inString = null;
      i++;
      continue;
    }
    if (ch === '"' || ch === "'") { inString = ch; out += ch; i++; continue; }
    if (ch === '/' && css[i + 1] === '*') {
      const end = css.indexOf('*/', i);
      out += `${indent()}${css.slice(i, end + 2)}\n`;
      i = end + 2;
      continue;
    }
    if (ch === '(') { parens++; out += ch; i++; continue; }
    if (ch === ')') { parens--; out += ch; i++; continue; }
    if (ch === '{') { out += ' {\n'; depth++; out += indent(); i++; continue; }
    if (ch === '}') { out = out.replace(/\s+$/, ''); out += `\n${'  '.repeat(--depth)}}\n`; i++; continue; }
    if (ch === ';') { out += ';\n' + indent(); i++; continue; }
    if (ch === ',' && depth === 1 && parens === 0) { out += ',\n' + indent(); i++; continue; }
    out += ch;
    i++;
  }
  return out.replace(/\n{3,}/g, '\n\n').replace(/[ \t]+\n/g, '\n').trimEnd() + '\n';
}

const COLOR_PROPS = /^(color|background|background-color|background-image|border|border-color|border-top|border-bottom|border-left|border-right|border-top-color|border-bottom-color|border-left-color|border-right-color|outline|outline-color|box-shadow|text-decoration-color|accent-color|caret-color|fill|stroke|scrollbar-color|column-rule|column-rule-color)$/;
const isGradientProp = (prop) => /gradient/i.test(prop);

function transform(css, tokens) {
  const lookup = new Map();
  // Laengste Werte zuerst, damit #rrggbbaa vor #rrggbb trifft.
  for (const token of [...tokens].sort((a, b) => b.value.length - a.value.length)) {
    const key = token.value.toLowerCase();
    if (!lookup.has(key)) lookup.set(key, []);
    lookup.get(key).push(token);
    // Kurzformen (#fff) auf denselben Eintrag zeigen lassen wie die Langform (#ffffff).
    const short = /^#([0-9a-f])\1([0-9a-f])\2([0-9a-f])\3$/.exec(key);
    if (short) {
      const alias = `#${key[1]}${key[3]}${key[5]}`;
      if (!lookup.has(alias)) lookup.set(alias, []);
      lookup.get(alias).push(token);
    }
  }
  const stats = { replaced: 0, missed: new Map(), maskSkipped: 0 };
  const output = css.replace(/([^{}]+)\{([^{}]*)\}/g, (block, selector, body) => {
    const newBody = body.replace(/([a-zA-Z-]+)\s*:\s*([^;}]+)/g, (declaration, property, value) => {
      const prop = property.toLowerCase();
      if (/mask/.test(prop)) {
        if (/#[0-9a-fA-F]{3,8}/.test(value)) stats.maskSkipped++;
        return declaration;
      }
      if (!COLOR_PROPS.test(prop) && !isGradientProp(prop)) return declaration;
      const replaced = value.replace(HEX, (raw) => {
        const candidates = lookup.get(raw.toLowerCase());
        if (!candidates || !candidates.length) {
          stats.missed.set(raw.toLowerCase(), (stats.missed.get(raw.toLowerCase()) || 0) + 1);
          return raw;
        }
        const chosen = candidates.find((token) => !token.properties || token.properties.includes(prop)) || candidates[0];
        stats.replaced++;
        return `var(--${chosen.name})`;
      });
      return `${property}:${replaced}`;
    });
    return `${selector}{${newBody}}`;
  });
  return { output, stats };
}

// --- Hauptlauf -------------------------------------------------------------
// Idempotent: Die Quelle ist immer das Original. Existiert ein Backup, lesen wir daraus,
// damit ein zweiter Lauf nicht die bereits ersetzten var() als Eingabe nimmt.
// #fff -> #ffffff: sonst kollidiert die Kurzform mit 4-stelligen Werten wie #0008.
// '#fff' -> '#ffffff'. Nur dreistellige Werte (Laenge 4 inkl. '#').
const expandHex = (value) => value.length === 4
  ? `#${value[1]}${value[1]}${value[2]}${value[2]}${value[3]}${value[3]}`
  : value;

const sourceOf = (file) => {
  const backup = `${root}${file}.bak`;
  return readFileSync(existsSync(backup) ? backup : `${root}${file}`, 'utf8');
};
const texts = Object.fromEntries(FILES.map((file) => [file, sourceOf(file)]));
const allValues = new Map();
for (const [file, css] of Object.entries(texts)) {
  for (const [key, count] of collectColors(css)) allValues.set(key, (allValues.get(key) || 0) + count);
}

const tokens = buildTokenList(allValues);
const block = renderTokenBlock(tokens);
const results = {};
let failed = false;
// Zaehlt Hex-Werte, die in FARB-Properties stehen. Masken werden uebersprungen, weil dort
// Alpha als Maskierung wirkt und bewusst nicht umgestellt wird.
function colorValuesOnly(css) {
  let count = 0;
  for (const block of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    for (const decl of block[2].matchAll(/([a-zA-Z-]+)\s*:\s*([^;}]+)/g)) {
      const prop = decl[1].toLowerCase();
      if (/mask/.test(prop)) continue;
      if (!COLOR_PROPS.test(prop) && !isGradientProp(prop)) continue;
      count += (decl[2].match(/#[0-9a-fA-F]{3,8}/g) || []).length;
    }
  }
  return count;
}

for (const [file, css] of Object.entries(texts)) {
  const { output, stats } = transform(css, tokens);
  results[file] = { output, stats };
  const before = colorValuesOnly(css);
  const after = colorValuesOnly(output);
  console.log(`${file}`);
  console.log(`  Farbwerte vorher: ${before} | nachher: ${after} | ersetzt: ${stats.replaced}`);
  if (stats.missed.size) {
    failed = true;
    console.log(`  NICHT ZUGEORDNET (${stats.missed.size}):`);
    for (const [value, count] of stats.missed) console.log(`    ${value} (${count}x)`);
  }
  if (after > 0) { failed = true; console.log(`  FEHLER: ${after} Farbwerte ohne Token.`); }
}

console.log(`\nTokens gesamt: ${tokens.length}`);
const byGroup = {};
for (const token of tokens) byGroup[token.group] = (byGroup[token.group] || 0) + 1;
console.log('Nach Gruppe:', Object.entries(byGroup).map(([g, n]) => `${g}=${n}`).join(' '));

if (mode === 'check' && failed) {
  console.error('\nPruefung fehlgeschlagen: es gibt Farben ohne Token.');
  process.exit(1);
}
if (mode === 'write') {
  if (failed) {
    console.error('\nAbbruch: nicht alle Farben liessen sich zuordnen. Nichts geschrieben.');
    process.exit(1);
  }
  for (const [file, { output }] of Object.entries(results)) {
    const css = texts[file];
    if (!existsSync(`${root}${file}.bak`)) copyFileSync(`${root}${file}`, `${root}${file}.bak`);
    // Alten Token-Block entfernen, neuen oben einsetzen.
    const cleaned = output.replace(new RegExp(`${BLOCK_START}[\\s\\S]*?${BLOCK_END}\\s*`, 'g'), '');
    writeFileSync(`${root}${file}`, `${block}\n\n${formatCss(cleaned)}`);
    console.log(`geschrieben: ${file} (Backup: ${file}.bak)`);
  }
}
if (mode === 'preview') console.log('\nVorschau — nichts geschrieben. Mit --write anwenden.');
