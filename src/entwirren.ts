// Sucht eine Anordnung mit möglichst wenigen Kreuzungen. Das bewegliche Netz strebt danach sanft dorthin.
//
// 1. Mehrere Anläufe: Erst dürfen sich Knoten durchdringen, damit sich Schlaufen lösen, dann bekommen sie ihren Platz.
// 2. Der beste Anlauf wird verfeinert: Beteiligte einer Kreuzung ziehen samt Anhang um oder tauschen die Plätze.
//    Das wird rein geometrisch bewertet und ist deshalb schnell. Danach glättet die Physik.
import { forceCollide, forceLink, forceManyBody, forceSimulation, forceX, forceY, type SimulationNodeDatum } from 'd3-force'

export type Punkt = { id: string; r: number; person: boolean; erfasst: boolean; x?: number; y?: number }
export type Strich = { a: string; b: string }
type N = SimulationNodeDatum & Punkt & { x: number; y: number }

const wuerfel = (saat: number) => () => {
  saat = (saat + 0x6d2b79f5) | 0
  let t = Math.imul(saat ^ (saat >>> 15), 1 | saat)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

type P = { x: number; y: number }
const seite = (p: P, q: P, r: P) => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x)
const schneiden = (a: P, b: P, c: P, d: P) => seite(a, b, c) * seite(a, b, d) < 0 && seite(c, d, a) * seite(c, d, b) < 0
function abstand(k: P, a: P, b: P) {
  const dx = b.x - a.x, dy = b.y - a.y
  const t = Math.max(0, Math.min(1, ((k.x - a.x) * dx + (k.y - a.y) * dy) / (dx * dx + dy * dy || 1)))
  return Math.hypot(a.x + t * dx - k.x, a.y + t * dy - k.y)
}

/** Kreuzungen zählen voll, eine Linie durch eine fremde Blase ebenso: Beides liest sich wie eine falsche Verbindung. */
export function zaehle(knoten: Map<string, P & { r: number }>, striche: Strich[]) {
  let kreuzungen = 0
  let durchBlasen = 0
  const beteiligt = new Set<string>()
  for (let i = 0; i < striche.length; i++) {
    const { a, b } = striche[i]
    const A = knoten.get(a)!, B = knoten.get(b)!
    for (let j = i + 1; j < striche.length; j++) {
      const { a: c, b: d } = striche[j]
      if (a === c || b === d) continue
      if (schneiden(A, B, knoten.get(c)!, knoten.get(d)!)) {
        kreuzungen++
        beteiligt.add(a).add(b).add(c).add(d)
      }
    }
    for (const [id, k] of knoten)
      if (id !== a && id !== b && abstand(k, A, B) < k.r + 3) {
        durchBlasen++
        beteiligt.add(id).add(a)
      }
  }
  return { kreuzungen, durchBlasen, summe: kreuzungen + durchBlasen, beteiligt }
}

export type Ergebnis = { orte: Map<string, P>; rest: number }

