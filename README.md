# Kontext — lokaler Archiv-Agent für Chrome

Kontext ist ein deutschsprachiger Chat- und Projekt-Workspace für **Linux und Windows**. Der eigentliche Archivlauf beginnt in **Chrome**: Öffne deine normale Chat-Seite und klicke auf das Kontext-Symbol. Im Seitenbereich sprichst oder schreibst du mit dem lokalen KI-Assistenten. Er erkundet den freigegebenen Tab, schlägt eine Archivstruktur vor und sichert deine Auswahl **Chat für Chat**. Im Desktop findest du das lokale SQLite-Archiv, Projekte, Dateien und die Code-Ansicht.

## Starten und koppeln

Für den Start aus dem Quellcode: **Node.js 22.13 oder neuer**, npm und **Chrome 120 oder neuer**. Ein gebauter Desktop-Installer braucht kein separates Node.js.

```sh
npm ci
npm run desktop
```

1. Öffne im Desktop **Einstellungen → Chrome → Erweiterungsordner anzeigen**. Beim Start aus dem Quellcode ist das `extension/`. Wenn du `kontext-chrome.zip` hast, entpacke die Datei zuerst.
2. Aktiviere in `chrome://extensions` den **Entwicklermodus**. Wähle **Entpackte Erweiterung laden** und den Ordner mit `manifest.json`. Hefte das Kontext-Symbol über das Chrome-Erweiterungsmenü an.
3. Klicke auf das Kontext-Symbol. Im **Seitenbereich** fügst du den Kopplungscode aus **Einstellungen → Chrome** ein. Die Desktop-App muss während eines Archivlaufs geöffnet sein.
4. Für den Archiv-Agenten und freie Antworten starte [Ollama](https://ollama.com/) lokal. Lade etwa das voreingestellte Modell mit `ollama pull qwen2.5:3b`. In **Einstellungen → KI & Sprache** kannst du die Verbindung prüfen und ein anderes installiertes Modell wählen. Für anspruchsvolle Oberflächen empfiehlt sich ein Modell mit zuverlässiger Tool-Auswahl und strukturierten Ausgaben.

**Nur ausprobieren:** `npm run dev` öffnet eine Web-Demo. Unter **Archiv-Agent → Demo-Lauf starten** kannst du sechs Beispiel-Chats nach Projekten und Phasen ordnen, die Auswahl ändern und anschließend die gespeicherten Antworten ansehen. Die Demo benutzt eine temporäre Datenbank pro Browser-Sitzung und einen simulierten Browser und ein simuliertes Modell. Sie koppelt sich nicht mit deinem Chrome. Den aktuellen Erweiterungs-ZIP findest du unter **Einstellungen → Chrome**.

## Archivieren: vom offenen Tab bis zur SQLite-Kopie

1. **Seite erkunden.** Öffne in Chrome die angemeldete Chat-Seite oder ihre Verlaufsübersicht, zum Beispiel auf Arena.ai. Klicke **in diesem Tab** auf das Kontext-Symbol. Im Tab **Archivlauf** klicke **Aktive Seite untersuchen** oder diktiere einen Auftrag: „Ordne meine Chats nach Projekten und Phasen. Bewahre bei Duellen beide Antworten.“ Der Agent nutzt sichtbare Links, beschriftete Verlaufselemente und Scrollbereiche. Die Archivwerkzeuge sind nicht an einen Anbieter gebunden.
2. **Plan prüfen.** Das Modell schlägt Projekte, Phasen und konkrete beobachtete Chat-Ziele vor. Die feste lokale Struktur ist *Projekt → Phase → Chat → Nachrichten und Antwortspuren*; das Modell schlägt die Zuordnung vor, keinen ausführbaren Datenbankcode. Wähle die Chats aus und diktiere oder tippe nötige Änderungen. **Vor der Freigabe wird kein Chat ins Archiv geschrieben.**
3. **Einzeln sichern.** Bestätige im Seitenbereich **Chats archivieren**. Der Agent öffnet die ausgewählten Chats nacheinander im freigegebenen Tab, liest den gerenderten Verlauf und speichert ihn. Unklare Zuordnungen werden zur Prüfung markiert; nicht eindeutig lesbare Ziele werden übersprungen. Bei einer Unterbrechung bleiben bereits gesicherte Chats erhalten. Setze den Lauf im Kontext-Seitenbereich auf derselben Website fort.
4. **Im Desktop weiterarbeiten.** **Archiv-Agent** zeigt Fortschritt, Prüfhinsweise und Ergebnisse. Im **Chat-Archiv** findest du Chat, Multi-Chat und Duell mit getrennten erkennbaren Antwortspuren. **Projekte** erlaubt das Filtern nach Phase. Wenn sich der Chat oder seine Zuordnung bei der erneuten Aufnahme geändert hat, findest du frühere Aufnahmen unter **Archivstand**. Nach einem abgeschlossenen Lauf schlägt der Agent unter **Vorgeschlagene Aufgaben** Follow-ups vor, zum Beispiel „1 gesicherter Chat braucht Review" mit Projektlink. Angelegt wird davon nur, was du ausdrücklich auswählst und freigibst; die Aufgaben findest du danach unter **Aufgaben**.

### Sprachchat in Chrome

- Im Bereich **Sprachchat** kannst du freie Fragen stellen und über den Archivlauf sprechen. Für Fragen zur Website aktiviere **Aktiven Tab für diese Frage lesen**. Das Modell erhält dann für diese Frage einen Ausschnitt aus der sichtbaren Seite. Aus einer Bitte um Archivierung oder Planänderung kann der Assistent eine Aktion vorschlagen. Ein Klick auf den Vorschlag startet die Erkundung oder überarbeitet den Plan; eine Archivfreigabe erfolgt immer separat über die Chat-Auswahl.
- Das **Mikrofon** nimmt auf Klick bis zu 45 Sekunden auf. Erkannten Text kannst du korrigieren. Wenn du den Text automatisch senden lässt, betrifft das in Chrome nur den **Sprachchat mit Kontext**, niemals den Webchat oder die Archivfreigabe. Falls Chrome die Berechtigung nicht direkt anbietet, klicke **Mikrofonberechtigung in Chrome öffnen** und erteile sie dort.
- **Vorlesen: an** benötigt eine lokale Systemstimme. Auf Linux kann dafür Speech Dispatcher mit einem lokalen Synthesizer (z. B. eSpeak NG) nötig sein. Unter **Einstellungen → KI & Sprache** wählst du lokales Whisper oder die Browser-Spracherkennung. Die Browser-Option kann Audio an den Browseranbieter übertragen und ist nicht auf allen Systemen verfügbar.

**Optional: lokales Whisper** mit Python 3.10 oder neuer. Das Skript ist im Quellordner oder im Desktop unter **Einstellungen → KI & Sprache → Ordner mit Whisper-Helfer öffnen** zu finden.

Linux:

```sh
python3 -m venv .venv
.venv/bin/python -m pip install faster-whisper
.venv/bin/python scripts/speech_server.py
```

Windows (PowerShell):

```powershell
py -m venv .venv
.\.venv\Scripts\python.exe -m pip install faster-whisper
.\.venv\Scripts\python.exe scripts/speech_server.py
```

Passe den Skriptpfad an, wenn du den Helfer aus dem Desktop-Installer verwendest. Beim ersten Start lädt der Helfer das Modell, sofern es nicht schon vorliegt. Warte auf `Whisper listening …`. Danach kann er offline unter `http://127.0.0.1:17861` arbeiten; er speichert das Audio nicht. Alternativ kann Kontext einen kompatiblen lokalen Dienst mit `POST /v1/audio/transcriptions` verwenden.

## Welche Inhalte übernommen werden

- Kontext übernimmt den **sichtbaren Wortlaut** samt Codeblöcken, Listen, Links und erkannten Antwortspuren. Das Modell ordnet die Originalblöcke zu, statt einen neuen Chattext zu schreiben. Es kann Chat-Modi, Projektzuordnungen und Phasen falsch einschätzen; prüfe den Plan und die markierten Einträge.
- Anhänge werden als **sichtbare Namen bzw. Verweise** gespeichert, nicht als Dateikopien. Ein Link kann fehlen, ablaufen oder eine Anmeldung erfordern. Originaldateien kannst du separat in **Dateien** importieren.
- Archive können unvollständig sein: Die Extension hat keinen Zugriff auf Inhalte, die nie gerendert werden, andere Origins oder versteckte Browserdaten. Manche Websites zeigen ältere Chats nur nach Scrollen, verwenden Navigation ohne erkennbare Links oder verlangen erneutes Anmelden. Öffne den Verlauf gegebenenfalls manuell und setze den Lauf fort. Pro Plan sind bis zu 120 erkannte Ziele vorgesehen, nicht eine feste Anzahl pro Anbieter.
- Der Archiv-Agent füllt keine Formulare aus, sendet nichts an Webchats und hat keine Werkzeuge, um Online-Unterhaltungen zu bearbeiten. Er bleibt bei einem freigegebenen aktiven HTTPS-Tab und dessen Origin. Er nutzt nur beobachtete Ziele und bestimmte beschriftete Lesesteuerungen. Der Desktop und Ollama kommunizieren auf Loopback; Modelle und Whisper-Gewichte müssen separat installiert sein.

## Archiv, Live-Ansicht und Dateimanager

- **Ctrl+K** durchsucht Chat-Titel, archivierte Nachrichten, Projekte, Aufgaben und Dateipfade und übergibt den Suchbegriff an die Aufgabenansicht. Einzelne Chats kannst du als Markdown oder JSON exportieren; der Projekt-JSON-Export enthält die aktuellen Chats, die Aufgaben des Projekts und die Bytes zugeordneter Dateien.
- **Projekt importieren** (auf der Projektseite) liest genau diesen Export wieder ein. Das Projekt wird am Namen erkannt: gibt es ihn schon, wird dorthin ergänzt, sonst entsteht ein neues Projekt. Chats werden über ihre Quell-URL erkannt und deshalb aktualisiert statt verdoppelt; frühere Zustände bleiben als Archivstand erhalten. Dateien und Aufgaben mit gleichem Pfad bzw. Titel im Zielprojekt werden übersprungen. Die Meldung nennt gespeicherte und übersprungene Einträge.
- **Aufgaben** hält offene Arbeit am Archiv fest: Titel, Notizen, optionales Projekt, optionaler Chat-Bezug und Status offen/erledigt. Die Ansicht startet auf „Nur offene"; Filter und Suchbegriff bleiben für die Sitzung erhalten. „Erledigte löschen" räumt mit Bestätigung auf. Aufgaben legst du selbst an oder gibst die Vorschläge eines Archivlaufs frei; freigegebene Vorschläge tragen die Herkunft „Aus einem Archivlauf", den Bezug zum Lauf und bei einem einzelnen Chat die Verknüpfung. Offene Aufgaben zählen in der Seitenleiste, auf der Projektkarte und im Projektdetail; ein verknüpfter Chat zeigt seine Aufgaben im Chat-Detail. Beim Löschen eines Projekts oder Chats bleibt die Aufgabe ohne die jeweilige Zuordnung erhalten.
- **Live-Chat** ist eine optionale Vorschau. Aktiviere **Live-Spiegelung im Desktop** in den Verbindungseinstellungen des Chrome-Seitenbereichs oder prüfe den Tab einmalig im Desktop. Diese separate Vorschau unterstützt ChatGPT, Claude, Gemini und Arena über Adapter; sie ist für den generischen Archiv-Agenten nicht erforderlich. Bereits offene Chats nach der Installation einmal neu laden. Die Vorschau ist schreibgeschützt.
- **Web-Quelle laden** (auf der Projektseite) holt öffentliche Dokumentationsseiten einer Website als Markdown in das Projektarchiv: pro Seite Titel, Quell-URL und der extrahierte Text mit Überschriften, Listen, Links und Codeblöcken. Der Lauf bleibt auf dem Ursprung der Startadresse, liest zuerst `robots.txt` (ein `Allow` gewinnt gegen ein `Disallow`), lässt Tracking-Parameter und Binärdateien weg und lädt höchstens 60 Seiten. Adressen ohne HTTPS, mit Zugangsdaten oder auf `localhost`, IP-Adressen und `.local`/`.internal`/`.lan`/`.home` werden abgelehnt; JavaScript wird nicht ausgeführt, und es wird nichts gesendet außer gewöhnlichen GET-Anfragen. Seiten, deren Archivpfad schon existiert, werden übersprungen; die Meldung nennt geladene, übersprungene, blockierte und nicht lesbare Seiten. Die Funktion gibt es nur im Desktop, die Web-Demo hat keinen Netzzugang.
- **Dateien** verwaltet importierte Kopien, nicht beliebige Dateien auf dem Gerät. Dateien (bis 12 MiB pro Datei) und Ordner können importiert werden. Umbenennen und Verschieben ändern nur den Archivpfad. Die **Code-Ansicht** zeigt importierte Dateien und Codeblöcke schreibgeschützt an.
- Unter **Einstellungen → Speicher** findest du den Datenordner. Für ein Komplett-Backup beende Kontext und kopiere `workspace.sqlite` (einschließlich gegebenenfalls vorhandener `-wal`/`-shm`-Dateien). Die Datenbank ist nicht separat verschlüsselt. Beim Löschen eines Projekts bleiben zugehörige Chats, Dateien und Aufgaben ohne Projektzuordnung erhalten. Die Assistenten-Unterhaltung wird nicht in SQLite gespeichert.

## Design und Styles

Die Oberfläche ist handgeschriebenes CSS in `src/styles.css` und `src/views/archive-agent.css`. Beide Dateien sind jetzt **formatiert und mit Design-Tokens** versehen. Vorher lagen sie minifiziert vor (bis zu 2.933 Zeichen pro Zeile) und nutzten 358 Farben weitgehend als harte Hex-Werte.

### Was die Tokens leisten

Jede Farbe steht als `var(--token)` im CSS. Die Tokens liegen oben in `styles.css` zwischen den Markierungen `/* === Design-Tokens === */` und `/* === Ende Design-Tokens === */`, gruppiert in drei Stufen:

| Stufe | Beispiel | Bedeutung |
| --- | --- | --- |
| **core** | `--text`, `--border`, `--surface` | Die 16 bestehenden Tokens. Sie tragen die Oberfläche und werden am häufigsten genutzt (`--muted` und `--dim` je 22×). Ein Theme-Wechsel setzt hier an. |
| **semantik** | `--white`, `--shadow-deep`, `--scrim`, `--project-violet` | Farben mit erkennbarer Bedeutung: Weiß, Schatten, Schleier, Projektfarben. |
| **roh** | `--slate-84`, `--violet-07` | Alle übrigen Farben, nach Familie gruppiert und **nach Helligkeit sortiert** (dunkel → hell). `--slate-05` ist also dunkler als `--slate-40`. |

**Ehrlicher Befund:** Von 358 Farben werden **337 genau einmal** verwendet. Es gibt faktisch keine Palette, sondern 108 unterscheidbare Helligkeitsstufen. Die Roh-Tokens geben jeder Farbe einen stabilen Namen, aber sie sind ein **Vorrat**, keine fertige Palette.

### Farben zusammengelegt

Am 2026-12-11 wurden die Rohfarben auf **Schwelle ΔE 2** zusammengezogen: **337 → 193** sichtbare Farben, 43 % weniger. ΔE ist der Farbabstand im CIE-Lab-Raum; unter 2 liegt er unter der Wahrnehmungsschwelle.

| Kennzahl | Wert |
| --- | --- |
| Tokens im Block | 356 (unverändert) |
| davon verschoben | 144 (alle als `var()`-Alias) |
| sichtbare Farben | 337 → **193** |
| größte Abweichung | **ΔE 2,00** |
| CORE und Semantik | unangetastet |

Zusammengelegte Tokens zeigen jetzt per `var()` auf den Anker ihrer Gruppe, statt eine eigene Farbe zu tragen. Der Anker ist immer die **meistgenutzte** Farbe der Gruppe — so bleibt die häufigste Erscheinung exakt bei ihrem alten Wert. Beispiel:

```css
--slate-117:#423853;          /* Anker, häufigste Farbe der Gruppe */
--slate-119:var(--slate-117); /* zeigt darauf, eigener Hex entfällt    */
```

Beide CSS-Dateien teilen **denselben Token-Block** — das ist getestet (`tests/palette.test.mjs`).

### Werkzeuge

```sh
npm run tokens          # Vorschau: was würde umgestellt? Schreibt nichts.
npm run tokens -- --write   # anwenden (legt .bak an)
npm run tokens:verify   # prüft, dass jede Deklaration denselben Wert behält
```

- **`css-tokens.mjs`** liest die Tokens aus `scripts/design-tokens.mjs`, ersetzt harte Farben durch `var()` und formatiert das CSS. Die Quelle ist immer die Originaldatei, ein zweiter Lauf ist deshalb gefahrlos.
- **`verify-tokens.mjs`** löst alle `var()` wieder auf und vergleicht **jede** CSS-Deklaration mit dem Original. Nur wenn 1.914 + 299 Deklarationen exakt übereinstimmen, gilt die Umstellung als verlustfrei. So fällt jede Farbverschiebung ohne Browser auf.
- **`scripts/design-tokens.mjs`** ist die einzige Stelle für neue benannte Tokens. Core und Semantik dort pflegen, nicht im CSS.

### Farben zusammenlegen

```sh
npm run palette                        # Vorschau: Vorschau, schreibt nichts
npm run palette -- --threshold=3       # andere Schwelle testen
npm run palette:write                  # anwenden (legt .bak an)
npm run palette:verify                 # prüft die Zusammenlegung gegen .bak
npm run palette:revert                 # aus .bak zurücknehmen
```

`palette-merge.mjs` clustert greedy: meistgenutzte Farbe wird Anker, jede weitere Farbe wandert in die nächste Gruppe, deren Anker höchstens ΔE `schwelle` entfernt liegt. **Gerechnet wird immer gegen den unveränderten Stand** (`.bak` falls vorhanden), sonst würde ein zweiter Lauf die gesetzten Aliase als „schon erledigt" lesen.

`palette-verify.mjs` löst die `var()`-Ketten bis zum Hex auf und vergleicht **effektive Werte**, keine Rohtexte. Ein Alias zählt also als gleich, wenn am Ende dieselbe Farbe herauskommt. Zusätzlich prüft es, dass CORE und Semantik-Tokens sich nicht bewegt haben.

Zwei Dinge, die leicht übersehen werden:

- **Alpha-Werte** (8-stelliger Hex, z. B. `#8658ed31`) werden nicht zusammengelegt. Dort entscheidet die Deckkraft mit, und ein LAB-Abstand über den RGB-Anteil allein wäre irreführend.
- **Kurzformen** wie `#fff2` bleiben stehen. Das ist gültiges CSS und wird im Browser korrekt aufgelöst. Wer sie mit expansiert, muss auf die Länge achten: `#fff` hat 4 Zeichen, `#fff2` hat 5 — `#fff2` ist *nicht* eine Maske.

Das Skript schützt bewusst drei Fälle: `mask-image` (Alpha wirkt als Maske, nicht als Farbe), `#0008`/`#0005` (nur Maskenwerte) und Kurzformen wie `#fff`, die sonst mit vierstelligen Werten kollidieren. Wertet man diese falsch aus, verfärbt sich die Oberfläche — der Verifikationslauf hat genau solche Fehler gefunden.

### Grenzen

Das Design ist **nicht** über den `design/`-Ordner an die App gekoppelt. Dort liegen Prototypen für das Canvas-Werkzeug; `src/`, `server/`, `desktop/` und `vite.config.js` referenzieren den Ordner nirgends. Ein dort entworfenes Layout muss von Hand in Komponenten und CSS übertragen werden.

## Pakete bauen

| Ziel | Befehl | Ausgabe |
| --- | --- | --- |
| Linux x64 | `npm run package:linux` | `release/*.AppImage` |
| Windows x64 | `npm run package:windows` | `release/*.exe` (NSIS) |
| Chrome | `npm run extension:zip` | `release/kontext-chrome.zip` |

Baue die Desktop-Pakete auf dem jeweiligen Zielsystem mit Zugriff auf die Electron- und Packaging-Downloads. Der Workflow **Build Kontext** baut beide Pakete auf GitHub Actions und stellt sie nach einem erfolgreichen Lauf als Artefakte bereit. Die Standard-Builds sind nicht signiert. Unter Linux kann AppImage je nach Distribution FUSE 2 benötigen. Die Desktop-Pakete enthalten die entpackte Chrome-Erweiterung und das optionale Whisper-Skript, aber weder ein Ollama- noch ein Whisper-Modell.

### Versionen und Updates

Die Versionsnummer steht einmal in `package.json` und erscheint in der Statusleiste. Ein Tag wie `v0.3.0` startet den Workflow **Release Kontext**: Er testet, baut AppImage und NSIS-Installer und hängt beide zusammen mit `kontext-chrome.zip` an eine GitHub-Veröffentlichung.

Im Desktop findest du unter **Einstellungen → Speicher** den Bereich **Updates** mit der installierten Version und dem Button **Nach Updates suchen**. Kontext fragt dafür `https://api.github.com/repos/fmaecos/Arena.ai-chat-and-Projekt-manager/releases/latest` ab und vergleicht die Version. Gibt es eine neuere, zeigt es die Release-Notes und einen Link auf den passenden Installer — **heruntergeladen oder installiert wird nichts von selbst**. Installer-Links übernimmt Kontext nur von `github.com` beziehungsweise `githubusercontent.com`. Zusätzlich erscheint beim Start ein Hinweis, wenn eine neuere Version existiert. Ohne Netz, ohne Veröffentlichung oder bei einer Störung meldet die Prüfung den jeweiligen Zustand und blockiert nichts. In der Web-Demo ist die Prüfung abgeschaltet.

## Entwicklung und Tests

- `extension/`: MV3-Seitenbereich, Audioaufnahme, generische DOM-Werkzeuge und Browser-Relay. `adapters.js` dient nur der optionalen Live-Spiegelung.
- `server/`: Modellanfragen, Freigabe mit Planversion, fortsetzbare Archivläufe und SQLite-Versionen. Chrome verbindet sich mit einem lokalen Kopplungscode auf `127.0.0.1:17654` und erhält keinen Direktzugriff auf archivierte Chats.
- `desktop/` und `src/`: Electron und React, inklusive Datei- und Projektexport. Die Desktop-Weboberfläche zeigt den Archivlauf; die Freigabe echter Chat-Ziele findet im Chrome-Seitenbereich statt.

`npm test` prüft unter anderem Tab-/Origin-Bindung, Planänderungen und Freigaben, einen simulierten 40-Chat-Lauf mit Fortsetzung, Antwortspuren und Aufnahmeversionen, DOM-Extraktion, Kopplung, Suche und Exporte. `npm run build` baut die Oberfläche. Ein Testlauf gegen ein echtes angemeldetes Chat-Konto, ein lokales Modell und Mikrofon ist für die konkrete Website und das Zielsystem zusätzlich sinnvoll.

### Wenn der Dev-Server sofort wieder stoppt

`npm run dev` startet über `scripts/dev-server.mjs`, nicht direkt über Vite. Der Grund ist ein Fehlerbild, das leicht als „die App ist kaputt“ missverstanden wird:

1. `npm run dev` beendet beim Stoppen nur die eigene Shell. Der bereits gestartete `vite`-Prozess kann als **Waise weiterlaufen** und Port 5173 halten.
2. Der nächste Start findet den Port belegt. Vite bricht mit `EADDRINUSE: Port 5173 is already in use` ab.
3. `strictPort` ist absichtlich gesetzt, damit Vite nicht still auf 5174 ausweicht. Sonst zeigt eine feste Preview-Adresse auf einen Port, unter dem nichts läuft, und das Ganze sieht wie ein Absturz der Anwendung aus.

`scripts/dev-server.mjs` prüft den Port deshalb **vor** dem Start. Hält ihn ein verwaister Vite-Prozess, beendet das Skript ihn (`SIGTERM`, notfalls `SIGKILL`) und startet danach normal. Ein fremdes Programm auf dem Port wird nie angefasst; das Skript bricht dann mit einer klaren Meldung ab. Signale werden an das Kind durchgereicht, damit beim Beenden keine neue Waise entsteht.

Wenn der Start trotzdem scheitert, hilft die Meldung: Sie nennt die PID, die den Port hält (`ss -ltnp 'sport = :5173'` zeigt sie ebenfalls). In Containern und Preview-Umgebungen zusätzlich prüfen, ob der Proxy-Host in `server.allowedHosts` steht. Fehlt er, antwortet Vite mit `403 Blocked request. This host ... is not allowed`, während der Prozess selbst gesund weiterläuft.

Für den Desktop-Betrieb gilt dieselbe Falle: Ein alter `Kontext`-Prozess hält ebenfalls Port 17654. Die App meldet das beim Start ausdrücklich, statt still zu scheitern.
