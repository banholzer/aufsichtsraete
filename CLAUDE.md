# aufsichtsraete

Webseite „Wer sitzt wo?“: Man wählt eine Firma und sieht als bewegliches Netz,
wo ihre Aufsichtsratsmitglieder sonst noch sitzen und wo sie arbeiten, ohne
Begrenzung auf den DAX. Anstoß war https://aufsichtsrat.levib.dev, das nur
Verbindungen zwischen DAX-Firmen zeigt.

Ziel: GitHub Pages aus dem öffentlichen Repo `banholzer/aufsichtsraete` unter
`aufsichtsraete.patrick-banholzer.de`. Sitzungen auf Deutsch.

## Entscheidungen des Nutzers (29.12.2026)

- Modernes, bewegliches Layout. Keine starre Darstellung, keine Fahrplan-Optik.
- Sich kreuzende Linien möglichst vermeiden.
- Desktop und iPhone gleichwertig.
- Pilot: Munich Re, Siemens, Allianz, Deutsche Telekom, Mercedes-Benz.
- Aufsichtsrat mit allen Mandaten, dazu der Hauptberuf als eigene Linienart.
- Online seit 29.12.2026 mit Munich Re, Siemens und Mercedes-Benz. Der
  Datenschutztext (`src/ueber.ts`) ist freigegeben, Änderungen daran brauchen
  eine neue Freigabe. Im Pilot bleibt die Seite auf `noindex`.
- Ein Push auf `main` stellt die Seite online (`.github/workflows/deploy.yml`:
  erst Tests, dann Deploy). Nur mit OK des Nutzers.

## Regeln für die Daten

- Quelle sind die Pflichtangaben der Firmen (§ 285 Nr. 10 HGB) und ihre
  Webseiten. Nichts aus der Datensammlung der Vorlage übernehmen.
- Wer im Gremium sitzt, kommt von der Firmenwebseite, die Mandate aus dem
  jüngsten Dokument. Berichte zeigen oft den Stand vom Jahresende, und zur
  Hauptversammlung im Frühjahr wechselt das Gremium. Bei Widerspruch gilt die
  neuere Quelle. Beendete Mandate kommen nicht hinein.
- Je Person nur Name, Titel, Hauptberuf, Mandate und deren Beginn. Kein Foto,
  Alter, Geschlecht, keine Vergütung oder Nationalität.
- Gewerkschaftsämter stehen als Hauptberuf da, wenn die Firma sie so angibt.
  Keine Mitgliedschaft daraus ableiten.
- Eine neue Firma ist eine Datei in `data/companies/` plus fehlende Einträge in
  `data/orgs.yaml`. `scripts/daten.ts` prüft Gremiumsgröße, Quellen, unbekannte
  und doppelte Firmen und macht die Gegenprobe zwischen erfassten Firmen.
- allianz.com lehnt automatische Abrufe ab. Nicht umgehen, der Nutzer lädt
  solche Dokumente selbst herunter.

## Aufbau

Vite + TypeScript, `force-graph` (Physik von d3-force, Canvas), kein UI-Framework.

| Datei | Aufgabe |
|---|---|
| `src/netz.ts` | Was hängt zusammen, was ist sichtbar (`sicht`) |
| `src/entwirren.ts` | Sucht die Anordnung mit den wenigsten Kreuzungen |
| `src/anordnung.ts` | Vorberechnete Anordnung oder Hintergrundprozess (`entwirrer.worker.ts`) |
| `src/physik.ts` | Federn zum Platz, Mitgehen beim Ziehen, Schweben, Biegen der Fäden |
| `src/graph.ts` | Lebenslauf der Knoten, Kamera, Hervorheben, Ruhepause |
| `src/zeichnen.ts` | Blasen, Fäden, Namen ohne Überlappung |
| `src/tafel.ts`, `src/suche.ts` | Text neben dem Netz, Suche |
| `src/main.ts` | Zustand und Adresse (`?firma=…&wahl=…&intern=1`) |

Kreuzungen: Die Startansichten (jede erfasste Firma, „Alle“, Hoch- und Querformat,
mit und ohne Konzernsitze) sind vorberechnet. Beim Weiterwandern rechnet der
Browser selbst. Die Tests zählen Kreuzungen und schlagen an, wenn eine
Anordnung fehlt oder veraltet ist.

## Befehle

```bash
npm run build && npm run preview -- --host 0.0.0.0
npm test          # Datenprüfungen und Typen
npm run anordnen  # nach jeder Datenänderung: Startansichten neu entwirren (data/anordnungen.json)
npm run e2e       # Playwright, Desktop und iPhone, braucht vorher den Build
```

## Stand der Erfassung

| Firma | Quelle der Mandate | Stand |
|---|---|---|
| Munich Re | Webseite „Mandate“ | erfasst |
| Siemens | Annual Financial Report 2026, S. 245 | erfasst |
| Deutsche Telekom | Lebensläufe auf der Webseite (neuer als der Annual Report 2025, ab S. 21: AXA und MVV sind beendet) | erfasst |
| Mercedes-Benz | Profilseiten der Mitglieder (neuer als der Jahresabschluss der AG 2025, S. 37–40), Beginn nur als Jahr | erfasst |
| Allianz | Geschäftsbericht 2025 der Allianz SE, PDF-Seite 10 (Namen nur als Bild lesbar), Besetzung von der Webseite (PDF des Nutzers vom 29.12.2026) | offen: Besetzung steht fest, es fehlen die Mandate der drei Neuen (Ellenbürger, Comini, Grote) |

Allianz, Besetzung am 29.12.2026 (12): Jörg Schneider (Vorsitz, seit Mai 2026),
Ralf P. Thomas und Gabriele Burkhardt-Berg (stellvertretend), Sophie Boissard,
Stephanie Bruce, Rashmy Chatterjee, Frank Ellenbürger, Nadine Brandl, Giovanni
Battista Comini, Lars Grote, Jean-Claude Le Goaër, Jürgen Lawrenz. Laut Webseite
haben Schneider und Burkhardt-Berg keine weiteren Mandate.
Beginn laut Seite „Amtszeiten“ (nur über die Websuche gelesen, noch zu prüfen):
Burkhardt-Berg 9.5.2012, Lawrenz 1.8.2015, Boissard 3.5.2017, Le Goaër 1.8.2018,
Chatterjee 4.5.2022, Schneider und Bruce 8.5.2024, Brandl August 2024 (Tag
offen), Thomas 8.5.2025, Ellenbürger, Comini und Grote 7.5.2026.