export function entwirre(
  punkte: Punkt[],
  striche: Strich[],
  seitenverhaeltnis: number,
  { anlaeufe = 6, runden = 7, umzuege = 2600, saat = 1, melde }: { anlaeufe?: number; runden?: number; umzuege?: number; saat?: number; melde?: (e: Ergebnis) => void } = {},
): Ergebnis {
  const v = Math.min(2.4, Math.max(0.42, seitenverhaeltnis))
  const zufall = wuerfel(saat * 7919 + punkte.length)
  const nachbarn = new Map<string, string[]>(punkte.map((p) => [p.id, []]))
  const fremde = new Map<string, Strich[]>(punkte.map((p) => [p.id, []]))
  for (const s of striche) {
    nachbarn.get(s.a)!.push(s.b)
    nachbarn.get(s.b)!.push(s.a)
    fremde.get(s.a)!.push(s)
    fremde.get(s.b)!.push(s)
  }
  /** Nachbarn, die nur an diesem einen Knoten hängen. Sie ziehen immer mit um. */
  const anhang = new Map(punkte.map((p) => [p.id, p.person ? nachbarn.get(p.id)!.filter((n) => nachbarn.get(n)!.length === 1) : []]))
  const abstandSoll = (id: string, karte: Map<string, N>) => karte.get(id)!.r + (karte.get(id)!.erfasst ? 84 : 46)

  const ordne = (knoten: N[], schritte: number, start: number, geister: boolean) => {
    const sim = forceSimulation(knoten)
      .stop()
      .alpha(start)
      .alphaDecay(1 - 0.02 ** (1 / schritte))
      .velocityDecay(0.35)
      .force('link', forceLink<N, { source: string | N; target: string | N }>(striche.map((s) => ({ source: s.a, target: s.b }))).id((k) => k.id)
        .distance((l) => (l.target as N).r + ((l.target as N).erfasst ? 84 : 46))
        .strength(geister ? 0.7 : (l) => ((l.target as N).erfasst ? 0.25 : 0.5)))
      .force('charge', forceManyBody<N>().strength((k) => (k.person ? -190 : -200 - k.r * 7)).distanceMax(700))
      .force('x', forceX<N>(0).strength(0.045 / v))
      .force('y', forceY<N>(0).strength(0.045 * v))
    if (!geister) sim.force('platz', forceCollide<N>((k) => k.r + (k.person ? 17 : 10)).strength(0.8).iterations(2))
    sim.tick(schritte)
  }
  const alsMap = (k: N[]) => new Map(k.map((n) => [n.id, n]))
  const kopie = (k: N[]) => k.map((n): N => ({ ...n, vx: 0, vy: 0 }))

  let bestes: N[] | null = null
  let note = Infinity
  const nimmWennBesser = (k: N[]) => {
    const z = zaehle(alsMap(k), striche).summe
    if (z >= note) return
    note = z
    bestes = k
    melde?.({ orte: new Map(k.map((n) => [n.id, { x: n.x, y: n.y }])), rest: z })
  }

  // Schon sichtbare Knoten behalten im ersten Anlauf ihren Ort, damit beim Weiterwandern wenig umspringt.
  const bekannt = punkte.some((p) => p.x != null)
  for (let i = 0; i < anlaeufe && note > 0; i++) {
    const knoten = punkte.map((p): N => {
      if (bekannt && i < 2) {
        const an = p.x != null ? p : punkte.find((q) => q.x != null && nachbarn.get(p.id)!.includes(q.id))
        const streu = p.x != null ? 0 : 60
        if (an) return { ...p, x: an.x! + (zufall() - 0.5) * streu, y: an.y! + (zufall() - 0.5) * streu }
      }
      return { ...p, x: (zufall() - 0.5) * 700 * Math.sqrt(v), y: (zufall() - 0.5) * (700 / Math.sqrt(v)) }
    })
    if (!(bekannt && i === 0)) ordne(knoten, 120, 1, true)
    ordne(knoten, 110, 0.7, false)
    nimmWennBesser(knoten)
  }

  /** Was einen Satz bewegter Knoten stört: Kreuzungen, Linien durch Blasen, Gedränge und zu lange Fäden. */
  const stoerung = (bewegt: Set<string>, karte: Map<string, N>) => {
    const eigene = new Set([...bewegt].flatMap((id) => fremde.get(id)!))
    let s = 0
    for (const e of eigene) {
      const A = karte.get(e.a)!, B = karte.get(e.b)!
      s += Math.max(0, Math.hypot(A.x - B.x, A.y - B.y) / abstandSoll(e.b, karte) - 1.2) * 0.25
      for (const f of striche) if (!eigene.has(f) && f.a !== e.a && f.b !== e.b && schneiden(A, B, karte.get(f.a)!, karte.get(f.b)!)) s++
      for (const [id, k] of karte) if (id !== e.a && id !== e.b && abstand(k, A, B) < k.r + 6) s++
    }
    for (const id of bewegt) {
      const k = karte.get(id)!
      for (const [andere, q] of karte) {
        if (bewegt.has(andere)) continue
        const eng = k.r + q.r + 14 - Math.hypot(k.x - q.x, k.y - q.y)
        if (eng > 0) s += 0.3 + eng / 40
      }
      for (const f of striche) if (!eigene.has(f) && abstand(k, karte.get(f.a)!, karte.get(f.b)!) < k.r + 6) s++
    }
    return s
  }

  for (let runde = 0; runde < runden && note > 0; runde++) {
    const knoten = kopie(bestes!)
    const karte = alsMap(knoten)
    let kandidaten: string[] = []
    for (let i = 0; i < umzuege; i++) {
      if (i % 60 === 0) {
        const z = zaehle(karte, striche)
        if (!z.summe) break
        kandidaten = [...z.beteiligt].flatMap((id) => (karte.get(id)!.erfasst ? nachbarn.get(id)! : [id]))
      }
      const id = kandidaten[Math.floor(zufall() * kandidaten.length)]
      const wer = karte.get(id)!
      const hitze = 0.9 * (1 - i / umzuege) ** 2
      const gruppe = (x: string) => [x, ...anhang.get(x)!]
      const neu = new Map<string, P>()
      const verschiebe = (x: string, dx: number, dy: number, dreh = 0) => {
        const m = karte.get(x)!
        for (const g of gruppe(x)) {
          const k = karte.get(g)!
          const rx = k.x - m.x, ry = k.y - m.y
          neu.set(g, { x: m.x + dx + rx * Math.cos(dreh) - ry * Math.sin(dreh), y: m.y + dy + rx * Math.sin(dreh) + ry * Math.cos(dreh) })
        }
      }
      const an = nachbarn.get(id)!
      const mitte = karte.get(an[Math.floor(zufall() * an.length)])!
      const art = zufall()
      const drehung = (p: P) => Math.atan2(p.y - mitte.y, p.x - mitte.x)
      if (wer.person && mitte.erfasst && art < 0.45) {
        // Zwei Personen derselben Firma tauschen die Plätze.
        const andere = nachbarn.get(mitte.id)!.filter((x) => x !== id)
        const b = karte.get(andere[Math.floor(zufall() * andere.length)])
        if (!b) continue
        const w = drehung(b) - drehung(wer)
        verschiebe(id, b.x - wer.x, b.y - wer.y, w)
        verschiebe(b.id, wer.x - b.x, wer.y - b.y, -w)
      } else {
        // Umzug an eine andere Stelle rund um einen Nachbarn, auch mal weiter nach außen.
        const w = zufall() * Math.PI * 2
        const weit = abstandSoll(wer.person ? mitte.id : id, karte) * (0.85 + zufall() * 1.1)
        const ort = { x: mitte.x + Math.cos(w) * weit, y: mitte.y + Math.sin(w) * weit }
        verschiebe(id, ort.x - wer.x, ort.y - wer.y, w - drehung(wer))
      }
      const bewegt = new Set(neu.keys())
      const vorher = stoerung(bewegt, karte)
      const alt = [...neu.keys()].map((g) => [g, karte.get(g)!.x, karte.get(g)!.y] as const)
      for (const [g, o] of neu) Object.assign(karte.get(g)!, o)
      const nachher = stoerung(bewegt, karte)
      if (nachher > vorher && zufall() >= Math.exp((vorher - nachher) / Math.max(hitze, 1e-3))) for (const [g, x, y] of alt) Object.assign(karte.get(g)!, { x, y })
    }
    const roh = kopie(knoten)
    ordne(knoten, 70, 0.22, false)
    nimmWennBesser(knoten)
    // Manchmal zieht das Glätten eine Kreuzung wieder hinein. Dann ist sanfteres Glätten besser.
    ordne(roh, 40, 0.07, false)
    nimmWennBesser(roh)
  }
  return { orte: new Map(bestes!.map((k) => [k.id, { x: k.x, y: k.y }])), rest: note }
}
