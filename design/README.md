# Designs

This folder holds designs shown on the Design canvas in Orca. The user looks at them there,
points at elements and writes comments, and asks you to revise.

## The canvas CLI

Run these from the folder that contains `design/`. When your workspace is the `design/` folder itself,
drop the prefix and use `node .canvas/dc.mjs` instead. Each prints JSON and exits 0 (ok), 1 (usage) or 2 (invalid).

- `node design/.canvas/dc.mjs create <slug> '<json>'`: makes `design/<slug>/` with design.json and a placeholder page per
  artboard, which you then overwrite. The JSON is `{"title", "kind", "description"?, "artboards": [{"id",
  "title", "width", "height"?, "group"?, "file"?}]}`; `file` defaults to `<id>.html`.
- `node design/.canvas/dc.mjs list`: the designs, with artboard and open-comment counts.
- `node design/.canvas/dc.mjs read <slug> [--all]`: the manifest, open comments (each with the element it points at) and
  the tweak values the user set.
- `node design/.canvas/dc.mjs resolve <slug> <number> "<what you changed>" [<number> "<what you changed>" ...]`: marks
  comments resolved, one line each. The canvas shows each note on its comment.
- `node design/.canvas/dc.mjs tweaks <slug> '<json list>'`: replaces the design's tweaks (below); `@file.json` reads a file.
- `node design/.canvas/dc.mjs validate [slug]`: checks manifests, comments and pages. Run it when you finish.

## Layout

- `design/<slug>/design.json`: the design's manifest.
- `design/<slug>/<artboard>.html`: one self-contained HTML page per artboard.
- `design/<slug>/comments.json`: the user's comments, written by the canvas. Only mark comments resolved (below).
- `design/<slug>/tweaks.json` and `tweaks.css`: the tweak values the user set, written by the canvas. Don't edit them.
- `design/canvas.design.json`: opens the canvas in Orca. Leave it as it is.
- `design/<slug>/.requests/`: what the canvas asked you, one file per request.

`design.json`:

```json
{
  "version": 1,
  "title": "Pricing page",
  "kind": "prototype",
  "description": "What this design is for, in a sentence or two.",
  "artboards": [
    { "id": "desktop", "title": "Desktop", "file": "desktop.html", "width": 1440 },
    { "id": "mobile", "title": "Mobile", "file": "mobile.html", "width": 390, "height": 844 }
  ]
}
```

- `kind` is one of prototype, wireframe, one-pager, slides, other.
- `id` uses lowercase letters, digits and dashes; `file` is an .html file in the same folder.
- `width` is the artboard width in CSS pixels. Presets: desktop 1440x900, tablet 834x1194, mobile 390x844.
- `height` fixes a screen height; leave it out to show the whole page.
- Artboards with the same `group` are variants of one screen and sit side by side.

## Writing pages

- Each page is complete HTML that works offline. Put CSS in `<style>` or in local .css files,
  and use local images and fonts. The canvas blocks loading from the network, CDNs included.
- Scripts run, so prototypes can be interactive. Keep them local too.
- Put `data-dc-id="<short-name>"` on every element the user may want to talk about: sections,
  cards, buttons, headings, images, form fields. Keep existing ids when you revise, so comments
  stay attached to their elements.
- Put values worth tuning (colors, spacing, radii, font sizes) in CSS custom properties on `:root`.
- When asked for options, add variants as new artboards in one group instead of overwriting.
- The user can drag elements on the canvas. A move adds `translate` (or `left`/`top` on positioned
  elements) to that element's inline style, a resize adds `width` and `height` in px, and a dragged
  artboard gets `x` and `y` in design.json.
  Treat these as the user's intent: keep them, or fold them into proper layout when you revise.
- The user can also fix text on the canvas; it writes straight into the page. Keep their wording.

## Tweaks

Tweaks are controls the canvas shows beside a design, so the user can tune it without a round trip.
Each one drives a CSS custom property that the pages read. Declare them in design.json (or with the
`tweaks` command):

```json
"tweaks": [
  { "id": "accent", "label": "Accent", "type": "color", "var": "--accent", "default": "#d97757" },
  { "id": "gap", "label": "Card gap", "type": "range", "var": "--card-gap", "min": 8, "max": 48, "step": 4, "unit": "px", "default": 24 },
  { "id": "badge", "label": "Show badge", "type": "toggle", "var": "--badge-display", "on": "inline-flex", "off": "none", "default": true },
  { "id": "hero", "label": "Hero", "type": "select", "var": "--hero-align",
    "options": [{ "label": "Left", "value": "start" }, { "label": "Center", "value": "center" }], "default": "start" }
]
```

- Set each variable on `:root` in the page's CSS with the same value as `default`, and use it with
  `var(--name)`. Toggles and selects switch the variable between CSS values, e.g.
  `display: var(--badge-display)` or `justify-content: var(--hero-align)`.
- Link `<link rel="stylesheet" href="tweaks.css">` last in each page's `<head>`: it holds the user's
  values, so the page looks the same outside the canvas.
- When revising, keep the tweaks and the user's values; `read` lists them. Fold a value into
  the design (and its `default`) only when the user asks.

## Comments

Comments arrive as a message listing each comment's number, artboard, the element it points at
(its data-dc-id or CSS path, and a text excerpt) and what the user wants. Make the change, then
mark the comments resolved with `node design/.canvas/dc.mjs resolve`, with one line per comment on what you changed
for it. Don't edit comments.json by hand.

## palette-compare.html

Vergleichsseite für den nächsten Design-Schritt: Sie zeigt echte UI-Ausschnitte
(Seitenleiste, Karten, Buttons, Badges, Toast) in der aktuellen Optik und daneben
dieselben Flächen mit zusammengelegten Farben.

Die Stufen 0–8 sind wahrnehmbare Farbabstände (ΔE im LAB-Raum): unter 2 sieht
niemand einen Unterschied, ab 5 wird es sichtbar. Farben, deren Abstand unter der
gewählten Schwelle liegt, werden auf eine gemeinsame Farbe gezogen. Die 16
tragenden Tokens und die Semantik-Tokens bleiben unangetastet.

Erzeugt aus dem echten CSS (`src/styles.css`, `src/views/archive-agent.css`), lädt
nichts aus dem Netz und funktioniert offline.

## palette-applied.html

Was die Zusammenlegung bei ΔE 2 tatsächlich verändert hat: alle 144 verschobenen
Tokens mit Vorher- und Nachher-Wert, dem gemessenen Abstand und einer Bewertung
("gleich" bis "sichtbar"). Darüber vier echte UI-Flächen im jetzigen Zustand.

Alle Werte stammen aus dem echten CSS (`src/styles.css` gegen `src/styles.css.bak`),
nichts davon ist nachgebaut. Die Seite lädt nichts aus dem Netz.
