// Rechnet die Startansichten gründlich vor: npm run anordnen. Nötig nach jeder Änderung an den Daten.
import { spawn } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { availableParallelism } from 'node:os'
import { fileURLToPath } from 'node:url'
import { auftrag, schluessel, type Orte } from '../src/anordnung.ts'
import { entwirre } from '../src/entwirren.ts'
import { startansichten } from './startansichten.ts'

const datei = new URL('../data/anordnungen.json', import.meta.url)
const SEKUNDEN = 40

/** Bei „Alle“ sind die meisten Linien im Spiel. Dort suchen mehrere Prozesse mit verschiedenen Startwerten. */
const teile = (name: string) => (name.startsWith('alle') ? 6 : 1)

if (process.argv[2]) {
  const { sicht, format } = startansichten().find((a) => a.name === process.argv[2])!
  const a = auftrag(sicht, format)
  let bestes = entwirre(a.punkte, a.striche, a.verhaeltnis)
  const beginn = Date.now()
  for (let saat = 2 + 1000 * Number(process.argv[3]); bestes.rest > 0 && Date.now() - beginn < SEKUNDEN * 1000; saat++) {
    const e = entwirre(a.punkte, a.striche, a.verhaeltnis, { saat, runden: 10, umzuege: 4000 })
    if (e.rest < bestes.rest) bestes = e
  }
  const orte: Orte = Object.fromEntries([...bestes.orte].map(([id, p]) => [id, [Math.round(p.x), Math.round(p.y)]]))
  process.stdout.write(JSON.stringify({ rest: bestes.rest, orte }))
} else {
  const alt: Record<string, Orte> = existsSync(datei) ? JSON.parse(readFileSync(datei, 'utf8')) : {}
  const neu: Record<string, Orte> = {}
  const offen = startansichten().filter(({ name, sicht, format }) => {
    const s = schluessel(auftrag(sicht, format))
    if (alt[s]) neu[s] = alt[s]
    else return true
    console.log(`${name}: unverändert`)
  })
  const auftraege = offen.flatMap((a) => Array.from({ length: teile(a.name) }, (_, teil) => ({ ...a, teil })))
  const beste = new Map<string, number>()
  const eins = async () => {
    for (let a = auftraege.shift(); a; a = auftraege.shift()) {
      const { name, sicht, format, teil } = a
      const text = await new Promise<string>((ja, nein) => {
        const p = spawn('npx', ['tsx', fileURLToPath(import.meta.url), name, String(teil)], { stdio: ['ignore', 'pipe', 'inherit'] })
        let t = ''
        p.stdout.on('data', (d) => (t += d))
        p.on('close', (c) => (c ? nein(new Error(`${name}: Abbruch mit ${c}`)) : ja(t)))
      })
      const { rest, orte } = JSON.parse(text)
      if (rest >= (beste.get(name) ?? Infinity)) continue
      beste.set(name, rest)
      neu[schluessel(auftrag(sicht, format))] = orte
      console.log(`${name}: ${rest} Störungen`)
    }
  }
  await Promise.all(Array.from({ length: Math.max(1, availableParallelism() - 2) }, eins))
  writeFileSync(datei, '{\n' + Object.keys(neu).sort().map((k) => `${JSON.stringify(k)}:${JSON.stringify(neu[k])}`).join(',\n') + '\n}\n')
}
