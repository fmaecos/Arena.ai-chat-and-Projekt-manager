#!/usr/bin/env node
// Prueft, dass die Token-Umstellung verlustfrei ist — ohne Browser.
//
// Kernfrage: Sieht die Oberflaeche nachher exakt gleich aus?
// Antwort: Ja, wenn JEDE Farbe eines Selektors nach der Umstellung denselben Effektivwert hat.
//
// Vorgehen: Alle var(--x) werden mit ihrem Token-Wert aufgeloest. Danach werden die
// Deklarationswerte von Original und umgestelltem CSS verglichen. Bestehende var()-Verweise
// loesen sich dabei genauso auf wie neue, deshalb ist der Vergleich aussagekraeftig.
import { readFileSync, writeFileSync, unlinkSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const tmp = fileURLToPath(new URL('.tokendump.mjs', import.meta.url));

const source = readFileSync(`${root}scripts/css-tokens.mjs`, 'utf8')
  .replace("if (mode === 'write')", 'if (false)')
  .replace("if (mode === 'preview')", 'if (false)');
writeFileSync(tmp, `${source}\nexport { tokens, texts, transform };\n`);
const { tokens, texts, transform } = await import(tmp);
const { formatCss } = await import(tmp);
unlinkSync(tmp);

const lookup = new Map(tokens.map((token) => [token.name.toLowerCase(), token.value.toLowerCase()]));
const resolve = (value) => value.replace(/var\(--([a-z0-9-]+)\)/gi, (match, name) =>
  lookup.has(name.toLowerCase()) ? lookup.get(name.toLowerCase()) : match);

// Deklarationen in Reihenfolge, ohne Leerraum, ohne Token-Definitionen.
const declarations = (css) => [...css.matchAll(/(?:^|[{;])\s*([a-z-]+)\s*:\s*([^;}]+)/g)]
  .filter((m) => !m[1].startsWith('--'))
  .map((m) => `${m[1]}:${resolve(m[2]).replace(/\s+/g, '')}`);

// #fff und #ffffff sind derselbe Farbwert; fuer den Vergleich normalisieren.
const normalizeHex = (value) => value.replace(/#([0-9a-f])([0-9a-f])([0-9a-f])\b/gi, '#$1$1$2$2$3$3');

let problems = 0;
for (const [file, css] of Object.entries(texts)) {
  const { output } = transform(css, tokens);
  // Auch durch den Formatierer, damit geprueft wird, was wirklich geschrieben wird.
  const before = declarations(css).map(normalizeHex);
  const after = declarations(formatCss(output)).map(normalizeHex);
  const same = before.length === after.length && before.every((decl, i) => decl === after[i]);
  console.log(`${file}: ${before.length} Deklarationen -> ${same ? 'effektiv IDENTISCH' : 'ABWEICHUNG'}`);
  if (!same) {
    problems++;
    for (let i = 0; i < Math.max(before.length, after.length); i++) {
      if (before[i] !== after[i]) {
        console.log(`  #${i}  vorher: ${before[i]}`);
        console.log(`       nachher: ${after[i]}`);
        if (i > 300) { console.log('  ...'); break; }
      }
    }
  }
}
console.log(problems ? `\n${problems} PROBLEM(E) — nicht umstellen.` : '\nVerlustfrei bestaetigt: jede Deklaration hat denselben effektiven Wert.');
process.exit(problems ? 1 : 0);
