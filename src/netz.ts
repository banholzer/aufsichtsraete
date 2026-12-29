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

export type Sicht = { knoten: Set<string>; kanten: Kante[] }

/**
 * Sichtbar sind die aufgeklappten Firmen, ihre Personen und alles, wo diese Personen sonst noch sitzen.
 * Konzerninterne Verbindungen fehlen, solange der Schalter aus ist, außer bei einer Firma, die selbst aufgeklappt ist.
 */
export function sicht(offen: ReadonlySet<string>, intern: boolean): Sicht {
  const gilt = (k: Kante) => intern || !k.intern || offen.has(k.org)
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
