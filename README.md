# Wer sitzt wo?

Ein bewegliches Netz der Aufsichtsräte: Man wählt eine Firma und sieht, wo ihre
Aufsichtsratsmitglieder sonst noch sitzen und wo sie arbeiten, ohne Begrenzung
auf den DAX.

**https://aufsichtsraete.patrick-banholzer.de**

Erfasst sind bisher Allianz, Deutsche Telekom,
Mercedes-Benz, Munich Re und Siemens. Die Angaben stammen
von den Firmen selbst (Pflichtangaben nach § 285 Nr. 10 HGB und Webseiten) und
sind von Hand übertragen. Quelle und Stand stehen auf der Seite bei jedem
Eintrag. Fehler bitte als Issue melden.

## Eine Firma ergänzen

1. `data/companies/<firma>.yaml` anlegen, fehlende Firmen in `data/orgs.yaml` eintragen
2. `npm run anordnen` rechnet die Startansichten so, dass sich möglichst wenige Linien kreuzen
3. `npm test`, dann `npm run build && npm run e2e`

Lokal ansehen: `npm ci && npm run build && npm run preview`

Gebaut mit [force-graph](https://github.com/vasturiano/force-graph), Vite und
TypeScript. Code unter MIT-Lizenz.
