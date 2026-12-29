// Woher die Plätze kommen: vorberechnet (Startansichten) oder live aus dem Hintergrundprozess.
import type { Punkt, Strich } from './entwirren.ts'
import { istOrg, oid, orgs, pid, radius, roh, type Sicht } from './netz.ts'

export type Format = 'quer' | 'hoch'
export const verhaeltnis: Record<Format, number> = { quer: 1.25, hoch: 0.45 }
export type Orte = Record<string, [number, number]>
export type Auftrag = { punkte: Punkt[]; striche: Strich[]; verhaeltnis: number; saaten: number }

export function auftrag(s: Sicht, format: Format, bisher?: (id: string) => { x: number; y: number } | undefined): Auftrag {
  return {
    punkte: [...s.knoten].sort().map((id) => ({ id, r: radius(id), person: !istOrg(id), erfasst: istOrg(id) && orgs.get(roh(id))!.erfasst, ...bisher?.(id) })),
    striche: s.kanten.map((k) => ({ a: pid(k.person), b: oid(k.org) })).sort((x, y) => (x.a + x.b < y.a + y.b ? -1 : 1)),
    verhaeltnis: verhaeltnis[format],
    saaten: 6,
  }
}

/** Ändern sich Knoten, Größen oder Verbindungen, ändert sich der Schlüssel, und die alte Anordnung gilt nicht mehr. */
export function schluessel(a: Auftrag) {
  const t = a.verhaeltnis + '|' + a.punkte.map((p) => p.id + p.r).join() + '|' + a.striche.map((s) => s.a + s.b).join()
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57
  for (let i = 0; i < t.length; i++) {
    h1 = Math.imul(h1 ^ t.charCodeAt(i), 2654435761)
    h2 = Math.imul(h2 ^ t.charCodeAt(i), 1597334677)
  }
  return (h1 >>> 0).toString(36) + (h2 >>> 0).toString(36)
}
