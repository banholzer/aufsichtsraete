// Das Netz als Nachschlagewerk: wer hängt mit wem zusammen, und was davon ist gerade zu sehen.
import daten from './generated/graph.json'
import type { Kante, Netz, Org, Person } from './typen.ts'

export const netz = daten as unknown as Netz

export const orgs = new Map<string, Org>(netz.orgs.map((o) => [o.id, o]))
export const personen = new Map<string, Person>(netz.personen.map((p) => [p.id, p]))
export const erfasste = netz.orgs.filter((o) => o.erfasst).sort((a, b) => a.kurz.localeCompare(b.kurz, 'de'))

const gruppiert = (feld: 'person' | 'org') => {
  const m = new Map<string, Kante[]>()
  for (const k of netz.kanten) m.set(k[feld], [...(m.get(k[feld]) ?? []), k])
  return m
}
const nachPerson = gruppiert('person')
const nachOrg = gruppiert('org')
export const kantenVonPerson = (id: string) => nachPerson.get(id) ?? []
export const kantenVonOrg = (id: string) => nachOrg.get(id) ?? []

/** Knotenkennungen tragen ihre Art im Namen: „o:siemens“, „p:roland-busch“. */
export const oid = (id: string) => 'o:' + id
export const pid = (id: string) => 'p:' + id
export const istOrg = (knoten: string) => knoten.startsWith('o:')
export const roh = (knoten: string) => knoten.slice(2)
export const gibtEs = (knoten: string) => (istOrg(knoten) ? orgs.has(roh(knoten)) : personen.has(roh(knoten)))

// Töchter, in deren Aufsichtsrat genau das Gremium der erfassten Mutter sitzt (Mercedes-Benz AG).
// Gezeichnet wären das nur lauter Doppellinien. Darum steht es in der Tafel und nicht im Netz.
const zwilling = new Map<string, string>()
for (const t of netz.orgs) {
  if (!t.konzern || t.erfasst || !orgs.get(t.konzern)?.erfasst) continue
  const dort = new Set(kantenVonOrg(t.id).map((k) => k.person))
  const hier = kantenVonOrg(t.konzern).filter((k) => k.mandat).map((k) => k.person)
  if (hier.length === dort.size && hier.every((p) => dort.has(p))) zwilling.set(t.id, t.konzern)
}
/** Führt von einer Tochter mit deckungsgleichem Gremium zur Mutter, sonst zur Firma selbst. */
export const haupt = (org: string) => zwilling.get(org) ?? org
export const zwillingeVon = (org: string) => [...zwilling].filter(([, m]) => m === org).map(([t]) => t)

export type Sicht = { knoten: Set<string>; kanten: Kante[] }

/**
 * Sichtbar sind die aufgeklappten Firmen, ihre Personen und alles, wo diese Personen sonst noch sitzen.
 * Konzerninterne Verbindungen fehlen, solange der Schalter aus ist, außer die Tochter ist selbst aufgeklappt
 * oder über jemand anderen ohnehin im Bild (KfW Capital über Munich Re).
 */
export function sicht(offen: ReadonlySet<string>, intern: boolean): Sicht {
  const gilt = (k: Kante) => !zwilling.has(k.org) && (intern || !k.intern || offen.has(k.org))
  const knoten = new Set<string>()
  const kanten = new Map<string, Kante>()
  for (const org of offen) {
    knoten.add(oid(org))
    for (const k of kantenVonOrg(org)) {
      knoten.add(pid(k.person))
      for (const w of kantenVonPerson(k.person)) {
        if (!gilt(w)) continue
        knoten.add(oid(w.org))
        kanten.set(w.id, w)
      }
    }
  }
  for (const p of knoten) {
    if (istOrg(p)) continue
    for (const w of kantenVonPerson(roh(p))) if (w.intern && !zwilling.has(w.org) && knoten.has(oid(w.org))) kanten.set(w.id, w)
  }
  return { knoten, kanten: [...kanten.values()] }
}

/** Wie viele Personen einer Firma noch nicht im Bild sind. */
export const verborgen = (org: string, s: Sicht) => kantenVonOrg(org).filter((k) => !s.knoten.has(pid(k.person))).length

/** Größe eines Knotens. Steht hier, weil Bild und Anordnung dieselbe brauchen. */
export function radius(knoten: string) {
  const id = roh(knoten)
  if (!istOrg(knoten)) return kantenVonPerson(id).filter((k) => !k.intern).length > 1 ? 8.5 : 5.5
  return orgs.get(id)!.erfasst ? 46 : 29 + Math.min(12, (kantenVonOrg(id).length - 1) * 4)
}
