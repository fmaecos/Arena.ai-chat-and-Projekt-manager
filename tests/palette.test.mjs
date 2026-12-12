// Tests fuer die Farb-Zusammenlegung.
//
// Der wichtigste Fall ist der Alias: zeigt ein Token per var() auf ein anderes,
// muss der effektive Wert trotzdem stimmen. Genau dort sass der Fehler, dessentwegen
// die Token-Bloecke zwischen styles.css und archive-agent.css auseinanderliefen.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import {
  hexToLab,
  deltaE,
  findBlock,
  readTokens,
  cluster,
  PROTECTED,
} from '../scripts/palette-merge.mjs';

test('hexToLab: Schwarz und Weiss liegen auf der Helligkeitsachse', () => {
  const black = hexToLab('#000000');
  const white = hexToLab('#ffffff');
  assert.equal(black[0], 0);
  assert.ok(Math.abs(white[0] - 100) < 0.01);
  // L*, a*, b*: unbunt heisst a und b nahe null
  assert.ok(Math.abs(black[1]) < 0.01 && Math.abs(black[2]) < 0.01);
  assert.ok(Math.abs(white[1]) < 0.01 && Math.abs(white[2]) < 0.01);
});

test('hexToLab: Kurzform und Langform ergeben denselben Wert', () => {
  assert.deepEqual(hexToLab('#fff'), hexToLab('#ffffff'));
  assert.deepEqual(hexToLab('#abc'), hexToLab('#aabbcc'));
});

test('deltaE: identische Farbe ist 0, Schwarz gegen Weiss ist gross', () => {
  assert.equal(deltaE('#8d60ed', '#8d60ed'), 0);
  assert.ok(deltaE('#000000', '#ffffff') > 90);
});

test('deltaE: ist symmetrisch', () => {
  const a = '#222031';
  const b = '#252233';
  assert.equal(deltaE(a, b), deltaE(b, a));
});

test('findBlock: findet den Token-Block an Anfang, Mitte und fehlt sauber', () => {
  const start = '/* === Design-Tokens === */';
  const end = '/* === Ende Design-Tokens === */';

  assert.ok(findBlock(`${start}\n--a:#000000;\n${end}`));
  assert.ok(findBlock(`.x{color:red}\n${start}\n--a:#000000;\n${end}\n.y{color:blue}`));
  assert.equal(findBlock('.x{color:red}'), null);
  assert.equal(findBlock(start), null, 'Start ohne Ende darf nicht matchen');
});

test('findBlock: der Text umfasst den ganzen Block', () => {
  const css = '/* === Design-Tokens === */\n--a:#000000;\n/* === Ende Design-Tokens === */\n.x{color:red}';
  const block = findBlock(css);
  assert.ok(block.text.includes('--a:#000000'));
  assert.ok(block.text.endsWith('*/'));
  assert.ok(!block.text.includes('.x{color:red}'));
});

test('readTokens: liest Hex in allen Laengen und normalisiert Kurzformen', () => {
  const dir = mkdtempSync(join(tmpdir(), 'palette-'));
  const file = join(dir, 'probe.css');
  writeFileSync(file, `/* === Design-Tokens === */
  --kurz3:#abc;
  --kurz4:#fff2;
  --voll:#8d60ed;
  --alpha:#8658ed31;
}
/* === Ende Design-Tokens === */
.x{color:var(--voll)}`);

  const tokens = readTokens(file);
  const byName = new Map(tokens.map((t) => [t.name, t.value]));

  assert.equal(byName.get('kurz3'), '#aabbcc');
  assert.equal(byName.get('kurz4'), '#ffffffff'.slice(0, 7) + '22');
  assert.equal(byName.get('voll'), '#8d60ed');
  assert.equal(byName.get('alpha'), '#8658ed31');
});

test('readTokens: 8-stelliger Alpha wird nicht als 6-stellige Farbe gelesen', () => {
  const dir = mkdtempSync(join(tmpdir(), 'palette-'));
  const file = join(dir, 'probe.css');
  writeFileSync(file, `/* === Design-Tokens === */
  --alpha:#8658ed31;
}
/* === Ende Design-Tokens === */`);

  const [token] = readTokens(file);
  assert.equal(token.value, '#8658ed31');
  assert.equal(token.value.length, 9, 'darf nicht auf 7 Stellen gekuerzt sein');
});

