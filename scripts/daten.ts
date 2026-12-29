// Liest und prüft die YAML-Dateien und macht daraus das Netz.
import { z } from 'zod'
import type { Kante, Netz, Org, Person, Quelle } from '../src/typen.ts'

const kennung = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'Kennung: nur a-z, 0-9 und Bindestrich')
const rolle = z.enum(['vorsitz', 'stellvertretung', 'mitglied']).default('mitglied')

const orgSchema = z.strictObject({
  name: z.string().min(2),
  kurz: z.string().min(2),
  sitz: z.string().min(2).optional(),
  art: z.enum(['firma', 'organisation']).default('firma'),
  boerse: z.boolean().default(false),
  konzern: kennung.optional(),
})

const quelleSchema = z.strictObject({
  titel: z.string().min(5),
  url: z.url({ protocol: /^https$/ }),
  seite: z.int().positive().optional(),
  stand: z.string().regex(/^\d{4}-\d{2}$/, 'Stand: JJJJ-MM'),
  abgerufen: z.iso.date(),
})

const mandatSchema = z.strictObject({ org: kennung, rolle, quelle: z.string().default('mandate') })

const firmaSchema = z.strictObject({
  firma: kennung,
  groesse: z.int().positive(),
  quellen: z.record(z.string(), quelleSchema),
  mitglieder: z.array(
    z.strictObject({
      id: kennung,
      name: z.string().min(3),
      titel: z.string().optional(),
      rolle,
      seite: z.enum(['anteilseigner', 'arbeitnehmer']),
      // Manche Firmen nennen nur das Jahr.
      seit: z.union([z.iso.date(), z.string().regex(/^\d{4}(-(0[1-9]|1[0-2]))?$/, 'seit: JJJJ, JJJJ-MM oder JJJJ-MM-TT')]),
      quelle: z.string().default('mitglieder'),
      beruf: z.strictObject({ text: z.string().min(3), org: kennung.optional(), quelle: z.string().default('mitglieder') }),
      mandate: z.array(mandatSchema).default([]),
    }),
  ),
})

export type Eingabe = { orgs: unknown; firmen: { datei: string; inhalt: unknown }[] }

export class Datenfehler extends Error {
  constructor(readonly fehler: string[]) {
    super('Fehler in den Daten:\n' + fehler.map((f) => '  - ' + f).join('\n'))
  }
}

