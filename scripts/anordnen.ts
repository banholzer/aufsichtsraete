// Rechnet die Startansichten gründlich vor: npm run anordnen. Nötig nach jeder Änderung an den Daten.
import { spawn } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { availableParallelism } from 'node:os'
import { fileURLToPath } from 'node:url'
import { auftrag, schluessel, type Orte } from '../src/anordnung.ts'
import { entwirre, zaehle } from '../src/entwirren.ts'
import { startansichten } from './startansichten.ts'

const datei = new URL('../data/anordnungen.json', import.meta.url)
const PROZESSE = Math.max(1, availableParallelism() - 2)

/** Bei „Alle“ sind die meisten Linien im Spiel. Dort suchen mehrere Prozesse mit verschiedenen Startwerten. */
const teile = (name: string) => (name.startsWith('alle') ? PROZESSE : 1)

// Zwei Stufen: Erst sucht jeder Prozess breit nach einem guten Anfang. Dann vertiefen alle den besten Fund.
type Fund = { rest: number; orte: Orte }
type Arbeit = { name: string; teil: number; sekunden: number; von?: Orte }

if (process.argv[2] === '--arbeit') {
  const { name, teil, sekunden, von }: Arbeit = JSON.parse(readFileSync(0, 'utf8'))
  const { sicht, format } = startansichten().find((a) => a.name === name)!
  const a = auftrag(sicht, format)
  const frist = Date.now() + sekunden * 1000
  const ab = (orte: Orte) => a.punkte.map((p) => ({ ...p, x: orte[p.id][0], y: orte[p.id][1] }))
  const runde = (orte: Orte): Fund => ({ rest: zaehle(new Map(ab(orte).map((p) => [p.id, p])), a.striche).summe, orte })
  let bestes = von && runde(von)
  for (let saat = 1 + 1000 * teil; !bestes || (bestes.rest > 0 && Date.now() < frist); saat++) {
    const e = von
      ? entwirre(ab(bestes!.orte), a.striche, a.verhaeltnis, { saat, runden: 2, umzuege: 6000, vertiefen: true, frist })
      : entwirre(a.punkte, a.striche, a.verhaeltnis, { saat, runden: name.startsWith('alle') ? 2 : 10, umzuege: 4000 })
    // Gespeichert wird auf ganze Punkte gerundet, also zählt auch das gerundete Ergebnis.
    const f = runde(Object.fromEntries([...e.orte].map(([id, p]) => [id, [Math.round(p.x), Math.round(p.y)]])))
    if (!bestes || f.rest <= bestes.rest) bestes = f
  }
  process.stdout.write(JSON.stringify(bestes))
} else {
  // „npm run anordnen -- alle“ verbessert Ansichten weiter, deren Name so anfängt, auch wenn sie noch gültig sind.
  const weiter = process.argv[2]
  const alt: Record<string, Orte> = existsSync(datei) ? JSON.parse(readFileSync(datei, 'utf8')) : {}
  const neu: Record<string, Orte> = {}
  let laufend = 0
  const warten: (() => void)[] = []
  const rechne = async (arbeit: Arbeit) => {
    if (laufend >= PROZESSE) await new Promise<void>((frei) => warten.push(frei))
    else laufend++
    try {
      return await new Promise<Fund>((ja, nein) => {
        const p = spawn('npx', ['tsx', fileURLToPath(import.meta.url), '--arbeit'], { stdio: ['pipe', 'pipe', 'inherit'] })
        let t = ''
        p.stdout.on('data', (d) => (t += d))
        p.on('close', (c) => (c ? nein(new Error(`${arbeit.name}: Abbruch mit ${c}`)) : ja(JSON.parse(t))))
        p.stdin.end(JSON.stringify(arbeit))
      })
    } finally {
      const naechster = warten.shift()
      if (naechster) naechster()
      else laufend--
    }
  }
  const alle = async (name: string, sekunden: number, von?: Orte) =>
    (await Promise.all(Array.from({ length: teile(name) }, (_, teil) => rechne({ name, teil, sekunden, von })))).sort((a, b) => a.rest - b.rest)[0]

  await Promise.all(
    startansichten().map(async ({ name, sicht, format }) => {
      const s = schluessel(auftrag(sicht, format))
      const da = alt[s]
      if (da && !(weiter && name.startsWith(weiter))) return void (neu[s] = da)
      let fund = await alle(name, 20)
      if (da) {
        const bisher = await rechne({ name, teil: 0, sekunden: 0, von: da })
        if (bisher.rest <= fund.rest) fund = bisher
      }
      const start = fund.rest
      for (let i = 0; i < 2 && fund.rest > 0; i++) fund = await alle(name, 15, fund.orte)
      neu[s] = fund.orte
      console.log(`${name}: ${start} → ${fund.rest} Störungen`)
    }),
  )
  writeFileSync(datei, '{\n' + Object.keys(neu).sort().map((k) => `${JSON.stringify(k)}:${JSON.stringify(neu[k])}`).join(',\n') + '\n}\n')
}
