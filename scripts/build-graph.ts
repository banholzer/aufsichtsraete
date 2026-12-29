import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { parse } from 'yaml'
import { baueNetz, Datenfehler } from './daten.ts'

const wurzel = new URL('../', import.meta.url)
const lies = (pfad: string) => parse(readFileSync(new URL(pfad, wurzel), 'utf8'))

try {
  const netz = baueNetz({
    orgs: lies('data/orgs.yaml'),
    firmen: readdirSync(new URL('data/companies/', wurzel))
      .filter((d) => d.endsWith('.yaml'))
      .sort()
      .map((datei) => ({ datei, inhalt: lies('data/companies/' + datei) })),
  })
  mkdirSync(new URL('src/generated/', wurzel), { recursive: true })
  writeFileSync(new URL('src/generated/graph.json', wurzel), JSON.stringify(netz))
  const erfasst = netz.orgs.filter((o) => o.erfasst).length
  console.log(`${erfasst} Firmen erfasst, ${netz.personen.length} Personen, ${netz.orgs.length} Firmen und Organisationen, ${netz.kanten.length} Verbindungen`)
} catch (e) {
  if (!(e instanceof Datenfehler)) throw e
  console.error(e.message)
  process.exit(1)
}
