#!/usr/bin/env node
// Legt Farbtokens zusammen, deren Abstand unter einer Schwelle liegt.
//
//   node scripts/palette-merge.mjs                    Vorschau (aendert nichts)
//   node scripts/palette-merge.mjs --threshold=3      mit anderer Schwelle
//   node scripts/palette-merge.mjs --write            anwenden (legt .bak an)
//   node scripts/palette-merge.mjs --revert           aus .bak zuruecknehmen
//
// Abstand gemessen als deltaE im CIE-Lab-Raum: unter 2 sieht niemand einen
// Unterschied, ab etwa 5 wird er sichtbar.
//
// Die 16 CORE-Tokens und die 11 SEMANTIK-Tokens bleiben unangetastet. Nur die
// Roh-Familien (slate, violet, rose, ...) werden gruppiert. Alpha-Werte
// (8-stelliger Hex) bleiben ebenfalls stehen, weil dort die Deckkraft
// mitentscheidet und ein LAB-Vergleich auf den RGB-Anteil allein irrefuehrt.

import { readFileSync, writeFileSync, existsSync, unlinkSync, copyFileSync } from 'node:fs';
import { CORE_TOKENS, SEMANTIC_TOKENS } from './design-tokens.mjs';

const FILES = ['src/styles.css', 'src/views/archive-agent.css'];

// --- Farbraum ---------------------------------------------------------------

export function hexToLab(hex) {
  const clean = hex.replace('#', '');
  const full = clean.length === 3 ? [...clean].map((c) => c + c).join('') : clean;
  const [r, g, b] = [0, 2, 4]
    .map((i) => parseInt(full.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));

  let x = (r * 0.4124564 + g * 0.3575761 + b * 0.1804375) / 0.95047;
  const y = r * 0.2126729 + g * 0.7151522 + b * 0.072175;
  let z = (r * 0.0193339 + g * 0.119192 + b * 0.9503041) / 1.08883;

  const f = (v) => (v > 0.008856 ? Math.cbrt(v) : 7.787 * v + 16 / 116);
  x = f(x);
  z = f(z);
  const fy = f(y);
  return [116 * fy - 16, 500 * (x - fy), 200 * (fy - z)];
}

export function deltaE(a, b) {
  const p = hexToLab(a);
  const q = hexToLab(b);
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
}

// --- Tokens lesen -----------------------------------------------------------

const BLOCK_START = '/* === Design-Tokens === */';
const BLOCK_END = '/* === Ende Design-Tokens === */';

// Bewusst String-Suche statt Regex: die Kommentar-Marker enthalten Zeichen, die
// in einem Muster leicht falsch escapt werden, und ein Fehlschlag faellt dann
// erst beim Schreiben auf.
export function findBlock(css) {
  const start = css.indexOf(BLOCK_START);
  if (start < 0) return null;
  const end = css.indexOf(BLOCK_END, start);
  if (end < 0) return null;
  return { start, end, text: css.slice(start, end + BLOCK_END.length) };
}