export function baueNetz({ orgs: rohOrgs, firmen: rohFirmen }: Eingabe): Netz {
  const fehler: string[] = []
  const lies = <T>(schema: z.ZodType<T>, wert: unknown, wo: string): T | undefined => {
    const r = schema.safeParse(wert)
    if (r.success) return r.data
    for (const i of r.error.issues) fehler.push(`${wo}: ${i.path.join('.')}: ${i.message}`)
    return undefined
  }

  const katalog = lies(z.record(kennung, orgSchema), rohOrgs, 'orgs.yaml') ?? {}
  const firmen = rohFirmen.flatMap(({ datei, inhalt }) => {
    const f = lies(firmaSchema, inhalt, datei)
    return f ? [{ datei, ...f }] : []
  })
  if (fehler.length) throw new Datenfehler(fehler)

  const namen = new Map<string, string>()
  for (const [id, o] of Object.entries(katalog)) {
    const n = o.name.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')
    if (namen.has(n)) fehler.push(`orgs.yaml: ${id} und ${namen.get(n)} haben denselben Namen`)
    namen.set(n, id)
    if (o.konzern && !katalog[o.konzern]) {
      // Eine Mutter, die selbst nicht im Netz steht, ist ein Tippfehler oder fehlt noch.
      fehler.push(`orgs.yaml: ${id} nennt den unbekannten Konzern ${o.konzern}`)
    }
  }

  const erfasst = new Map(firmen.map((f) => [f.firma, new Set(f.mitglieder.map((m) => m.id))]))
  const quellen: Record<string, Quelle> = {}
  const personen = new Map<string, Person>()
  const kanten = new Map<string, Kante>()

  const kante = (person: string, org: string) => {
    const id = `${person}>${org}`
    if (!kanten.has(id)) kanten.set(id, { id, person, org, intern: false })
    return kanten.get(id)!
  }

  for (const f of firmen) {
    const wo = f.datei
    if (!katalog[f.firma]) fehler.push(`${wo}: Firma ${f.firma} fehlt in orgs.yaml`)
    if (f.mitglieder.length !== f.groesse)
      fehler.push(`${wo}: ${f.mitglieder.length} Mitglieder erfasst, laut Quelle sind es ${f.groesse}`)
    if (new Set(f.mitglieder.map((m) => m.id)).size !== f.mitglieder.length) fehler.push(`${wo}: eine Person steht doppelt da`)
    if (f.mitglieder.filter((m) => m.rolle === 'vorsitz').length !== 1) fehler.push(`${wo}: genau eine Person hat den Vorsitz`)

    for (const [k, q] of Object.entries(f.quellen)) quellen[`${f.firma}/${k}`] = q
    const quelle = (k: string, wofuer: string) => {
      if (!f.quellen[k]) fehler.push(`${wo}: ${wofuer}: Quelle „${k}“ gibt es nicht`)
      return `${f.firma}/${k}`
    }

    for (const m of f.mitglieder) {
      const bisher = personen.get(m.id)
      if (bisher && bisher.name !== m.name) fehler.push(`${wo}: ${m.id} heißt anderswo „${bisher.name}“`)
      const p: Person = {
        id: m.id,
        name: m.name,
        titel: m.titel,
        beruf: m.beruf.text,
        berufQuelle: quelle(m.beruf.quelle, m.name),
      }
      // Steht eine Person in mehreren Dateien, gilt die Berufsangabe mit dem jüngeren Stand.
      if (!bisher || (quellen[bisher.berufQuelle]?.stand ?? '') < (quellen[p.berufQuelle]?.stand ?? '')) personen.set(m.id, p)

      const sitz = kante(m.id, f.firma)
      sitz.mandat = { rolle: m.rolle, quelle: quelle(m.quelle, m.name), seite: m.seite, seit: m.seit }

      if (m.beruf.org) {
        if (!katalog[m.beruf.org]) fehler.push(`${wo}: ${m.name}: ${m.beruf.org} fehlt in orgs.yaml`)
        else if (m.beruf.org === f.firma) fehler.push(`${wo}: ${m.name}: Beruf bei der eigenen Firma ohne „org“ angeben`)
        else kante(m.id, m.beruf.org).beruf = { quelle: p.berufQuelle }
      }
      for (const x of m.mandate) {
        if (!katalog[x.org]) {
          fehler.push(`${wo}: ${m.name}: ${x.org} fehlt in orgs.yaml`)
          continue
        }
        const gremium = erfasst.get(x.org)
        if (gremium && !gremium.has(m.id))
          fehler.push(`${wo}: ${m.name} sitzt laut Quelle bei ${x.org}, fehlt dort aber`)
        const k = kante(m.id, x.org)
        // Die Angabe der Firma selbst (mit Seite und Beginn) geht vor.
        if (!k.mandat?.seit) k.mandat = { rolle: x.rolle, quelle: quelle(x.quelle, m.name) }
      }
    }
  }
  if (fehler.length) throw new Datenfehler(fehler)

  for (const k of kanten.values()) {
    const o = katalog[k.org]
    k.intern = !!o.konzern && !o.boerse && !erfasst.has(k.org) && kanten.has(`${k.person}>${o.konzern}`)
  }

  const benutzt = new Set([...kanten.values()].map((k) => k.org))
  const orgs: Org[] = Object.entries(katalog)
    .filter(([id]) => benutzt.has(id))
    .map(([id, o]) => ({ id, ...o, erfasst: erfasst.has(id) }))
  return { orgs, personen: [...personen.values()], kanten: [...kanten.values()], quellen }
}
