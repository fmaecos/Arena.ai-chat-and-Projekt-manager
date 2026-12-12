#!/usr/bin/env node
// Prueft eine Zusammenlegung gegen den Stand davor.
//
//   node scripts/palette-verify.mjs            vergleicht Datei gegen .bak
//   node scripts/palette-verify.mjs --threshold=2   erlaubte Abweichung
//
// Geprueft wird der *effektive* Wert: zeigt ein Token per var() auf ein anderes,
// wird die Kette bis zum Hex aufgeloest. Sonst wuerde ein Alias als "anders"
// zaehlen, obwohl am Ende dieselbe Farbe herauskommt.
//
// Meldet ausserdem, wenn CORE- oder SEMANTIK-Tokens sich veraendert haetten:
// die duerfen sich nicht bewegen.

import { readFileSync, existsSync } from 'node:fs';
import { CORE_TOKENS, SEMANTIC_TOKENS } from './design-tokens.mjs';
import { findBlock, deltaE, hexToLab } from './palette-merge.mjs';

const FILES = ['src/styles.css', 'src/views/archive-agent.css'];
const PROTECTED = new Set([...CORE_TOKENS.map((t) => t.name), ...SEMANTIC_TOKENS.map((t) => t.name)]);

// Laengste Form zuerst, plus Lookahead. Sonst wuerde #8658ed31 als #8658
// gelesen, weil die kuerzere Alternative vorher greift.
const DECL = /--([a-z0-9-]+):(#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{4}|[0-9a-f]{3})(?![0-9a-f])|var\(--[a-z0-9-]+\))/gi;

function expand(raw) {
  const v = raw.toLowerCase();
  const digits = v.length - 1;
  return digits === 3 || digits === 4 ? '#' + [...v.slice(1)].map((c) => c + c).join('') : v;
}

// Token-Name -> Rohwert (Hex oder var-Referenz)
function readDecls(css) {
  const block = findBlock(css);
  if (!block) throw new Error('kein Token-Block');
  const decls = new Map();
  for (const m of block.text.matchAll(DECL)) decls.set(m[1], m[2]);
  return decls;
}

// Token-Name -> effektiver Hex-Wert, var()-Ketten aufgeloest
function resolveAll(decls) {
  const out = new Map();
  const walk = (name, seen = new Set()) => {
    if (out.has(name)) return out.get(name);
    const raw = decls.get(name);
    if (!raw) return null;
    if (raw.startsWith('#')) {
      const value = expand(raw);
      out.set(name, value);
      return value;
    }
    const ref = raw.match(/var\(--([a-z0-9-]+)\)/i)[1];
    if (seen.has(ref)) throw new Error(`Zirkelbezug: --${name} -> --${ref}`);
    seen.add(name);
    const value = walk(ref, seen);
    out.set(name, value);
    return value;
  };
  for (const name of decls.keys()) walk(name);
  return out;
}

const isMain = process.argv[1]?.endsWith('palette-verify.mjs');
if (isMain) {
  const args = process.argv.slice(2);
  const threshold = Number((args.find((a) => a.startsWith('--threshold=')) || '--threshold=2').split('=')[1]);

  let problems = 0;
  const fail = (msg) => {
    console.log(`  FEHLER  ${msg}`);
    problems++;
  };

  // --- 1. Beide Dateien muessen denselben Token-Block haben ------------------
  console.log('1) Token-Bloecke');
  const blocks = FILES.map((f) => findBlock(readFileSync(f, 'utf8'))?.text);
  if (blocks.some((b) => !b)) fail('Token-Block fehlt');
  else if (blocks[0] !== blocks[1]) fail('styles.css und archive-agent.css haben unterschiedliche Token');
  else console.log('  OK      beide Dateien teilen denselben Token-Block');

  // --- 2. Effektive Werte gegen den Stand davor ------------------------------
  console.log('\n2) Effektive Werte gegen .bak');
  for (const file of FILES) {
    const bak = `${file}.bak`;
    if (!existsSync(bak)) {
      console.log(`  HINWEIS ${file}: keine .bak, Vergleich uebersprungen`);
      continue;
    }

    const before = resolveAll(readDecls(readFileSync(bak, 'utf8')));
    const after = resolveAll(readDecls(readFileSync(file, 'utf8')));

    if (before.size !== after.size) fail(`${file}: ${before.size} Tokens vorher, ${after.size} nachher`);

    let changed = 0;
    let maxD = 0;
    let maxName = null;
    for (const [name, oldValue] of before) {
      const newValue = after.get(name);
      if (!newValue) {
        fail(`--${name} fehlt nachher`);
        continue;
      }
      if (oldValue === newValue) continue;

      // Alpha-Werte: nur vergleichen, wenn beide deckend sind. Ein LAB-Abstand
      // ueber unterschiedliche Deckkraft hinweg waere nicht aussagekraeftig.
      if (oldValue.length !== 7 || newValue.length !== 7) {
        fail(`--${name}: ${oldValue} -> ${newValue} (Alpha verschoben)`);
        continue;
      }

      const d = deltaE(oldValue, newValue);
      changed++;
      if (d > maxD) {
        maxD = d;
        maxName = name;
      }
      if (d > threshold + 0.01) fail(`--${name}: deltaE ${d.toFixed(2)} ueber der Schwelle ${threshold}`);
    }

    const verdict = maxD <= threshold + 0.01 ? 'OK' : 'UEBER SCHWELLE';
    console.log(`  ${verdict.padEnd(14)}${file}`);
    console.log(`  ${' '.repeat(14)}${changed} von ${before.size} Tokens verschoben, groesste Abweichung deltaE ${maxD.toFixed(2)}${maxName ? ` (--${maxName})` : ''}`);
  }

  // --- 3. CORE und SEMANTIK unveraendert -------------------------------------
  console.log('\n3) CORE und SEMANTIK unangetastet');
  for (const file of FILES) {
    const bak = `${file}.bak`;
    if (!existsSync(bak)) continue;
    const before = resolveAll(readDecls(readFileSync(bak, 'utf8')));
    const after = resolveAll(readDecls(readFileSync(file, 'utf8')));
    let moved = 0;
    for (const name of PROTECTED) {
      if (!before.has(name)) continue;
      if (before.get(name) !== after.get(name)) {
        fail(`--${name}: ${before.get(name)} -> ${after.get(name)} ist geschuetzt`);
        moved++;
      }
    }
    if (!moved) console.log(`  OK      ${file}: ${PROTECTED.size} geschuetzte Tokens unveraendert`);
  }

  // --- 4. Wie viele Farben sind es jetzt wirklich? ---------------------------
  console.log('\n4) Farbanzahl');
  for (const file of FILES) {
    const values = resolveAll(readDecls(readFileSync(file, 'utf8')));
    const distinct = new Set([...values.values()].filter((v) => v && v.length === 7)).size;
    console.log(`  ${String(distinct).padStart(4)} sichtbare Farben  ${file}`);
  }

  console.log(problems ? `\n${problems} PROBLEM(E)` : '\nAlles in Ordnung.');
  process.exit(problems ? 1 : 0);
}
