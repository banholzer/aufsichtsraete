import { readdirSync, readFileSync } from 'node:fs'
import { parse } from 'yaml'
import { describe, expect, it } from 'vitest'
import { baueNetz } from '../scripts/daten.ts'
import { startansichten } from '../scripts/startansichten.ts'
import { auftrag, schluessel, type Orte } from '../src/anordnung.ts'
import { zaehle } from '../src/entwirren.ts'
import { haupt, sicht as sichtVon } from '../src/netz.ts'

const lies = (p: string) => parse(readFileSync(new URL('../data/' + p, import.meta.url), 'utf8'))
const echte = () => ({
  orgs: lies('orgs.yaml'),
  firmen: readdirSync(new URL('../data/companies/', import.meta.url)).map((datei) => ({ datei, inhalt: lies('companies/' + datei) })),
})

const klein = (): any => ({
  orgs: {
    mutter: { name: 'Mutter AG', kurz: 'Mutter', sitz: 'Bonn', boerse: true },
    tochter: { name: 'Tochter GmbH', kurz: 'Tochter', sitz: 'Bonn', konzern: 'mutter' },
    fremd: { name: 'Fremd AG', kurz: 'Fremd', sitz: 'Ulm' },
  },
  firmen: [{
    datei: 'mutter.yaml',
    inhalt: {
      firma: 'mutter', groesse: 2,
      quellen: Object.fromEntries(['mandate', 'mitglieder'].map((k) => [k, { titel: 'Bericht 2025', url: 'https://example.org/b.pdf', stand: '2025-12', abgerufen: '2026-01-02' }])),
      mitglieder: [
        { id: 'a-eins', name: 'A Eins', rolle: 'vorsitz', seite: 'anteilseigner', seit: '2020-01-01', beruf: { text: 'Vorstand der Fremd AG', org: 'fremd' }, mandate: [{ org: 'tochter' }] },
        { id: 'b-zwei', name: 'B Zwei', seite: 'arbeitnehmer', seit: '2021-01-01', beruf: { text: 'Betriebsrat' } },
      ],
    },
  }],
})
const mit = (aendere: (e: any) => void) => {
  const e = klein()
  aendere(e)
  return () => baueNetz(e)
}

describe('Prüfungen', () => {
  it('nimmt richtige Daten an und erkennt konzerninterne Sitze', () => {
    const n = baueNetz(klein())
    expect(n.kanten.find((k) => k.org === 'tochter')!.intern).toBe(true)
    expect(n.kanten.find((k) => k.org === 'fremd')).toMatchObject({ intern: false, beruf: { quelle: 'mutter/mitglieder' } })
    expect(n.orgs.filter((o) => o.erfasst).map((o) => o.id)).toEqual(['mutter'])
  })
  it('lehnt falsche Daten ab', () => {
    const m = (e: any) => e.firmen[0].inhalt.mitglieder
    expect(mit((e) => (e.firmen[0].inhalt.groesse = 3))).toThrow(/2 Mitglieder erfasst, laut Quelle sind es 3/)
    expect(mit((e) => delete e.firmen[0].inhalt.quellen.mandate)).toThrow(/Quelle „mandate“ gibt es nicht/)
    expect(mit((e) => (m(e)[0].mandate[0].org = 'unbekannt'))).toThrow(/unbekannt fehlt in orgs.yaml/)
    expect(mit((e) => (e.orgs.zwilling = { name: 'FREMD AG', kurz: 'Fremd', sitz: 'Ulm' }))).toThrow(/denselben Namen/)
    expect(mit((e) => (m(e)[1].rolle = 'vorsitz'))).toThrow(/genau eine Person hat den Vorsitz/)
    expect(mit((e) => (m(e)[1].geburtstag = '1970-01-01'))).toThrow(/geburtstag/)
  })
  it('macht die Gegenprobe zwischen zwei erfassten Firmen', () => {
    const e = klein()
    const zweite = structuredClone(e.firmen[0])
    zweite.datei = 'fremd.yaml'
    Object.assign(zweite.inhalt, { firma: 'fremd', groesse: 1, mitglieder: [{ id: 'c-drei', name: 'C Drei', rolle: 'vorsitz', seite: 'anteilseigner', seit: '2020-01-01', beruf: { text: 'Selbstständig' }, mandate: [{ org: 'mutter' }] }] })
    e.firmen.push(zweite)
    expect(() => baueNetz(e)).toThrow(/C Drei sitzt laut Quelle bei mutter, fehlt dort aber/)
  })
})