export function readTokens(file) {
  const css = readFileSync(file, 'utf8');
  const block = findBlock(css);
  if (!block) throw new Error(`${file}: kein Token-Block gefunden`);

  const tokens = [];
  for (const m of block.text.matchAll(/--([a-z0-9-]+):(#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8}))(?![0-9a-f])/gi)) {
    const raw = m[2].toLowerCase();
    const digits = raw.length - 1;
    const value = digits === 3 || digits === 4 ? '#' + [...raw.slice(1)].map((c) => c + c).join('') : raw;
    tokens.push({ name: m[1], raw, value });
  }
  return tokens;
}

// Wie oft ein Token im Rest der Datei benutzt wird (Platzierung im Token-Block
// haengt nicht daran, aber die Wahl des Ankers soll die meistgenutzte Farbe sein).
// Zaehlt ueber alle Dateien gemeinsam: sonst wuerde dasselbe Token in jeder
// Datei verschieden oft gewichtet, die Anker fielen unterschiedlich aus und die
// beiden Token-Bloecke liefen auseinander.
export function usageCounts(files) {
  const list = Array.isArray(files) ? files : [files];
  const counts = new Map();
  for (const file of list) {
    const all = readFileSync(file, 'utf8');
    const b = findBlock(all);
    const body = b ? all.replace(b.text, '') : all;
    for (const m of body.matchAll(/var\(--([a-z0-9-]+)\)/g)) counts.set(m[1], (counts.get(m[1]) || 0) + 1);
  }
  return counts;
}

// --- Gruppieren -------------------------------------------------------------

export const PROTECTED = new Set([
  ...CORE_TOKENS.map((t) => t.name),
  ...SEMANTIC_TOKENS.map((t) => t.name),
]);

// 6-stellig = sichtbare Farbe. 8-stellig = Alpha, 4-stellige Kurzform mit Alpha
// (#fff2) wird vorher auf 8 Stellen gebracht und faellt hier ebenfalls raus.
const isOpaque = (value) => value.length === 7;

export function cluster(tokens, counts, threshold) {
  const fixed = tokens.filter((t) => PROTECTED.has(t.name) || !isOpaque(t.value));
  const movable = tokens.filter((t) => !PROTECTED.has(t.name) && isOpaque(t.value));

  // Meistgenutzte Farbe zuerst: sie wird der Anker ihrer Gruppe.
  const sorted = [...movable].sort((a, b) => (counts.get(b.name) || 0) - (counts.get(a.name) || 0));

  const groups = [];
  for (const token of sorted) {
    let best = null;
    let bestD = Infinity;
    for (const g of groups) {
      const d = deltaE(token.value, g.hex);
      if (d < bestD) {
        bestD = d;
        best = g;
      }
    }
    if (best && bestD <= threshold) best.members.push(token);
    else groups.push({ hex: token.value, anchor: token.name, members: [token] });
  }
  return { fixed, movable, groups };
}

// --- Vorschau ---------------------------------------------------------------

// Die Gruppen werden einmal ueber die Referenzdatei gebildet und danach auf
// alle Dateien angewendet. So bekommt dasselbe Token ueberall dieselbe Farbe.
export function buildGroups(referenceFile, threshold, files = FILES) {
  // Immer gegen den unveraenderten Stand clustern. Sonst wuerde ein zweiter
  // Lauf die bereits gesetzten var()-Aliase als "schon zusammengelegt" lesen
  // und die eigentlichen Farben stehen lassen.
  const source = existsSync(`${referenceFile}.bak`) ? `${referenceFile}.bak` : referenceFile;
  const tokens = readTokens(source);
  const counts = usageCounts(files);
  return cluster(tokens, counts, threshold);
}

export function summarise(file, threshold, files = FILES) {
  const tokens = readTokens(file);
  const { fixed, movable, groups } = buildGroups(files[0], threshold, files);

  let merged = 0;
  let maxDeviation = 0;
  let worst = null;
  for (const g of groups) {
    if (g.members.length > 1) merged += g.members.length - 1;
    for (const m of g.members) {
      const d = deltaE(m.value, g.hex);
      if (d > maxDeviation) {
        maxDeviation = d;
        worst = [m.name, m.value, g.hex];
      }
    }
  }

  return {
    file,
    tokens: tokens.length,
    fixed: fixed.length,
    movable: movable.length,
    groups: groups.length,
    distinctColors: new Set([...fixed.map((f) => f.value), ...groups.map((g) => g.hex)]).size,
    merged,
    maxDeviation,
    worst,
    list: groups,
  };
}

// --- Anwenden ---------------------------------------------------------------

export function applyThreshold(file, threshold, files = FILES) {
  const { groups } = buildGroups(files[0], threshold, files);

  // Hex -> Ziel-Hex. Anker mappt auf sich selbst.
  const map = new Map();
  for (const g of groups) for (const m of g.members) map.set(m.value, g.hex);
  // Anker-Name je Ziel, damit mehrfach belegte Tokens auf denselben Namen zeigen.
  const anchorOf = new Map();
  for (const g of groups) anchorOf.set(g.hex, g.anchor);

  const css = readFileSync(file, 'utf8');
  const block = findBlock(css).text;

  const rewritten = block.replace(
    /--([a-z0-9-]+):(#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8}))(?![0-9a-f])/gi,
    (whole, name, raw) => {
      const target = map.get(raw.toLowerCase());
      if (!target) return whole;
      // Zweitbelegte Tokens zeigen per var() auf den Anker: die Palette ist
      // damit im Token-Block ablesbar, ohne dass eine Farbe doppelt dasteht.
      if (target !== raw.toLowerCase()) return `--${name}:var(--${anchorOf.get(target)})`;
      return `--${name}:${target}`;
    },
  );

  if (!existsSync(`${file}.bak`)) copyFileSync(file, `${file}.bak`);
  writeFileSync(file, css.replace(block, rewritten));
  return { file, changed: rewritten !== block };
}

export function revert(file) {
  if (!existsSync(`${file}.bak`)) return { file, reverted: false };
  copyFileSync(`${file}.bak`, file);
  unlinkSync(`${file}.bak`);
  return { file, reverted: true };
}

// --- CLI --------------------------------------------------------------------

const isMain = process.argv[1]?.endsWith('palette-merge.mjs');
if (isMain) {
  const args = process.argv.slice(2);
  const write = args.includes('--write');
  const revertMode = args.includes('--revert');
  const threshold = Number((args.find((a) => a.startsWith('--threshold=')) || '--threshold=2').split('=')[1]);

  if (revertMode) {
    for (const file of FILES) {
      const r = revert(file);
      console.log(r.reverted ? `zurueckgenommen: ${r.file}` : `kein .bak vorhanden: ${r.file}`);
    }
    process.exit(0);
  }

  console.log(`Schwelle: deltaE <= ${threshold}\n`);

  for (const file of FILES) {
    const s = summarise(file, threshold);
    console.log(s.file);
    console.log(`  Tokens          ${s.tokens}`);
    console.log(`  unangetastet    ${s.fixed}  (CORE, SEMANTIK, Alpha)`);
    console.log(`  gruppierbar     ${s.movable} -> ${s.groups} Gruppen`);
    console.log(`  Farben sichtbar ${s.distinctColors}  (vorher ${s.fixed + s.movable})`);
    console.log(`  groesste Abw.   deltaE ${s.maxDeviation.toFixed(2)}${s.worst ? `  (--${s.worst[0]} ${s.worst[1]} -> ${s.worst[2]})` : ''}`);
    if (write) {
      const r = applyThreshold(file, threshold);
      console.log(`  ${r.changed ? 'angewendet, Sicherung als .bak' : 'unveraendert'}`);
    }
    console.log();
  }

  if (!write) console.log('Vorschau. Mit --write anwenden, mit --revert zuruecknehmen.');
}
