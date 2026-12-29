// „Über die Daten“. Der Datenschutztext ist seit 29.12.2026 freigegeben. Änderungen daran brauchen eine neue Freigabe.
import { erfasste } from './netz.ts'
import { orgName } from './tafel.ts'

export const ueberText = () => `
  <form method="dialog"><button class="zu" aria-label="Schließen">✕</button></form>
  <h2 id="ueber-titel">Über die Daten</h2>
  <p>Das Netz zeigt, wo die Aufsichtsratsmitglieder einzelner Firmen sonst noch sitzen und wo sie arbeiten. Erfasst sind bisher:
    ${erfasste.map((o) => orgName(o.id)).join(', ')}.</p>
  <h3>Woher die Angaben kommen</h3>
  <p>Große Aktiengesellschaften müssen offenlegen, welche weiteren Mandate ihre Aufsichtsratsmitglieder haben (§ 285 Nr. 10 HGB).
    Genau diese Angaben stehen hier, von Hand übertragen aus Geschäftsberichten und von den Webseiten der Firmen.
    Quelle und Stand stehen bei jedem Eintrag. Fehler und inzwischen überholte Angaben sind möglich.</p>
  <h3>Was das Netz nicht zeigt</h3>
  <p>Firmen mit hellem Kreis sind nur über einzelne Personen bekannt. Dort sitzen noch andere, die hier fehlen.
    Eine fehlende Linie heißt also nicht, dass es keine Verbindung gibt.</p>
  <h3>Datenschutz</h3>
  <p>Zu den gezeigten Personen stehen hier nur Name, Titel, Hauptberuf, Mandate und deren Beginn, alles aus veröffentlichten Quellen.
    Zweck ist, die Öffentlichkeit über die Verflechtung großer Unternehmen zu informieren (Art. 6 Abs. 1 Buchst. f DSGVO).
    Gezeigte Personen können Auskunft und Berichtigung verlangen und der Darstellung widersprechen. Die Kontaktdaten stehen im
    <a href="https://www.patrick-banholzer.de/impressum/">Impressum</a>.</p>
  <p>Die Seite setzt keine Cookies, zählt keine Besuche und lädt nichts von anderen Anbietern nach. Sie liegt bei GitHub Pages. GitHub verarbeitet
    beim Abruf technische Daten wie die IP-Adresse.</p>`