test('cluster: geschuetzte Tokens bleiben stehen', () => {
  const tokens = [
    { name: 'violet', value: '#af93ff' },
    { name: 'slate-01', value: '#222031' },
    { name: 'slate-02', value: '#252233' },
  ];
  const counts = new Map([['violet', 100], ['slate-01', 2], ['slate-02', 1]]);
  const { fixed, movable } = cluster(tokens, counts, 2);

  assert.ok(PROTECTED.has('violet'));
  assert.deepEqual(fixed.map((t) => t.name), ['violet']);
  assert.deepEqual(movable.map((t) => t.name), ['slate-01', 'slate-02']);
});

test('cluster: Alpha-Werte werden nicht zusammengelegt', () => {
  const tokens = [
    { name: 'overlay-a', value: '#ffffffff'.slice(0, 7) + '22' },
    { name: 'overlay-b', value: '#ffffffff'.slice(0, 7) + '1f' },
  ];
  const { fixed, movable } = cluster(tokens, new Map(), 50);
  assert.equal(fixed.length, 2, 'Alpha bleibt unangetastet');
  assert.equal(movable.length, 0);
});

test('cluster: unter der Schwelle wird zusammengelegt, darueber nicht', () => {
  const tokens = [
    { name: 'a', value: '#222031' },
    { name: 'b', value: '#252233' }, // nah an a
    { name: 'c', value: '#eeedf7' }, // weit weg
  ];
  const counts = new Map([['a', 10], ['b', 5], ['c', 1]]);

  const loose = cluster(tokens, counts, 10);
  assert.equal(loose.groups.length, 2, 'nahe Farben landen in einer Gruppe');

  const strict = cluster(tokens, counts, 0);
  assert.equal(strict.groups.length, 3, 'ohne Toleranz bleibt jede Farbe eigen');
});

test('cluster: Anker ist die meistgenutzte Farbe der Gruppe', () => {
  const tokens = [
    { name: 'selten', value: '#252233' },
    { name: 'haeufig', value: '#222031' },
  ];
  const counts = new Map([['selten', 1], ['haeufig', 50]]);
  const { groups } = cluster(tokens, counts, 3);
  assert.equal(groups.length, 1);
  assert.equal(groups[0].anchor, 'haeufig', 'die meistgenutzte Farbe gibt die Ziel-Farbe vor');
});

test('echte Dateien: beide Token-Bloecke sind identisch', () => {
  const a = findBlock(readFileSync('src/styles.css', 'utf8'));
  const b = findBlock(readFileSync('src/views/archive-agent.css', 'utf8'));
  assert.ok(a && b, 'beide Dateien brauchen einen Token-Block');
  assert.equal(a.text, b.text, 'styles.css und archive-agent.css muessen denselben Block teilen');
});

test('echte Dateien: jedes Token loest auf eine Farbe auf', () => {
  const css = readFileSync('src/styles.css', 'utf8');
  const decls = new Map();
  for (const m of findBlock(css).text.matchAll(/--([a-z0-9-]+):(#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{4}|[0-9a-f]{3})(?![0-9a-f])|var\(--[a-z0-9-]+\))/gi)) {
    decls.set(m[1], m[2]);
  }
  assert.ok(decls.size > 300, `erwartet viele Tokens, gefunden ${decls.size}`);

  const resolve = (name, seen = new Set()) => {
    const raw = decls.get(name);
    if (!raw) return null;
    if (raw.startsWith('#')) return raw.length === 9 ? raw : raw;
    const ref = raw.match(/var\(--([a-z0-9-]+)\)/i)[1];
    assert.ok(!seen.has(ref), `Zirkelbezug bei --${name}`);
    seen.add(name);
    return resolve(ref, seen);
  };

  // Eine 4-stellige Kurzform mit Alpha (#fff2) bleibt absichtlich stehen: sie ist
  // gueltiges CSS, wird im Browser korrekt aufgeloest und von der Zusammenlegung
  // nicht angefasst, weil sich Alpha nicht ueber LAB vergleichen laesst.
  const isShortWithAlpha = (v) => /^#[0-9a-f]{4}$/i.test(v);

  for (const name of decls.keys()) {
    const value = resolve(name);
    assert.ok(value, `--${name} loest nicht auf`);
    assert.ok(
      value.length === 7 || value.length === 9 || isShortWithAlpha(value),
      `--${name} ergibt ${value}`,
    );
  }
});
