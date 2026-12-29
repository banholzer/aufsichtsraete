// Das bewegliche Netz: hält die Knoten am Leben, führt die Kamera und meldet, was angetippt wurde.
import ForceGraph from 'force-graph'
import vorberechnet from '../data/anordnungen.json'
import { auftrag, schluessel, type Format, type Orte } from './anordnung.ts'
import { zaehle } from './entwirren.ts'
import { istOrg, oid, orgs, personen, pid, radius, roh, verborgen, type Sicht } from './netz.ts'
import { biege, stelleKraefteEin, type Zug } from './physik.ts'
import type { Kante, Org, Person } from './typen.ts'
import { leseFarben, maleFaden, maleKnoten, maleNamen } from './zeichnen.ts'

export type Knoten = {
  id: string; org?: Org; person?: Person; r: number; phase: number
  /** Größe 0…1 mit Schwung, damit neue Knoten aufspringen */
  s: number; vs: number
  hell: number; schrift: number; geht: boolean; mehr: number
  innen?: { zeilen: string[]; groesse: number }; breite?: number; ueber?: boolean
  x?: number; y?: number; vx?: number; vy?: number
  /** Sein Platz in der entwirrten Anordnung */
  zx?: number; zy?: number
}
export type Faden = { id: string; kante: Kante; source: string | Knoten; target: string | Knoten; wach: number; bogen: number; __controlPoints?: number[] | null }

const ruhig = matchMedia('(prefers-reduced-motion: reduce)')
const grob = matchMedia('(pointer: coarse)')
const PAUSE_NACH = 60_000

const zufall = (id: string) => {
  let h = 2166136261
  for (const z of id) h = Math.imul(h ^ z.charCodeAt(0), 16777619)
  return ((h >>> 0) % 10_000) / 10_000
}

function neuerKnoten(id: string): Knoten {
  const z = zufall(id)
  const basis = { id, phase: z * Math.PI * 2, s: ruhig.matches ? 1 : 0, vs: 0, hell: 1, schrift: 0, geht: false, mehr: 0 }
  return { ...basis, r: radius(id), ...(istOrg(id) ? { org: orgs.get(roh(id))! } : { person: personen.get(roh(id))! }) }
}

export class Netzbild {
  private g: ForceGraph<Knoten, Faden>
  private farben = leseFarben()
  private knoten = new Map<string, Knoten>()
  private faeden = new Map<string, Faden>()
  private nachbarn = new Map<string, Set<string>>()
  private auswahl: string | null = null
  private schwebt: string | null = null
  private ziel: { ids: Set<string> | null; bis: number } = { ids: null, bis: 0 }
  private zuletzt = performance.now()
  private regung = performance.now()
  private schlaeft = false
  private uhr = 0
  private sicht: Sicht | null = null
  private format: Format | null = null
  private rechner: Worker | null = null
  private zug: Zug = null
  /** Höhe, die unten von der Tafel verdeckt ist (iPhone) */
  unten = 0

