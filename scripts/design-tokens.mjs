// Design-Tokens fuer Kontext.
//
// BEFUND (gemessen am echten CSS, nicht geschaetzt):
//   - 358 verschiedene Farben in styles.css und archive-agent.css
//   - davon 337 genau EINMAL verwendet, 17 zweimal, nur 4 dreimal oder oefter
//   - das CSS nutzt bereits 16 Tokens ueber var(); die sind unantastbar und bleiben
//   - 108 unterscheidbare Helligkeitsstufen — es gibt faktisch keine Palette,
//     sondern viele einzeln gewaehlte Farbtoene
//
// KONSEQUENZ FUER DIE STRUKTUR:
//   Es waere unsinnig, 337 Einmal-Farben mit bedeutungsvollen Namen zu erfinden
//   ("--slate-200-47" hilft niemandem). Stattdessen:
//
//   CORE    Die 16 bestehenden Tokens. Sie tragen die Oberflaeche. Wer das Theme
//           umfaerben will, aendert hier — und alles folgt.
//   SEMANTIC Farben, die eine BEDEUTUNG haben (Schatten, Schleier, Overlays).
//   RAW     Alle uebrigen Farben als nummerierte Roh-Tokens, gruppiert nach Familie.
//           Sie sind der Vorrat fuer den naechsten Schritt: eine echte Palette bauen
//           und die Regeln auf wenige Stufen zusammenziehen.
//
// Nichts davon aendert die Optik: jeder Token traegt exakt seinen alten Hex-Wert.

const t = (name, value, group) => ({ name, value, group });

// --- CORE: bestehende Tokens, unveraendert -----------------------------------
export const CORE_TOKENS = [
  t('app', '#15151f', 'core-flaeche'),
  t('bar', '#12121b', 'core-flaeche'),
  t('sidebar', '#13131d', 'core-flaeche'),
  t('assistant', '#171722', 'core-flaeche'),
  t('surface', '#1b1b28', 'core-flaeche'),
  t('surface-alt', '#20202f', 'core-flaeche'),
  t('border', '#2c2b3d', 'core-linie'),
  t('border-soft', '#262637', 'core-linie'),
  t('text', '#eeedf7', 'core-text'),
  t('body', '#ceccdc', 'core-text'),
  t('dim', '#a8a4bc', 'core-text'),
  t('muted', '#8c89a3', 'core-text'),
  t('violet', '#af93ff', 'core-akzent'),
  t('light-violet', '#c2afff', 'core-akzent'),
  t('violet-bg', '#2a2242', 'core-akzent'),
  t('mint', '#59d8ab', 'core-status'),
];

// --- SEMANTIC: Farben mit Bedeutung ------------------------------------------
// Diese Werte tauchen als Schatten und Schleier auf und lassen sich benennen.
export const SEMANTIC_TOKENS = [
  t('shadow-deep', '#07060e', 'semantik'),
  t('shadow-veil', '#0e0b16', 'semantik'),
  t('scrim', '#0b0a15', 'semantik'),
  t('scrim-deep', '#0d0c18', 'semantik'),
  t('white', '#ffffff', 'semantik'),
  t('white-a20', '#ffffff33', 'semantik'),
  t('project-violet', '#aa8cf6', 'semantik'),
  t('project-mint', '#5ed7ab', 'semantik'),
  t('project-amber', '#efb56d', 'semantik'),
  t('project-blue', '#6db6fc', 'semantik'),
  t('project-rose', '#ed87ae', 'semantik'),
];

// Nicht umstellen: mask-image nutzt Alpha als Maskierung, nicht als Farbe.
export const PROTECTED_PROPERTIES = ['mask-image', 'mask', '-webkit-mask-image', '-webkit-mask'];