describe('Die echten Daten', () => {
  const n = baueNetz(echte())
  const hat = (p: string, o: string, feld: 'mandat' | 'beruf') => n.kanten.some((k) => k.person === p && k.org === o && k[feld])
  it('enthalten die bekannten Verbindungen', () => {
    expect(hat('roland-busch', 'munich-re', 'mandat')).toBe(true)
    expect(hat('roland-busch', 'siemens', 'beruf')).toBe(true)
    expect(hat('timotheus-hoettges', 'telekom', 'beruf')).toBe(true)
    expect(hat('frank-appel', 'telekom', 'mandat')).toBe(true)
    expect(hat('ralf-thomas', 'siemens-healthineers', 'mandat')).toBe(true)
    expect(hat('nadine-brandl', 'verdi', 'beruf')).toBe(true)
    expect(hat('timotheus-hoettges', 'mercedes-benz', 'mandat')).toBe(true)
    expect(hat('jens-weidmann', 'commerzbank', 'mandat')).toBe(true)
    expect(hat('victoria-ossadnik', 'linde', 'mandat')).toBe(true)
    expect(hat('grazia-vittadini', 'lufthansa', 'beruf') && hat('carsten-spohr', 'lufthansa', 'beruf')).toBe(true)
  })
  it('sind in jedem mitbestimmten Gremium zur Hälfte Arbeitnehmer', () => {
    for (const o of n.orgs.filter((x) => x.erfasst)) {
      const sitze = n.kanten.filter((k) => k.org === o.id && k.mandat)
      expect(sitze.filter((k) => k.mandat!.seite === 'arbeitnehmer').length, o.name).toBe(sitze.length / 2)
    }
  })
})

describe('Vorberechnete Anordnungen', () => {
  const alle: Record<string, Orte> = JSON.parse(readFileSync(new URL('../data/anordnungen.json', import.meta.url), 'utf8'))
  it.each(startansichten().map((a) => [a.name, a] as const))('%s: vorhanden und entwirrt', (name, { sicht, format }) => {
    const a = auftrag(sicht, format)
    const orte = alle[schluessel(a)]
    expect(orte, 'fehlt oder ist veraltet, bitte „npm run anordnen“').toBeDefined()
    const z = zaehle(new Map(a.punkte.map((p) => [p.id, { x: orte[p.id][0], y: orte[p.id][1], r: p.r }])), a.striche)
    expect(z.kreuzungen, name).toBeLessThanOrEqual(name.startsWith('alle') ? 8 : 1)
  })
})

describe('Töchter mit deckungsgleichem Gremium', () => {
  it('stehen nicht im Netz und führen zur Mutter', () => {
    expect(haupt('mercedes-benz-ag')).toBe('mercedes-benz')
    expect(haupt('siemens-healthineers')).toBe('siemens-healthineers')
    const s = sichtVon(new Set(['mercedes-benz']), true)
    expect(s.knoten.has('o:mercedes-benz-ag')).toBe(false)
    expect(s.knoten.has('o:airbus-defence')).toBe(true)
  })
  it('eine Tochter, die ohnehin im Bild ist, bekommt auch ihre internen Linien', () => {
    const kante = (firmen: string[]) => sichtVon(new Set(firmen), false).kanten.some((k) => k.id === 'stefan-wintels>kfw-capital')
    expect(kante(['telekom'])).toBe(false)
    expect(kante(['telekom', 'munich-re'])).toBe(true)
  })
})