  constructor(private el: HTMLElement, private beiKlick: (id: string | null) => void) {
    this.g = new ForceGraph<Knoten, Faden>(el)
      .nodeId('id')
      .nodeLabel(() => '')
      .nodeCanvasObject((k, ctx, skala) => maleKnoten(ctx, k, skala, this.farben, k.id === this.auswahl, ruhig.matches ? 0 : this.zuletzt))
      .nodePointerAreaPaint((k, farbe, ctx, skala) => {
        ctx.fillStyle = farbe
        ctx.beginPath()
        ctx.arc(k.x!, k.y!, Math.max(k.r + 2, (grob.matches ? 20 : 11) / skala), 0, Math.PI * 2)
        ctx.fill()
      })
      .linkCurvature('bogen')
      .linkCanvasObject((f, ctx, skala) => maleFaden(ctx, f, skala, this.farben))
      .linkPointerAreaPaint(() => {})
      .linkDirectionalParticles((f) => (this.imLicht(f) && !ruhig.matches ? 3 : 0))
      .linkDirectionalParticleWidth(4.6)
      .linkDirectionalParticleSpeed(0.0075)
      .linkDirectionalParticleColor(() => this.farben.person)
      .onNodeClick((k) => this.beiKlick(k.id))
      .onBackgroundClick(() => this.beiKlick(null))
      .onNodeHover((k) => {
        if (grob.matches) return
        this.schwebt = k?.id ?? null
        this.lichtNeu()
      })
      .onNodeDrag((k) => {
        this.halteKamera()
        if (this.zug?.knoten !== k) this.zug = { knoten: k, stufe: this.stufen(k.id) }
      })
      .onNodeDragEnd(() => (this.zug = null))
      .onRenderFramePost((ctx, skala) =>
        maleNamen(ctx, [...this.knoten.values()], skala, this.farben, (k) => this.wichtigkeit(k), ruhig.matches ? 1e4 : 16))
      .minZoom(0.15)
      .maxZoom(6)
      .autoPauseRedraw(false)
      .cooldownTime(Infinity)
      .cooldownTicks(Infinity)
    if (ruhig.matches) this.g.cooldownTicks(0)
    stelleKraefteEin(this.g, ruhig.matches, () => this.zug)
    this.passeGroesseAn()

    new ResizeObserver(() => this.passeGroesseAn()).observe(el)
    matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => (this.farben = leseFarben()))
    for (const e of ['wheel', 'pointerdown'] as const) el.addEventListener(e, () => this.halteKamera(), { capture: true, passive: true })
    for (const e of ['pointermove', 'pointerdown', 'keydown', 'wheel', 'focus'] as const)
      addEventListener(e, () => this.wecke(), { capture: true, passive: true })
    document.addEventListener('visibilitychange', () => (document.hidden ? this.schlafe() : this.wecke()))
    this.uhr = requestAnimationFrame(this.takt)
  }

  zeige(s: Sicht, von: string | null) {
    this.wecke()
    const alt = [...this.knoten.values()]
    for (const k of alt) if (!s.knoten.has(k.id)) k.geht = true

    this.nachbarn.clear()
    const verbinde = (a: string, b: string) => this.nachbarn.set(a, (this.nachbarn.get(a) ?? new Set()).add(b))
    for (const k of s.kanten) {
      verbinde(pid(k.person), oid(k.org))
      verbinde(oid(k.org), pid(k.person))
    }

    // Neues wächst aus dem Knoten, an dem es hängt: erst die Firma, dann ihre Personen, dann deren Firmen.
    const neu = [...s.knoten].filter((id) => !this.knoten.has(id) || this.knoten.get(id)!.geht)
    const start = von ?? neu.find((id) => orgs.get(roh(id))?.erfasst) ?? neu[0]
    const warten = [start, ...neu.filter((id) => id !== start)].filter((id) => neu.includes(id))
    for (let runde = 0; warten.length && runde < 6; runde++) {
      for (const id of [...warten]) {
        const an = [...(this.nachbarn.get(id) ?? [])].map((n) => this.knoten.get(n)).find((n) => n && !n.geht && n.x != null)
        if (!an && !(runde === 0 && id === start && !this.knoten.size) && runde < 5) continue
        const k = this.knoten.get(id) ?? neuerKnoten(id)
        k.geht = false
        if (k.x == null) {
          const w = zufall(id + '~') * Math.PI * 2
          k.x = (an?.x ?? 0) + Math.cos(w) * 6
          k.y = (an?.y ?? 0) + Math.sin(w) * 6
          if (!ruhig.matches) k.s = -0.22 * runde - zufall(id) * 0.35 // versetzt aufspringen
        }
        this.knoten.set(id, k)
        warten.splice(warten.indexOf(id), 1)
      }
    }
    for (const k of this.knoten.values()) k.mehr = k.org && !k.geht ? verborgen(k.org.id, s) : 0

    const gueltig = new Set(s.kanten.map((k) => k.id))
    for (const id of this.faeden.keys()) if (!gueltig.has(id)) this.faeden.delete(id)
    for (const k of s.kanten)
      if (!this.faeden.has(k.id))
        this.faeden.set(k.id, { id: k.id, kante: k, source: pid(k.person), target: oid(k.org), wach: 0, bogen: 0 })

    if (ruhig.matches) for (const k of [...this.knoten.values()]) if (k.geht) this.knoten.delete(k.id)
    this.gibWeiter()
    this.lichtNeu()
    this.sicht = s
    this.ordneAn()
  }

  waehle(id: string | null) {
    this.auswahl = id
    this.lichtNeu()
  }

  /** Kamera gleitet mit, bis alles (oder die genannten Knoten) gut im Bild ist. Wer selbst zoomt oder zieht, hat Vorrang. */
  rahme(ids: Iterable<string> | null = null, dauer = 2600) {
    this.ziel = { ids: ids ? new Set(ids) : null, bis: performance.now() + dauer }
    if (ruhig.matches) requestAnimationFrame(() => this.kamera(1))
  }

  nachbarnVon(id: string) {
    return [id, ...(this.nachbarn.get(id) ?? [])]
  }

  /** Für Tests und die Konsole */
  get lage() {
    return Object.fromEntries([...this.knoten.values()].filter((k) => !k.geht).map((k) => [k.id, { ...this.g.graph2ScreenCoords(k.x!, k.y!), r: k.r * this.g.zoom(), name: k.schrift }]))
  }

  /** Kreuzungen und Linien durch Blasen, so wie sie gerade auf dem Schirm sind */
  get stoerungen() {
    const da = new Map([...this.knoten.values()].filter((k) => !k.geht).map((k) => [k.id, { x: k.x!, y: k.y!, r: k.r - 4 }]))
    const { kreuzungen, durchBlasen } = zaehle(da, [...this.faeden.values()].map((f) => ({ a: pid(f.kante.person), b: oid(f.kante.org) })))
    return { kreuzungen, durchBlasen }
  }

  private gibWeiter() {
    this.g.graphData({ nodes: [...this.knoten.values()], links: [...this.faeden.values()] })
  }

  private passeGroesseAn() {
    const { clientWidth: b, clientHeight: h } = this.el
    if (!b || !h) return
    this.g.width(b).height(h)
    const format: Format = b >= h ? 'quer' : 'hoch'
    const gewechselt = format !== this.format
    this.format = format
    if (!this.sicht) return
    if (gewechselt) this.ordneAn()
    this.rahme(this.ziel.ids, 900)
  }

  /** Verteilt die Plätze: aus dem Vorrat, sonst vom Hintergrundprozess, der sich mit jeder Verbesserung meldet. */
  private ordneAn() {
    this.rechner?.terminate()
    this.rechner = null
    const a = auftrag(this.sicht!, this.format!, (id) => {
      const k = this.knoten.get(id)
      return k?.zx == null ? undefined : { x: k.zx, y: k.zy! }
    })
    const fertig = (vorberechnet as unknown as Record<string, Orte>)[schluessel(a)]
    if (fertig) return this.weisePlaetzeZu(new Map(Object.entries(fertig).map(([id, [x, y]]) => [id, { x, y }])))
    this.rechner = new Worker(new URL('./entwirrer.worker.ts', import.meta.url), { type: 'module' })
    this.rechner.onmessage = ({ data }) => this.weisePlaetzeZu(data)
    this.rechner.postMessage(a)
  }

  private weisePlaetzeZu(orte: Map<string, { x: number; y: number }>) {
    // Gespiegelt ist die Anordnung genauso gut. Genommen wird die Lage, bei der am wenigsten umspringt.
    const weg = (sx: number, sy: number) => {
      let s = 0
      for (const [id, o] of orte) {
        const k = this.knoten.get(id)
        if (k?.zx != null) s += (o.x * sx - k.zx) ** 2 + (o.y * sy - k.zy!) ** 2
      }
      return s
    }
    const [sx, sy] = [[1, 1], [-1, 1], [1, -1], [-1, -1]].reduce((a, b) => (weg(b[0], b[1]) < weg(a[0], a[1]) ? b : a))
    for (const [id, o] of orte) {
      const k = this.knoten.get(id)
      if (k) [k.zx, k.zy] = [o.x * sx, o.y * sy]
    }
    if (performance.now() < this.ziel.bis) this.ziel.bis = Math.max(this.ziel.bis, performance.now() + 1800)
    if (ruhig.matches) this.rahme(this.ziel.ids)
  }

  private stufen(id: string) {
    const m = new Map([[id, 0]])
    for (const n of this.nachbarn.get(id) ?? []) m.set(n, 1)
    for (const n of this.nachbarn.get(id) ?? []) for (const w of this.nachbarn.get(n) ?? []) if (!m.has(w)) m.set(w, 2)
    return m
  }

  private get licht() {
    return this.schwebt ?? this.auswahl
  }

  private imLicht(f: Faden) {
    const l = this.licht
    if (!l) return false
    return l === pid(f.kante.person) || l === oid(f.kante.org)
  }

  private lichtNeu() {
    // Setzt die Lichtpunkte neu: force-graph liest die Zahl nur, wenn sie gesetzt wird.
    this.g.linkDirectionalParticles(this.g.linkDirectionalParticles())
  }

  private wichtigkeit(k: Knoten) {
    const l = this.licht
    if (l === k.id) return 200
    if (l && this.nachbarn.get(l)?.has(k.id)) return 100 - (this.nachbarn.get(l)!.size > 8 ? 50 : 0)
    return (k.org?.erfasst ? 20 : 0) + (this.nachbarn.get(k.id)?.size ?? 0)
  }

  private halteKamera() {
    this.ziel.bis = 0
  }

  private kamera(tempo: number) {
    const { clientWidth: b, clientHeight: h } = this.el
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
    for (const k of this.knoten.values()) {
      if (k.geht || k.zx == null || (this.ziel.ids && !this.ziel.ids.has(k.id))) continue
      const seite = Math.max(k.r + 8, ((k.breite ?? 5) * 12) / 2 / this.g.zoom() * (k.org && k.schrift < 0.1 ? 0 : 1))
      x0 = Math.min(x0, k.zx - seite); x1 = Math.max(x1, k.zx + seite)
      y0 = Math.min(y0, k.zy! - k.r - 8); y1 = Math.max(y1, k.zy! + k.r + 18)
    }
    if (x0 > x1) return
    const rand = b < 700 ? 14 : 44
    // Oben liegen die Schalter, unten am Desktop die Zeichenerklärung.
    const oben = b < 700 ? 58 : 62
    const hoehe = h - this.unten - oben - (b < 700 ? 10 : 52)
    const z = Math.min((b - 2 * rand) / (x1 - x0), hoehe / (y1 - y0), b < 700 ? 1.25 : 1.5)
    const jetzt = this.g.zoom()
    const neu = jetzt * (z / jetzt) ** tempo
    const mitte = this.g.centerAt()
    const zx = (x0 + x1) / 2
    const zy = (y0 + y1) / 2 + (h / 2 - (oben + hoehe / 2)) / neu
    this.g.zoom(neu)
    this.g.centerAt(mitte.x + (zx - mitte.x) * tempo, mitte.y + (zy - mitte.y) * tempo)
  }

  private takt = (jetzt: number) => {
    const dt = Math.min(50, jetzt - this.zuletzt)
    this.zuletzt = jetzt
    let weg = false
    const l = this.licht
    const nah = l ? this.nachbarn.get(l) : null
    for (const k of this.knoten.values()) {
      if (k.geht) {
        k.s -= dt / 220
        if (k.s <= 0) weg = !!this.knoten.delete(k.id)
      } else if (ruhig.matches) {
        if (k.zx != null && this.zug?.knoten !== k) [k.x, k.y] = [k.zx, k.zy]
      } else if (k.zx != null) {
        // Feder mit leichtem Überschwingen. Unter null wartet der Knoten noch.
        if (k.s < 0) k.s = Math.min(0, k.s + dt / 1000)
        else {
          k.vs += ((1 - k.s) * 190 - k.vs * 17) * (dt / 1000)
          k.s += k.vs * (dt / 1000)
        }
      }
      const hell = !l || k.id === l || nah?.has(k.id) ? 1 : this.farben.blass
      k.hell += (hell - k.hell) * (ruhig.matches ? 1 : Math.min(1, dt / 140))
    }
    for (const f of this.faeden.values()) {
      f.wach += ((this.imLicht(f) ? 1 : 0) - f.wach) * Math.min(1, dt / 140)
      if (!ruhig.matches) biege(f, dt)
    }
    if (weg) this.gibWeiter()
    if (jetzt < this.ziel.bis) this.kamera(1 - Math.exp(-dt / 260))
    if (jetzt - this.regung > PAUSE_NACH) this.schlafe()
    if (!this.schlaeft) this.uhr = requestAnimationFrame(this.takt)
  }

  private schlafe() {
    if (this.schlaeft) return
    this.schlaeft = true
    cancelAnimationFrame(this.uhr)
    this.g.pauseAnimation()
  }

  private wecke() {
    this.regung = performance.now()
    if (!this.schlaeft) return
    this.schlaeft = false
    this.zuletzt = performance.now()
    this.g.resumeAnimation()
    this.uhr = requestAnimationFrame(this.takt)
  }
}
